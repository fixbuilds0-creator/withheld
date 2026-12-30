import { expect } from "chai";
import { ethers, HASH, IN, OUT, T, count, grant, logsFor, now, produce, propose, reconciled, revertsWith, seen, setup, type Ctx, type Rec } from "./helpers.ts";

const [PROPOSED, OPEN, SEALED, DEFAULTED, CANCELLED] = [0n, 1n, 2n, 3n, 4n];
const rpc = (m: string, p: unknown[] = []) => ethers.provider.send(m, p);
const items = (recs: Rec[]) => recs.map((r) => ({ amount: r.handle, direction: r.direction }));
const passDeadline = async (c: Ctx) => { await rpc("evm_setNextBlockTimestamp", [Number(await c.matter.deadline()) + 1]); await rpc("evm_mine"); };
const balance = (c: Ctx) => c.token.confidentialBalanceOf(c.holder.address);
const gas = { gasLimit: 12_000_000 };
/** Sends transactions so that they all land in one block, in order. */
async function inOneBlock(send: () => Promise<any[]>) {
  await rpc("evm_setAutomine", [false]);
  try { const txs = await send(); await rpc("evm_mine"); return await Promise.all(txs.map((t) => ethers.provider.getTransactionReceipt(t.hash))) as any[]; }
  finally { await rpc("evm_setAutomine", [true]); }
}

describe("MatterFactory", () => {
  it("makes the caller the examiner, records the matter and lists it for both parties", async () => {
    const c = await setup();
    expect(await c.factory.isMatter(c.m)).to.equal(true);
    expect(await c.matter.examiner()).to.equal(c.examiner.address);
    expect(await c.matter.holder()).to.equal(c.holder.address);
    expect([await c.matter.threshold(), await c.matter.termsHash()]).to.deep.equal([T, HASH]);
    const second = await propose(c.factory, c.t, c.holder.address, c.stranger);
    expect([...(await c.factory.mattersForHolder(c.holder.address))]).to.deep.equal([c.m, await second.getAddress()]);
    expect([...(await c.factory.mattersByExaminer(c.examiner.address))]).to.deep.equal([c.m]);
  });
  it("does not recognise an identical matter deployed outside it", async () => {
    const c = await setup();
    const fake: any = await ethers.deployContract("Matter", [c.t, c.holder.address, c.examiner.address, T, 0, (await now()) + 100, HASH]);
    expect(await c.factory.isMatter(await fake.getAddress())).to.equal(false);
  });
  it("rejects bad terms", async () => {
    const c = await setup(); const f = c.factory.connect(c.examiner); const later = (await now()) + 1_000; const h = c.holder.address;
    const bad: [string, any[]][] = [
      ["token without code", [c.stranger.address, h, T, 0, later, HASH]], ["zero holder", [c.t, ethers.ZeroAddress, T, 0, later, HASH]],
      ["holder is examiner", [c.t, c.examiner.address, T, 0, later, HASH]], ["zero threshold", [c.t, h, 0, 0, later, HASH]],
      ["future start", [c.t, h, T, 10_000_000, later, HASH]], ["past deadline", [c.t, h, T, 0, (await now()) - 1, HASH]], ["no terms", [c.t, h, T, 0, later, ethers.ZeroHash]],
    ];
    for (const [, args] of bad) await revertsWith(f.createMatter(...args), c.matter, "BadTerms");
  });
});

describe("Deadline and cancel", () => {
  it("a holder who never responds can be marked defaulted, but only after the deadline and only by the examiner", async () => {
    const c = await setup();
    await revertsWith(c.matter.markDefaulted(), c.matter, "DeadlineNotPassed");
    await passDeadline(c);
    await revertsWith(c.matter.connect(c.holder).markDefaulted(), c.matter, "OnlyExaminer");
    const rc = await (await c.matter.markDefaulted()).wait();
    expect([...c.matter.interface.parseLog(rc.logs[0])!.args]).to.deep.equal([PROPOSED, 0n]);
    expect(await c.matter.status()).to.equal(DEFAULTED);
    await revertsWith(c.matter.connect(c.holder).accept(ethers.ZeroHash), c.matter, "WrongStatus");
  });
  it("defaulting after some registrations records how many, and stops further production", async () => {
    const c = await setup(); const recs = await logsFor(c); const mh = c.matter.connect(c.holder);
    await (await mh.accept(ethers.ZeroHash)).wait(); await grant(c, [...recs.map((r) => r.handle), await balance(c)]);
    await (await mh.register(items(recs.slice(0, 2)))).wait(); await passDeadline(c);
    const rc = await (await c.matter.markDefaulted()).wait();
    expect([...c.matter.interface.parseLog(rc.logs[0])!.args]).to.deep.equal([OPEN, 2n]);
    await revertsWith(mh.register(items(recs.slice(2))), c.matter, "WrongStatus"); await revertsWith(mh.seal(), c.matter, "WrongStatus");
    expect(await seen(c, recs[0].handle, c.examiner)).to.equal(50_000n);
  });
  it("a late seal still counts if the examiner has not marked a default, and then cannot be defaulted", async () => {
    const c = await setup(); await passDeadline(c); await produce(c, await logsFor(c));
    expect(await c.matter.status()).to.equal(SEALED); expect(await reconciled(c)).to.equal(true);
    await revertsWith(c.matter.markDefaulted(), c.matter, "WrongStatus");
  });
  it("the examiner can cancel a proposal, but not once it is accepted", async () => {
    const c = await setup(); await revertsWith(c.matter.connect(c.holder).cancel(), c.matter, "OnlyExaminer");
    await (await c.matter.cancel()).wait(); expect(await c.matter.status()).to.equal(CANCELLED);
    await revertsWith(c.matter.connect(c.holder).accept(ethers.ZeroHash), c.matter, "WrongStatus");
    const d = await setup(); await (await d.matter.connect(d.holder).accept(ethers.ZeroHash)).wait(); await revertsWith(d.matter.cancel(), d.matter, "WrongStatus");
  });
});

