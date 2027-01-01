import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { DEPLOYMENTS, buildReport, checkReport, collect, crossCheckText, evaluate, examinerView, formatAmount, hostOf, renderHtml, type CollectOptions, type Findings } from "../src/index.ts";
import { Chain, FACTORY, HOLDER, MATTER, ZERO, addr, good, handle, NEWER } from "./chain.ts";

const A = addr("a"), B = addr("b");
const evidence = (c: Chain, o: Partial<CollectOptions> = {}) => collect({ matter: MATTER, factory: NEWER, version1: FACTORY, source: c.source(), decrypt: c.decrypt, pause: async () => {}, ...o });
const run = async (c: Chain, o: Partial<CollectOptions> = {}) => evaluate(await evidence(c, o));
const result = (f: Findings, id: string) => f.checks.find((c) => c.id === id)?.result;
const bad = (f: Findings) => f.checks.filter((c) => c.result !== "pass").map((c) => `${c.id}:${c.result}`);

test("a full production is COMPLETE, and unrelated transfers are ignored", async () => {
  const f = await run(good());
  assert.deepEqual(bad(f), []); assert.equal(f.verdict, "COMPLETE"); assert.equal(f.transfers.length, 3);
  assert.deepEqual(f.transfers.map((t) => t.direction), ["in", "out", "out"]);
});
test("a matter the factory did not create is rejected, and nothing it says is read", async () => {
  const c = good(); c.genuine = false; const f = await run(c);
  assert.equal(f.verdict, "INCOMPLETE"); assert.deepEqual(bad(f), ["factory:fail"]); assert.equal(f.terms, undefined);
});
test("an omitted transfer is named, even when the balances still reconcile", async () => {
  const c = new Chain().transfer("t1", A, HOLDER, 100).transfer("t2", HOLDER, B, 200).register("t1", "in").seal(); // result says reconciled
  const f = await run(c);
  assert.equal(f.verdict, "INCOMPLETE"); assert.deepEqual(bad(f), ["missing:fail"]);
  assert.equal(f.transfers[1]!.status, "Missing"); assert.match(f.checks.find((x) => x.id === "missing")!.detail, new RegExp(f.transfers[1]!.txHash));
});
test("a refusal is INCOMPLETE and keeps its reason", async () => {
  const c = new Chain().transfer("t1", A, HOLDER, 100).transfer("t2", HOLDER, B, 200).register("t1", "in").refuse("t2", "Claimed as privileged").seal();
  c.result = { reconciled: false, responsiveCount: 1, signaturesValid: true };
  const f = await run(c);
  assert.equal(f.verdict, "INCOMPLETE"); assert.deepEqual(bad(f), ["refusals:fail", "reconciled:fail"]);
  assert.equal(f.transfers[1]!.status, "Refused"); assert.equal(f.transfers[1]!.reason, "Claimed as privileged");
});
test("a registered amount belonging to another wallet is flagged", async () => {
  const f = await run(good().register("other", "in"));
  assert.deepEqual(bad(f), ["unexpected:fail"]); assert.deepEqual(f.unmatched, [handle("other")]);
});
test("a wrong direction is flagged", async () => {
  const c = new Chain().transfer("t1", A, HOLDER, 100).transfer("t2", HOLDER, HOLDER, 200).register("t1", "out").register("t2", "self").seal();
  const f = await run(c); assert.deepEqual(bad(f), ["directions:fail"]); assert.equal(f.transfers[1]!.direction, "self");
});
test("one amount used by two transfers is flagged", async () => {
  const c = new Chain().transfer("t1", A, HOLDER, 100).transfer("t1", HOLDER, B, 101).register("t1", "in").seal();
  assert.equal(result(await run(c), "duplicates"), "fail");
});
test("transfers in one block stay in log order, and the seal's own log is the cut-off", async () => {
  const c = new Chain().transfer("b", HOLDER, B, 100, 9).transfer("a", A, HOLDER, 100, 2).transfer("before", A, HOLDER, 12_000, 4).transfer("after", A, HOLDER, 12_000, 6).transfer("later", A, HOLDER, 12_001)
    .register("a", "in").register("b", "out").register("before", "in").seal(12_000, 5);
  const f = await run(c);
  assert.equal(f.verdict, "COMPLETE"); assert.deepEqual(f.transfers.map((t) => t.handle), [handle("a"), handle("b"), handle("before")]);
});
test("a transfer that arrives between the grant and the seal is missing", async () => {
  const f = await run(good().transfer("late", A, HOLDER, 11_999));
  assert.deepEqual(bad(f), ["missing:fail"]);
});
test("registrations spread over several batches are all counted", async () => {
  const c = new Chain(); for (let i = 0; i < 45; i++) c.transfer(`n${i}`, A, HOLDER, 100 + i).register(`n${i}`, "in", 5_000 + Math.floor(i / 20)); c.seal();
  const f = await run(c); assert.equal(f.verdict, "COMPLETE"); assert.equal(f.transfers.length, 45);
});

