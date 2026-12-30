import { expect } from "chai";
import { ethers, IN, OUT, SELF, count, grant, logsFor, produce, reconciled, revertsWith, seen, setup } from "./helpers.ts";

describe("Matter", () => {
  it("full production: only responsive amounts are visible, and it reconciles", async () => {
    const c = await setup(); const recs = await logsFor(c); const rc = await produce(c, recs);
    const vals: bigint[] = []; for (const r of recs) vals.push(await seen(c, r.handle, c.examiner));
    console.log(`      examiner sees ${vals.join(", ")} | register gas for ${recs.length}: ${rc.gasUsed}`);
    expect(vals).to.deep.equal([50_000n, 0n, 12_000n, 0n, 10_000n]);
    expect(Number(await count(c))).to.equal(3);
    expect(await reconciled(c)).to.equal(true);
  });
  it("the examiner has no access to an original amount; a stranger has no access to a produced one", async () => {
    const c = await setup(); const recs = await logsFor(c); await produce(c, recs);
    expect(await c.acl.isAllowed(recs[1].handle, c.examiner.address)).to.equal(false);
    expect(await c.acl.isAllowed(await c.matter.produced(recs[2].handle), c.stranger.address)).to.equal(false);
    expect(await c.acl.isAllowed(await c.matter.produced(recs[2].handle), c.examiner.address)).to.equal(true);
  });
  it("an omitted transfer fails reconciliation and is named by the log comparison", async () => {
    const c = await setup(); const recs = await logsFor(c); await produce(c, recs.filter((_, i) => i !== 2));
    expect(await reconciled(c)).to.equal(false);
    const missing: string[] = []; for (const r of recs) if (!(await c.matter.registered(r.handle))) missing.push(r.handle);
    expect(missing).to.deep.equal([recs[2].handle]);
  });
  it("omissions that cancel out DO reconcile, but the log comparison still names them", async () => {
    const c = await setup([["a", 5_000n]]); await (await c.token.connect(c.a).send(c.holder.address, 5_000n)).wait();
    const recs = await logsFor(c); await produce(c, recs.slice(0, 1));
    expect(await reconciled(c)).to.equal(true);
    let missing = 0; for (const r of recs) if (!(await c.matter.registered(r.handle))) missing++;
    expect(missing).to.equal(2);
  });
  it("a wrong direction fails reconciliation", async () => {
    const c = await setup(); const recs = await logsFor(c); recs[1] = { ...recs[1], direction: IN }; await produce(c, recs);
    expect(await reconciled(c)).to.equal(false);
  });
  it("self-transfers and overdrawn (encrypted zero) transfers reconcile", async () => {
    const c = await setup([["self", 700n], ["a", 99_999n], ["b", 12_000n]]); const recs = await logsFor(c); await produce(c, recs);
    expect(recs[1].direction).to.equal(SELF); expect(await seen(c, recs[2].handle, c.examiner)).to.equal(0n);
    expect(await reconciled(c)).to.equal(true);
  });
  it("a later start uses an opening balance", async () => {
    const c = await setup([["a", 900n]]); const opening = await c.token.confidentialBalanceOf(c.holder.address); const before = (await logsFor(c)).length;
    await (await c.token.connect(c.holder).send(c.b.address, 12_000n)).wait(); const recs = (await logsFor(c)).slice(before);
    await grant(c, [opening, ...recs.map((r) => r.handle), await c.token.confidentialBalanceOf(c.holder.address)]);
    const mh = c.matter.connect(c.holder); await (await mh.accept(opening)).wait();
    await (await mh.register(recs.map((r) => ({ amount: r.handle, direction: r.direction })))).wait(); await (await mh.seal()).wait();
    expect(await reconciled(c)).to.equal(true); expect(Number(await count(c))).to.equal(1);
  });
  it("refusals are recorded; duplicates, missing grants, wrong caller and wrong status revert", async () => {
    const c = await setup(); const recs = await logsFor(c); const mh = c.matter.connect(c.holder); const item = [{ amount: recs[0].handle, direction: IN }];
    await revertsWith(mh.register(item), c.matter, "WrongStatus"); await revertsWith(c.matter.accept(ethers.ZeroHash), c.matter, "OnlyHolder");
    await (await mh.accept(ethers.ZeroHash)).wait(); await revertsWith(mh.register(item), c.matter, "AccessNotGranted");
    await (await mh.refuse(recs[1].handle, "privileged")).wait(); expect(await c.matter.refused(recs[1].handle)).to.equal(true);
    await grant(c, [recs[0].handle]); await (await mh.register(item)).wait(); await revertsWith(mh.register(item), c.matter, "AlreadyRecorded");
  });
  it("accepts the batch cap of 20, and refuses 21 or an empty batch", async () => {
    const c = await setup(Array.from({ length: 20 }, (_, i) => ["a", BigInt(i + 1)] as [string, bigint])); const recs = await logsFor(c); const mh = c.matter.connect(c.holder);
    const items = recs.map((r) => ({ amount: r.handle, direction: r.direction })); expect(items.length).to.equal(21);
    await (await mh.accept(ethers.ZeroHash)).wait(); await grant(c, recs.map((r) => r.handle));
    await revertsWith(mh.register(items), c.matter, "BadBatchSize"); await revertsWith(mh.register([]), c.matter, "BadBatchSize");
    const rc = await (await mh.register(items.slice(0, 20))).wait(); console.log(`      gas for 20: ${rc.gasUsed}`); expect(await c.matter.registeredCount()).to.equal(20n);
  });
});
