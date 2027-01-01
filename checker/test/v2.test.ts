// Version 2 matters: one question each, totals for split payments, no public count and no public reasons.
import assert from "node:assert/strict";
import { test } from "node:test";
import { askText, buildReport, collect, evaluate, examinerView, reasonHash, renderHtml, splitRecipients, type CollectOptions, type Findings, type Hex } from "../src/index.ts";
import { Chain, FACTORY, HOLDER, MATTER, NEWER, addr, handle } from "./chain.ts";

const A = addr("a"), B = addr("b"), C = addr("c");
const evidence = (c: Chain, o: Partial<CollectOptions> = {}) => collect({ matter: MATTER, factory: NEWER, version1: FACTORY, source: c.source(), decrypt: c.decrypt, pause: async () => {}, ...o });
const run = async (c: Chain, o: Partial<CollectOptions> = {}) => evaluate(await evidence(c, o));
const bad = (f: Findings) => f.checks.filter((c) => c.result !== "pass").map((c) => `${c.id}:${c.result}`);
/** In from a, then three payments to b and one to c. */
const paid = (ask: Chain["ask"] = "amounts") => { const c = new Chain(2); c.ask = ask; return c.transfer("t1", A, HOLDER, 100).transfer("t2", HOLDER, B, 200).transfer("t3", HOLDER, B, 300).transfer("t4", HOLDER, B, 400).transfer("t5", HOLDER, C, 500); };
const all = (c: Chain) => c.register("t1", "in").register("t2", "out").register("t3", "out").register("t4", "out").register("t5", "out").seal();
const AMOUNTS = { [handle("t1")]: "5000", [handle("t2")]: "0", [handle("t3")]: "0", [handle("t4")]: "2000", [handle("t5")]: "0" };