test("an RPC that fails on one block range gives UNVERIFIED and records the gap", async () => {
  const c = good(); const source = c.source("flaky", (q, found) => { if (q.fromBlock <= 6_000 && q.toBlock >= 6_000) throw new Error("upstream https://key.example/secret failed"); return found; });
  const ev = await evidence(c, { source, range: 1_000 }); const f = evaluate(ev);
  assert.equal(f.verdict, "UNVERIFIED"); assert.equal(result(f, "coverage"), "unverified");
  const gap = ev.coverage.ranges.filter((r) => !r.ok); assert.equal(gap.length, 1); assert.ok(gap[0]!.from <= 6_000 && gap[0]!.to >= 6_000 && gap[0]!.to - gap[0]!.from < 100);
  assert.ok(!JSON.stringify(ev).includes("secret"));
});
test("with a gap, an unregistered transfer is not called proven", async () => {
  const c = good().transfer("late", A, HOLDER, 11_999); const source = c.source("flaky", (q, found) => { if (q.fromBlock <= 6_000 && q.toBlock >= 6_000) throw new Error("down"); return found; });
  const f = await run(c, { source }); assert.equal(f.verdict, "UNVERIFIED"); assert.equal(result(f, "missing"), "unverified");
});
test("a range that fails once is retried, and an oversized range is split", async () => {
  const c = good(); let failed = false;
  const source = c.source("strict", (q, found) => { if (q.toBlock - q.fromBlock >= 2_000) throw new Error("block range too large"); if (!failed) { failed = true; throw new Error("timeout"); } return found; });
  assert.equal((await run(c, { source })).verdict, "COMPLETE");
});
test("a rate-limited RPC is given time and is never asked for smaller pieces", async () => {
  const c = good(); let calls = 0; const pauses: number[] = []; const sizes = new Set<number>();
  const source = c.source("busy", (q, found) => { sizes.add(q.toBlock - q.fromBlock); if (++calls <= 3) throw new Error("Status: 429 Too Many Requests"); return found; });
  const ev = await evidence(c, { source, range: 20_000, pause: async (ms) => { pauses.push(ms); } });
  assert.equal(evaluate(ev).verdict, "COMPLETE"); assert.equal(sizes.size, 1); assert.ok(pauses.length >= 1 && pauses.every((p) => p >= 1_500));
  const always = await evidence(c, { source: c.source("busy", () => { throw new Error("429"); }), range: 20_000 });
  assert.equal(evaluate(always).verdict, "UNVERIFIED"); assert.equal(always.coverage.ranges.length, 1);
});
test("an RPC that is down everywhere stops early and is UNVERIFIED", async () => {
  const c = good(); let calls = 0; const source = c.source("down", () => { calls++; throw new Error("down"); });
  assert.equal((await run(c, { source, range: 1_000 })).verdict, "UNVERIFIED"); assert.ok(calls < 400);
});
test("a transfer silently dropped by the first source is caught by the second", async () => {
  const c = good().transfer("hidden", A, HOLDER, 300);
  const f1 = await run(c, { source: c.source("lossy", (_, l) => l.filter((x) => x.blockNumber !== 300)) });
  assert.equal(f1.verdict, "COMPLETE"); // one source cannot notice, which is why the report says so
  const ev = await evidence(c, { source: c.source("lossy", (_, l) => l.filter((x) => x.blockNumber !== 300)), second: c.source("second") }); const f = evaluate(ev);
  assert.equal(f.verdict, "UNVERIFIED"); assert.equal(ev.coverage.crossCheck.state, "disagrees"); assert.ok(f.transfers.some((t) => t.handle === handle("hidden") && t.status === "Missing"));
});
test("the findings hash does not depend on the time, the ranges or a second source", async () => {
  const c = good(); const a = await evidence(c); const b = await evidence(c, { range: 700, second: c.source("second") }); const d = await evidence(c, { second: c.source("broken", () => { throw new Error("down"); }) });
  const [ra, rb, rd] = [a, b, d].map((e, i) => buildReport(evaluate(e), e, `s${i}`, undefined, `2027-01-0${i + 1}T00:00:00Z`));
  assert.equal(ra!.findingsHash, rb!.findingsHash); assert.equal(ra!.findingsHash, rd!.findingsHash); assert.notEqual(ra!.reportHash, rb!.reportHash);
  assert.match(crossCheckText(ra!), /one source only/); assert.match(crossCheckText(rb!), /returned the same transfers/); assert.match(crossCheckText(rd!), /could not supply every block/);
});

