import { expect } from "chai";
import { CAP, ethers, BALANCE, OUT, PAID_OUT, PAID_TO, answer, grant, items, logsFor, produce, reconciled, revertsWith, setup, type Ctx } from "./helpers.ts";

// The default payments: 900 to a, 12,000 to b, 9,999 to a, 10,000 to b. Out 32,899 in all, 10,899 to a and 22,000 to b. 17,101 left.
const PAY: [string, bigint][] = [["a", 900n], ["b", 12_000n], ["a", 9_999n], ["b", 10_000n]];
const closing = (c: Ctx) => c.token.confidentialBalanceOf(c.holder.address);

describe("Yes or no questions", () => {
  for (const [name, threshold, want] of [["the exact total", 32_899n, true], ["one more than the total", 32_900n, false]] as const)
    it(`paid out: ${name} gives ${want ? "yes" : "no"}`, async () => {
      const c = await setup(PAY, () => ({ ask: PAID_OUT, threshold })); await produce(c, await logsFor(c));
      expect(await answer(c, c.examiner)).to.equal(want); expect(await answer(c, c.holder)).to.equal(want); expect(await reconciled(c)).to.equal(true);
    });
  for (const [name, threshold, want] of [["the exact total", 10_899n, true], ["one more than the total", 10_900n, false]] as const)
    it(`paid to one address: ${name} gives ${want ? "yes" : "no"}`, async () => {
      const c = await setup(PAY, (w) => ({ ask: PAID_TO, subject: w.a, threshold })); await produce(c, await logsFor(c));
      expect(await answer(c, c.examiner)).to.equal(want); expect(await reconciled(c)).to.equal(true);
    });
  for (const [name, threshold, want] of [["the exact balance", 17_101n, true], ["one more than the balance", 17_102n, false]] as const)
    it(`balance: ${name} gives ${want ? "yes" : "no"}, with no transfer registered`, async () => {
      const c = await setup(PAY, () => ({ ask: BALANCE, threshold })); const mh = c.matter.connect(c.holder);
      await (await mh.accept(ethers.ZeroHash)).wait(); await grant(c, [await closing(c)]); await (await mh.seal()).wait();
      expect(await answer(c, c.examiner)).to.equal(want); expect(await c.matter.reconciled()).to.equal(ethers.ZeroHash);
    });
  it("money in, and transfers to self, do not count as paid out", async () => {
    const c = await setup([["self", 40_000n], ["a", 500n]], () => ({ ask: PAID_OUT, threshold: 501n })); await produce(c, await logsFor(c));
    expect(await answer(c, c.examiner)).to.equal(false); expect(await reconciled(c)).to.equal(true);
  });
  it("nothing paid to the address gives no, and a wallet that never held the token has no balance", async () => {
    const c = await setup([["b", 500n]], (w) => ({ ask: PAID_TO, subject: w.a, threshold: 1n })); await produce(c, await logsFor(c)); expect(await answer(c, c.examiner)).to.equal(false);
    const d = await setup([], () => ({ ask: BALANCE, threshold: 1n })); const rc = await (await d.factory.connect(d.examiner).createMatter({ token: d.t, holder: d.stranger.address, ask: BALANCE, subject: ethers.ZeroAddress, threshold: 1n, fromBlock: 0, deadline: 4_000_000_000, termsHash: ethers.id("t") })).wait();
    const m: any = await ethers.getContractAt("Matter", d.factory.interface.parseLog(rc.logs[0])!.args.matter, d.stranger); await (await m.accept(ethers.ZeroHash)).wait(); await (await m.seal()).wait();
    expect(await answer({ ...d, matter: m, m: await m.getAddress() }, d.examiner)).to.equal(false);
  });
  it("the answer survives totals past the 64-bit limit, where a 64-bit total would have wrapped to zero", async () => {
    const c = await setup([], () => ({ ask: PAID_OUT, threshold: 2n ** 63n })); const big = 2n ** 63n; await (await c.token.mint(c.holder.address, big)).wait();
    for (let i = 0; i < 2; i++) { await (await c.token.connect(c.holder).send(c.a.address, big)).wait(); await (await c.token.connect(c.a).send(c.holder.address, big)).wait(); }
    await produce(c, await logsFor(c)); expect(await answer(c, c.examiner)).to.equal(true);
  });
  it("the examiner gets the answer and no amount, and nobody else gets either", async () => {
    const c = await setup(PAY, () => ({ ask: PAID_OUT })); const recs = await logsFor(c); await produce(c, recs); const a = await c.matter.answer();
    expect(await c.acl.isAllowed(a, c.examiner.address)).to.equal(true); expect(await c.acl.isAllowed(a, c.stranger.address)).to.equal(false);
    for (const r of recs) { expect(await c.acl.isAllowed(r.handle, c.examiner.address)).to.equal(false); expect(await c.matter.produced(r.handle)).to.equal(ethers.ZeroHash); }
  });
  it("there is no answer before the seal", async () => {
    const c = await setup(PAY, () => ({ ask: PAID_OUT })); const mh = c.matter.connect(c.holder); const recs = await logsFor(c);
    await (await mh.accept(ethers.ZeroHash)).wait(); await grant(c, recs.map((r) => r.handle)); await (await mh.register(items(recs))).wait(); expect(await c.matter.answer()).to.equal(ethers.ZeroHash);
  });
  it("a balance matter takes no transfers and no refusals", async () => {
    const c = await setup(PAY, () => ({ ask: BALANCE })); const mh = c.matter.connect(c.holder); const recs = await logsFor(c); await (await mh.accept(ethers.ZeroHash)).wait(); await grant(c, recs.map((r) => r.handle));
    await revertsWith(mh.register(items(recs)), c.matter, "WrongAsk"); await revertsWith(mh.refuse(recs[1].handle, ethers.ZeroHash), c.matter, "WrongAsk"); await revertsWith(mh.seal(), c.matter, "AccessNotGranted");
  });
  it("accepts a full batch in which every payment counts towards the total", async () => {
    const c = await setup(Array.from({ length: CAP }, () => ["a", 100n] as [string, bigint]), (w) => ({ ask: PAID_TO, subject: w.a, threshold: 1_500n })); const recs = (await logsFor(c)); const mh = c.matter.connect(c.holder);
    await (await mh.accept(ethers.ZeroHash)).wait(); await grant(c, [...recs.map((r) => r.handle), await closing(c)]); const outs = recs.filter((r) => r.direction === OUT); expect(outs.length).to.equal(CAP);
    await (await mh.register(items(outs))).wait(); await (await mh.register(items(recs.slice(0, 1)))).wait(); await (await mh.seal()).wait(); expect(await answer(c, c.examiner)).to.equal(true); expect(await reconciled(c)).to.equal(true);
  });
});