test("a full version 2 production is COMPLETE, and the findings hold no count", async () => {
  const f = await run(all(paid())); assert.deepEqual(bad(f), []); assert.equal(f.verdict, "COMPLETE"); assert.equal(f.schema, 2); assert.equal(f.terms!.ask, "amounts");
  assert.ok(!("responsiveCount" in f)); assert.ok(!/responsive|met the rule/i.test(JSON.stringify(f)));
});
test("the same checks apply: an omission, a wrong direction and a late transfer are all named", async () => {
  const c = paid().register("t1", "in").register("t2", "out").register("t3", "out").register("t5", "in", 5_000, 90, C).seal(); const f = await run(c); assert.deepEqual(bad(f), ["missing:fail", "directions:fail"]); assert.equal(f.transfers[3]!.status, "Missing");
  assert.deepEqual(bad(await run(all(paid()).transfer("late", A, HOLDER, 11_999))), ["missing:fail"]);
});
test("a payment registered under another recipient is flagged, because it would hide a split", async () => {
  const c = paid().register("t1", "in").register("t2", "out").register("t3", "out", 5_000, 91, C).register("t4", "out").register("t5", "out").seal(); const f = await run(c);
  assert.deepEqual(bad(f), ["counterparties:fail"]); assert.match(f.checks.find((x) => x.id === "counterparties")!.detail, new RegExp(`transfer 3 was with ${B} but was registered as ${C}`));
});
test("a transfer to self is expected to name the holder", async () => {
  const c = new Chain(2).transfer("s", HOLDER, HOLDER, 100).register("s", "self").seal(); assert.equal((await run(c)).verdict, "COMPLETE");
  assert.deepEqual(bad(await run(new Chain(2).transfer("s", HOLDER, HOLDER, 100).register("s", "self", 5_000, 92, A).seal())), ["counterparties:fail"]);
});
test("a refusal keeps only a hash in public, and the examiner's copy shows a reason that matches it", async () => {
  const reason = { text: "Claimed as privileged", salt: handle("salt") as Hex }; const c = paid().register("t1", "in").register("t2", "out").register("t3", "out").register("t5", "out").refuse("t4", reasonHash(reason)).seal();
  const ev = await evidence(c); const f = evaluate(ev); assert.deepEqual(bad(f), ["refusals:fail"]); assert.equal(f.transfers[3]!.reasonHash, reasonHash(reason)); assert.equal(f.transfers[3]!.reason, undefined);
  const pub = renderHtml(buildReport(f, ev, "s")); assert.ok(!pub.includes("privileged")); assert.match(pub, /reason was given to the examiner only/);
  const key = handle("t4"); const view = examinerView(f, { amounts: AMOUNTS, reasons: { [key]: reason } }); assert.equal(view.rows[3]!.reason, reason.text); assert.match(renderHtml(buildReport(f, ev, "s", view)), /Reason given: Claimed as privileged/);
  assert.equal(examinerView(f, { amounts: AMOUNTS, reasons: { [key]: { ...reason, text: "Something else" } } }).rows[3]!.reason, undefined);
  assert.notEqual(reasonHash(reason), reasonHash({ ...reason, salt: handle("other salt") as Hex }));
});
test("split payments: only recipients with two or more withheld payments are listed, and a total is never in the findings", async () => {
  const ev = await evidence(all(paid())); const f = evaluate(ev); assert.deepEqual(splitRecipients(f), [{ recipient: B, payments: 3 }]);
  const x = examinerView(f, { amounts: AMOUNTS }); assert.equal(x.check.result, "pass"); assert.match(x.check.detail, /2 transfers met the rule, out of 5/); assert.deepEqual(x.splits, [{ recipient: B, payments: 2 }]);
  const shown = examinerView(f, { amounts: AMOUNTS, totals: { [B]: "1998" } }); assert.deepEqual(shown.splits, [{ recipient: B, payments: 2, total: "1998" }]);
  const r = buildReport(f, ev, "s", shown); assert.match(renderHtml(r), /0\.001998 cTEST/); assert.ok(!JSON.stringify(r.findings).includes("1998")); assert.match(renderHtml(buildReport(f, ev, "s", examinerView(f, { amounts: AMOUNTS, totals: { [B]: "0" } }))), /Below the threshold/);
});
test("amounts the contract cannot produce, or that are missing, are not accepted", async () => {
  const f = await run(all(paid())); assert.equal(examinerView(f, { amounts: { ...AMOUNTS, [handle("t4")]: "999" } }).check.result, "fail"); assert.equal(examinerView(f, { amounts: {} }).check.result, "unverified");
});
test("a yes or no matter: the public sees the question and the verdict, and only the examiner's copy has the answer", async () => {
  const c = all(paid("paid to")); c.subject = B; const ev = await evidence(c); const f = evaluate(ev); assert.equal(f.verdict, "COMPLETE"); assert.equal(f.terms!.subject, B); assert.match(askText(f), new RegExp(`payments to ${B} add up to 0.001 cTEST or more`));
  const pub = renderHtml(buildReport(f, ev, "s")); assert.ok(!/<h2>Answer/.test(pub)); assert.match(pub, /cannot tell what the answer was/);
  const r = buildReport(f, ev, "s", examinerView(f, { answer: false })); assert.equal(r.verdict, "COMPLETE"); assert.match(renderHtml(r), /<strong>No\.<\/strong>/); assert.ok(!/<th>Amount/.test(renderHtml(r))); assert.deepEqual(splitRecipients(f), []);
  assert.equal(r.findingsHash, buildReport(f, ev, "s").findingsHash); assert.equal(buildReport(f, ev, "s", examinerView(f, {})).verdict, "UNVERIFIED");
});
test("an answer from a matter with an omission says not to rely on it", async () => {
  const f = await run(paid("paid out").register("t1", "in").register("t2", "out").register("t3", "out").register("t5", "out").seal()); const x = examinerView(f, { answer: false });
  assert.equal(f.verdict, "INCOMPLETE"); assert.match(x.check.detail, /Do not rely on it/);
});
test("a balance matter reads no transfers and asks for no public result", async () => {
  const c = new Chain(2).transfer("t1", A, HOLDER, 100).seal(); c.ask = "balance"; c.result = new Error("must not be asked");
  const source = c.source("s", () => { throw new Error("must not be read"); }); const f = await run(c, { source }); assert.equal(f.verdict, "COMPLETE"); assert.deepEqual(f.checks.map((x) => x.id), ["factory", "sealed", "balance"]); assert.deepEqual(f.transfers, []);
  assert.equal(examinerView(f, { answer: true }).check.detail, "The answer is yes."); c.status = "Open"; assert.equal((await run(c, { source })).verdict, "UNVERIFIED");
});
test("the current factory is asked first, and an unknown matter is rejected by both", async () => {
  const c = all(paid()); assert.equal((await evidence(c)).factory, NEWER); assert.equal((await evidence(c)).version, 2); c.genuine = false; const f = await run(c); assert.deepEqual(bad(f), ["factory:fail"]); assert.equal(f.factory, NEWER);
  const old = new Chain(1).transfer("t1", A, HOLDER, 100).register("t1", "in").seal(); const ev = await evidence(old); assert.deepEqual([ev.version, ev.factory, evaluate(ev).schema], [1, FACTORY, 1]); assert.equal(evaluate(await evidence(old, { version1: undefined })).verdict, "INCOMPLETE");
});