test("opening balance: genuine, false zero, wrong balance, and no archive state", async () => {
  const c = good(); c.opening = c.before = handle("open"); assert.equal(result(await run(c), "opening"), "pass");
  c.opening = ZERO; let f = await run(c); assert.equal(f.verdict, "INCOMPLETE"); assert.deepEqual(bad(f), ["opening:fail"]);
  c.opening = handle("wrong"); assert.equal(result(await run(c), "opening"), "fail");
  c.archive = false; f = await run(c); assert.equal(f.verdict, "UNVERIFIED"); assert.deepEqual(bad(f), ["opening:unverified"]);
});
test("a false balance test fails; a missing or unsigned one is only unverified", async () => {
  const c = good(); c.result = { reconciled: false, responsiveCount: 1, signaturesValid: true }; assert.equal((await run(c)).verdict, "INCOMPLETE");
  c.result = { reconciled: true, responsiveCount: 1, signaturesValid: false }; let f = await run(c); assert.equal(f.verdict, "UNVERIFIED"); assert.equal(f.reconciled, undefined);
  c.result = new Error("relayer down"); f = await run(c); assert.deepEqual(bad(f), ["reconciled:unverified"]);
});
test("an open matter is a progress view; a default is a failure, with or without registrations", async () => {
  const open = new Chain().transfer("t1", A, HOLDER, 100).transfer("t2", HOLDER, B, 200).register("t1", "in");
  assert.equal((await run(open)).verdict, "UNVERIFIED"); assert.equal((await run(open.default())).verdict, "INCOMPLETE");
  const f = await run(new Chain().transfer("t1", A, HOLDER, 100).default()); assert.equal(f.verdict, "INCOMPLETE"); assert.equal(f.transfers[0]!.status, "Missing");
  const c = new Chain(); c.status = "Cancelled"; assert.equal((await run(c)).verdict, "UNVERIFIED");
});
test("a proposed matter already reports the opening balance the holder must supply", async () => {
  const c = new Chain(); c.status = "Proposed"; assert.equal((await evidence(c)).openingOnChain, ZERO);
  c.before = handle("open"); const ev = await evidence(c); assert.equal(ev.openingOnChain, handle("open")); assert.equal(evaluate(ev).verdict, "UNVERIFIED");
  c.archive = false; assert.equal((await evidence(c)).openingOnChain, null);
});
test("a registration count that differs from the logs is UNVERIFIED", async () => { const c = good(); c.registered = 4; assert.equal(result(await run(c), "coverage"), "unverified"); });

