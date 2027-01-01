import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX, narrow, type Asked, type Move } from "../src/wallet/narrow.ts";

const X = `0x${"a".repeat(40)}` as const, Y = `0x${"b".repeat(40)}` as const;
const move = (handle: string, direction: Move["direction"], to: Move["to"], block: number, open = false): Move => ({ handle, direction, to, block, open });
/** 50,000 in through a public wrap, then payments out. */
const IN = move("in", "in", Y, 1, true); const pays = (...to: Move["to"][]) => [IN, ...to.map((t, i) => move(`p${i + 1}`, "out", t, 2 + i))];
const amounts = (...v: number[]) => Object.fromEntries([["in", "50000"], ...v.map((x, i) => [`p${i + 1}`, String(x)])]);
const asked = (ask: Asked["ask"], threshold: number, handles: string[] = [], o: Partial<Asked> = {}): Asked => ({ ask, threshold: BigInt(threshold), splits: true, registered: new Set(handles), until: 1_000, ...o });
const after = (r: ReturnType<typeof narrow>, h: string) => r.rows.find((x) => x.handle === h)!.after.map(Number);

test("one amounts matter: produced amounts are exact, the rest are only below the line", () => {
  const r = narrow(pays(X, Y), amounts(900, 12_000), undefined, [], asked("amounts", 10_000, ["in", "p1", "p2"])); assert.deepEqual(after(r, "p2"), [12_000, 12_000]); assert.deepEqual(after(r, "p1"), [0, 9_999]); assert.equal(r.answer, undefined);
  assert.deepEqual(r.rows[1]!.before.map(Number), [0, 50_000]); // all anyone knew before: it cannot exceed what came in
});
test("a split total narrows two payments to one recipient, but shows neither", () => {
  const r = narrow(pays(X, X), amounts(9_000, 9_500), undefined, [], asked("amounts", 10_000, ["in", "p1", "p2"])); assert.deepEqual(after(r, "p1"), [8_501, 9_999]); assert.deepEqual(after(r, "p2"), [8_501, 9_999]);
  const old = narrow(pays(X, X), amounts(9_000, 9_500), undefined, [], asked("amounts", 10_000, ["in", "p1", "p2"], { splits: false })); assert.deepEqual(after(old, "p1"), [0, 9_999]);
});
test("a question about a single payment bounds that payment", () => {
  const r = narrow(pays(X, Y), amounts(900, 12_000), undefined, [], asked("paid to", 10_000, ["in", "p1", "p2"], { subject: Y })); assert.equal(r.answer, true); assert.equal(after(r, "p2")[0], 10_000); assert.equal(after(r, "p1")[1], 40_000);
});
test("repeated questions close in on an amount from both sides", () => {
  const all = ["in", "p1"]; const r = narrow(pays(X), amounts(9_300), undefined, [asked("paid out", 9_000, all), asked("paid out", 10_000, all)], asked("paid out", 9_500, all)); assert.equal(r.answer, false);
  assert.deepEqual(r.rows[1]!.before.map(Number), [9_000, 9_999]); assert.deepEqual(after(r, "p1"), [9_000, 9_499]);
});
test("two split totals that differ by one payment reveal that payment exactly", () => {
  const ms = pays(X, X, X); const own = amounts(9_000, 9_500, 9_900); const r = narrow(ms, own, undefined, [asked("amounts", 10_000, ["in", "p1", "p2"])], asked("amounts", 10_000, ["in", "p1", "p2", "p3"]));
  assert.deepEqual(after(r, "p3"), [9_900, 9_900]); assert.ok(after(r, "p1")[0]! < 9_000 && after(r, "p1")[1]! > 9_000);
});
test("balance questions either side of a payment bound it", () => {
  const ms = pays(X); const r = narrow(ms, amounts(30_000), undefined, [asked("balance", 45_000, [], { until: 1 })], asked("balance", 25_000)); assert.equal(r.answer, false); assert.deepEqual(after(r, "p1"), [25_001, 50_000]);
});
test("an unknown starting balance weakens what can be deduced", () => { const r = narrow(pays(X), amounts(30_000), 7_000n, [], asked("balance", 25_000)); assert.equal(r.answer, true); assert.equal(after(r, "p1")[0], 0); assert.ok(BigInt(after(r, "p1")[1]!) > 50_000n); });
test("nothing paid to the address is a plain no", () => { const r = narrow(pays(X), amounts(5), undefined, [], asked("paid to", 10, ["in", "p1"], { subject: Y })); assert.equal(r.answer, false); });
test("the real amount always lies inside the bounds", () => {
  let seed = 7; const rand = (n: number) => (seed = (seed * 48_271) % 2_147_483_647) % n;
  for (let run = 0; run < 150; run++) {
    const n = 2 + rand(6); const ms: Move[] = [IN]; const own: Record<string, string> = { in: "50000" }; let left = 50_000;
    for (let i = 1; i <= n; i++) { const d = rand(5) ? "out" : rand(2) ? "in" : "self"; const v = rand(d === "in" ? 15_000 : Math.min(left + 1, 15_000)); ms.push(move(`h${i}`, d, rand(2) ? X : Y, 1 + i)); own[`h${i}`] = String(v); left += d === "in" ? v : d === "out" ? -v : 0; }
    const any = (): Asked => asked((["amounts", "paid out", "paid to", "balance"] as const)[rand(4)]!, 1 + rand(40_000), ms.map((m) => m.handle).filter(() => rand(4)), { subject: rand(2) ? X : Y, until: 1 + rand(n + 2), splits: !!rand(2) });
    for (const r of narrow(ms, own, undefined, Array.from({ length: rand(5) }, any), any()).rows) { assert.ok(r.before[0] <= r.own && r.own <= r.before[1], `before ${run}`); assert.ok(r.after[0] <= r.own && r.own <= r.after[1], `after ${run}`); assert.ok(r.after[0] >= r.before[0] && r.after[1] <= r.before[1] && r.after[1] <= MAX); }
  }
});
test("two hundred payments and five matters stay quick", () => {
  const ms = pays(...Array.from({ length: 200 }, (_, i) => (i % 3 ? X : Y))); const own = amounts(...Array.from({ length: 200 }, (_, i) => 50 + i)); const all = ms.map((m) => m.handle); const t = performance.now();
  narrow(ms, own, undefined, [1, 2, 3, 4].map((k) => asked("amounts", 1_000 * k, all)), asked("paid out", 20_000, all)); assert.ok(performance.now() - t < 2_000, `${performance.now() - t} ms`);
});
