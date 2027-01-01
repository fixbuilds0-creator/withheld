import { expect } from "chai";
import { CAP, ethers, OUT, PAID_OUT, T, grant, items, logsFor, produce, revertsWith, seen, setup, split } from "./helpers.ts";

const five: [string, bigint][] = Array.from({ length: 5 }, () => ["a", 9_999n]);

describe("Split payments", () => {
  it("five payments just under the threshold show as zero one by one, and as 49,995 together", async () => {
    const c = await setup(five); const recs = await logsFor(c); await produce(c, recs);
    for (const r of recs.slice(1)) expect(await seen(c, r.handle, c.examiner)).to.equal(0n);
    await (await c.matter.totalSplits([c.a.address])).wait(); expect(await split(c, c.a.address, c.examiner)).to.equal(49_995n); expect(await split(c, c.a.address, c.holder)).to.equal(49_995n);
  });
  it("a total one below the threshold stays hidden, and one exactly on it is shown", async () => {
    const c = await setup([["a", 4_999n], ["a", 5_000n], ["b", 5_000n], ["b", 5_000n]]); await produce(c, await logsFor(c)); await (await c.matter.totalSplits([c.a.address, c.b.address])).wait();
    expect(await split(c, c.a.address, c.examiner)).to.equal(0n); expect(await split(c, c.b.address, c.examiner)).to.equal(T);
  });
  it("one withheld payment is never shown, even beside payments that were produced", async () => {
    const c = await setup([["a", 20_000n], ["a", T - 1n], ["a", 0n]]); await produce(c, await logsFor(c)); await (await c.matter.totalSplits([c.a.address])).wait();
    expect(await split(c, c.a.address, c.examiner)).to.equal(0n);
  });
  it("running totals are never shared, so no two results can be subtracted", async () => {
    const c = await setup(five); const recs = await logsFor(c); const mh = c.matter.connect(c.holder); await (await mh.accept(ethers.ZeroHash)).wait(); await grant(c, [...recs.map((r) => r.handle), await c.token.confidentialBalanceOf(c.holder.address)]);
    await (await mh.register(items(recs.slice(0, 4)))).wait(); await revertsWith(c.matter.totalSplits([c.a.address]), c.matter, "WrongStatus"); await (await mh.register(items(recs.slice(4)))).wait(); await (await mh.seal()).wait();
    // Everything this matter ever gave the examiner access to: the produced results, then the one total.
    const ev = new ethers.Interface(["event Allowed(address indexed caller, address indexed account, bytes32 handle)"]); const shared = async () => (await ethers.provider.getLogs({ address: await c.acl.getAddress(), fromBlock: 0, topics: [ev.getEvent("Allowed")!.topicHash, ethers.zeroPadValue(c.m, 32), ethers.zeroPadValue(c.examiner.address, 32)] as any })).map((l) => ev.parseLog(l)!.args.handle as string);
    const produced = await Promise.all(recs.map((r) => c.matter.produced(r.handle))); expect(new Set(await shared())).to.deep.equal(new Set(produced));
    await (await c.matter.totalSplits([c.a.address])).wait(); expect(new Set(await shared())).to.deep.equal(new Set([...produced, await c.matter.splitTotal(c.a.address)]));
    await revertsWith(c.matter.totalSplits([c.a.address]), c.matter, "NothingToTotal");
  });
  it("a total survives passing the 64-bit limit", async () => {
    const big = 2n ** 63n; const c = await setup([], () => ({ threshold: big + 1n })); await (await c.token.mint(c.holder.address, big)).wait();
    for (let i = 0; i < 2; i++) { await (await c.token.connect(c.holder).send(c.a.address, big)).wait(); await (await c.token.connect(c.a).send(c.holder.address, big)).wait(); }
    await produce(c, await logsFor(c)); await (await c.matter.totalSplits([c.a.address])).wait(); expect(await split(c, c.a.address, c.examiner)).to.equal(2n ** 64n);
  });
  it("only the examiner may ask, only for a recipient with registered payments, and not in a yes or no matter", async () => {
    const c = await setup(); await produce(c, await logsFor(c)); await revertsWith(c.matter.connect(c.holder).totalSplits([c.a.address]), c.matter, "OnlyExaminer");
    await revertsWith(c.matter.totalSplits([c.stranger.address]), c.matter, "NothingToTotal"); await revertsWith(c.matter.totalSplits([]), c.matter, "BadBatchSize");
    const d = await setup(undefined, () => ({ ask: PAID_OUT })); await produce(d, await logsFor(d)); await revertsWith(d.matter.totalSplits([d.a.address]), d.matter, "NothingToTotal");
  });
  it("accepts a full batch of withheld payments to one recipient", async () => {
    const c = await setup(Array.from({ length: CAP }, () => ["a", 1_000n] as [string, bigint])); const recs = await logsFor(c); const mh = c.matter.connect(c.holder); await (await mh.accept(ethers.ZeroHash)).wait();
    await grant(c, [...recs.map((r) => r.handle), await c.token.confidentialBalanceOf(c.holder.address)]); const rc = await (await mh.register(items(recs.filter((r) => r.direction === OUT)))).wait(); console.log(`      gas for ${CAP}: ${rc.gasUsed}`);
    await (await mh.register(items(recs.slice(0, 1)))).wait(); await (await mh.seal()).wait(); await (await c.matter.totalSplits([c.a.address])).wait(); expect(await split(c, c.a.address, c.examiner)).to.equal(15_000n);
  });
  it("totals a full batch of different recipients", async () => {
    const c = await setup(Array.from({ length: CAP }, () => ["a", 1n] as [string, bigint])); const recs = (await logsFor(c)).slice(1).map((r, i) => ({ ...r, counterparty: ethers.getAddress(ethers.id(`r${i}`).slice(0, 42)) })); await produce(c, recs);
    const rc = await (await c.matter.totalSplits(recs.map((r) => r.counterparty))).wait(); expect(rc.status).to.equal(1); await revertsWith(c.matter.totalSplits([...recs.map((r) => r.counterparty), c.a.address]), c.matter, "BadBatchSize");
  });
});