test("examiner amounts: produced, withheld, and a count that disagrees", async () => {
  const f = await run(good()); const amounts = { [handle("t1")]: "1000", [handle("t2")]: "0", [handle("t3")]: "0" };
  const x = examinerView(f, { amounts }); assert.deepEqual(x.rows.map((r) => r.status), ["Produced", "Withheld", "Withheld"]); assert.equal(x.check.result, "pass");
  assert.equal(examinerView(f, { amounts: { ...amounts, [handle("t2")]: "1001" } }).check.result, "fail");
  assert.equal(examinerView(f, { amounts: { ...amounts, [handle("t1")]: "999" } }).check.result, "fail"); // below the threshold cannot be produced
  assert.equal(examinerView(f, { amounts: { [handle("t1")]: "1000" } }).check.result, "unverified");
});
test("the public report holds no amounts and never says produced or withheld", async () => {
  const ev = await evidence(good()); const f = evaluate(ev); const amounts = { [handle("t1")]: "123456789012", [handle("t2")]: "0", [handle("t3")]: "0" };
  const pub = renderHtml(buildReport(f, ev, "s")); const priv = buildReport(f, ev, "s", examinerView(f, { amounts }));
  assert.ok(!/>(Produced|Withheld)</.test(pub)); assert.match(pub, /Registered/); assert.match(renderHtml(priv), /123,456\.789012 cTEST/);
  assert.equal(priv.findingsHash, buildReport(f, ev, "s").findingsHash); assert.ok(!JSON.stringify(priv.findings).includes("123456789012"));
});
test("a tampered report no longer matches its hash", async () => {
  const ev = await evidence(good()); const saved = JSON.stringify(buildReport(evaluate(ev), ev, "s"), null, 2);
  assert.deepEqual(checkReport(JSON.parse(saved)), { findingsIntact: true, reportIntact: true });
  assert.deepEqual(checkReport(JSON.parse(saved.replace('"Registered"', '"Refused"'))), { findingsIntact: false, reportIntact: false });
  const r = JSON.parse(saved); r.verdict = "INCOMPLETE"; assert.deepEqual(checkReport(r), { findingsIntact: true, reportIntact: false });
});
test("text from the chain cannot inject markup into the printable report", async () => {
  const c = new Chain().transfer("t1", A, HOLDER, 100).refuse("t1", `<img src=x onerror="alert(1)">`).seal(); const ev = await evidence(c);
  const html = renderHtml(buildReport(evaluate(ev), ev, "s")); assert.ok(!html.includes("<img")); assert.ok(!html.includes("<script"));
});
test("amounts format correctly up to the largest uint64", () => {
  assert.equal(formatAmount("0", 6), "0"); assert.equal(formatAmount("1", 6), "0.000001"); assert.equal(formatAmount("10000000000", 6), "10,000");
  assert.equal(formatAmount("18446744073709551615", 6), "18,446,744,073,709.551615"); assert.equal(formatAmount("1234", 0), "1,234");
});
test("RPC keys never reach a report", () => { assert.equal(hostOf("https://user:pw@rpc.example/v2/SECRET?key=1"), "rpc.example"); });
test("the built-in factory address matches the deployment record", { skip: !existsSync("../contracts/deployments/97.json") }, () => {
  assert.ok(readFileSync("../contracts/deployments/97.json", "utf8").includes(DEPLOYMENTS[97]!.factory)); assert.ok(readFileSync("../contracts/deployments/97-v1.json", "utf8").includes(DEPLOYMENTS[97]!.version1));
});