describe("Amounts and ordering", () => {
  it("applies the rule exactly at threshold - 1, threshold, threshold + 1 and zero", async () => {
    const c = await setup([["a", T - 1n], ["b", T], ["a", T + 1n], ["b", 0n]]); const recs = await logsFor(c); await produce(c, recs);
    const vals: bigint[] = []; for (const r of recs) vals.push(await seen(c, r.handle, c.examiner));
    expect(vals).to.deep.equal([50_000n, 0n, T, T + 1n, 0n]); expect(Number(await count(c))).to.equal(3); expect(await reconciled(c)).to.equal(true);
  });
  it("reconciles when running totals pass the 64-bit limit", async () => {
    const c = await setup([]); const big = 2n ** 63n;
    await (await c.token.mint(c.holder.address, big)).wait();
    for (let i = 0; i < 2; i++) { await (await c.token.connect(c.holder).send(c.a.address, big)).wait(); await (await c.token.connect(c.a).send(c.holder.address, big)).wait(); }
    const recs = await logsFor(c); await produce(c, recs);
    expect(await seen(c, recs[1].handle, c.examiner)).to.equal(big); expect(await reconciled(c)).to.equal(true);
  });
  it("two batches that together exceed one batch reconcile", async () => {
    const c = await setup(Array.from({ length: 24 }, (_, i) => ["a", BigInt(i + 1)] as [string, bigint])); const recs = await logsFor(c); const mh = c.matter.connect(c.holder);
    await (await mh.accept(ethers.ZeroHash)).wait(); await grant(c, [...recs.map((r) => r.handle), await balance(c)]);
    await (await mh.register(items(recs.slice(0, 20)))).wait(); await (await mh.register(items(recs.slice(20)))).wait(); await (await mh.seal()).wait();
    expect(await c.matter.registeredCount()).to.equal(25n); expect(await reconciled(c)).to.equal(true);
  });
  it("a transfer arriving between grant and seal blocks the seal until it is registered", async () => {
    const c = await setup(); const recs = await logsFor(c); const mh = c.matter.connect(c.holder);
    await (await mh.accept(ethers.ZeroHash)).wait(); await grant(c, [...recs.map((r) => r.handle), await balance(c)]); await (await mh.register(items(recs))).wait();
    await (await c.token.connect(c.b).send(c.holder.address, 500n)).wait(); await revertsWith(mh.seal(), c.matter, "AccessNotGranted");
    const late = (await logsFor(c)).slice(recs.length); expect(late.length).to.equal(1);
    await grant(c, [late[0].handle, await balance(c)]); await (await mh.register(items(late))).wait(); await (await mh.seal()).wait();
    expect(await reconciled(c)).to.equal(true);
  });
  it("two transfers in one block have different handles and reconcile", async () => {
    const c = await setup(); const t = c.token.connect(c.holder);
    const [x, y] = await inOneBlock(async () => [await t.send(c.a.address, 10n, gas), await t.send(c.a.address, 10n, gas)]);
    expect([x.status, y.status, x.blockNumber]).to.deep.equal([1, 1, y.blockNumber]);
    const recs = await logsFor(c); expect(new Set(recs.map((r) => r.handle)).size).to.equal(7); await produce(c, recs); expect(await reconciled(c)).to.equal(true);
  });
  it("a transfer in the seal's own block: just before it the seal fails, just after it the seal stands", async () => {
    const ready = async () => { const c = await setup(); const recs = await logsFor(c); const mh = c.matter.connect(c.holder);
      await (await mh.accept(ethers.ZeroHash)).wait(); await grant(c, [...recs.map((r) => r.handle), await balance(c)]); await (await mh.register(items(recs))).wait(); return { c, mh }; };
    const before = await ready();
    const [, s1] = await inOneBlock(async () => [await before.c.token.connect(before.c.holder).send(before.c.a.address, 5n, gas), await before.mh.seal(gas)]);
    expect(s1.status).to.equal(0); expect(await before.c.matter.status()).to.equal(OPEN);
    const after = await ready();
    const [s2, t2] = await inOneBlock(async () => [await after.mh.seal(gas), await after.c.token.connect(after.c.holder).send(after.c.a.address, 5n, gas)]);
    expect([s2.status, t2.status, s2.blockNumber]).to.deep.equal([1, 1, t2.blockNumber]); expect(t2.logs[0].index).to.be.greaterThan(s2.logs.at(-1).index);
    expect(await reconciled(after.c)).to.equal(true);
  });
  it("sealing with nothing registered works, and fails to reconcile when a balance exists", async () => {
    const d = await setup(); const mh = d.matter.connect(d.holder); await (await mh.accept(ethers.ZeroHash)).wait(); await grant(d, [await balance(d)]); await (await mh.seal()).wait();
    expect(await reconciled(d)).to.equal(false); expect(Number(await count(d))).to.equal(0);
  });
});
