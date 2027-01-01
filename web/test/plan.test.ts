import assert from "node:assert/strict";
import { test } from "node:test";
import type { Evidence, Hex } from "../../checker/src/types.ts";
import { plain } from "../src/wallet/errors.ts";
import { holderPlan, type Choice } from "../src/wallet/plan.ts";

const h = (n: number) => `0x${n.toString(16).padStart(64, "a")}` as Hex; const ZERO = `0x${"0".repeat(64)}` as Hex;
const HOLDER = `0x${"1".repeat(40)}` as Hex, OTHER = `0x${"2".repeat(40)}` as Hex; const CLOSING = h(999);
const matter = (count: number, registered: number, status: Evidence["status"] = "Open") => ({
  status, terms: { holder: HOLDER }, openingOnChain: ZERO, refusals: [],
  transfers: Array.from({ length: count }, (_, i) => ({ handle: h(i), from: i % 2 ? HOLDER : OTHER, to: i % 2 ? OTHER : HOLDER, block: i, logIndex: 0, txHash: h(5000 + i) })),
  registrations: Array.from({ length: registered }, (_, i) => ({ handle: h(i), producedHandle: h(7000 + i), direction: "in" })),
}) as unknown as Evidence;
const all = (n: number, closing = CLOSING) => new Set([...Array.from({ length: n }, (_, i) => h(i)), closing].map((x) => x.toLowerCase()));
const pick = (o: Record<number, Choice>) => Object.fromEntries(Object.entries(o).map(([n, c]) => [h(Number(n)), c]));

test("a new wallet accepts with a zero opening balance", () => { assert.deepEqual(holderPlan(matter(0, 0, "Proposed"), new Set(), ZERO, {}), { step: "accept", opening: ZERO }); });
test("an earlier balance is granted before accepting, and an unknown one stops", () => {
  const ev = { ...matter(0, 0, "Proposed"), openingOnChain: h(50) };
  assert.deepEqual(holderPlan(ev, new Set(), CLOSING, {}), { step: "grant-opening", handles: [h(50)] });
  assert.deepEqual(holderPlan(ev, new Set([h(50)]), CLOSING, {}), { step: "accept", opening: h(50) });
  assert.equal(holderPlan({ ...ev, openingOnChain: null }, new Set(), CLOSING, {}).step, "unknown-opening");
});
test("34 transfers are granted together, then registered 15, 15 and 4 at a time", () => {
  let p = holderPlan(matter(34, 0), new Set(), CLOSING, {}); assert.ok(p.step === "grant" && p.handles.length === 35);
  p = holderPlan(matter(34, 0), all(34), CLOSING, {}); assert.ok(p.step === "register" && p.items.length === 15 && p.done === 0 && p.total === 34);
  p = holderPlan(matter(34, 30), all(34), CLOSING, {}); assert.ok(p.step === "register" && p.items.length === 4 && p.done === 30 && p.total === 34);
  assert.deepEqual(holderPlan(matter(34, 34), all(34), CLOSING, {}), { step: "seal", leftOut: [] });
});
test("a refresh half way through granting only asks for what is left", () => { const p = holderPlan(matter(5, 0), new Set([h(0), h(1)]), CLOSING, {}); assert.ok(p.step === "grant" && p.handles.join() === [h(2), h(3), h(4), CLOSING].join()); });
test("directions and the other side come from the log", () => { const p = holderPlan(matter(2, 0), all(2), CLOSING, {}); assert.ok(p.step === "register" && p.items.map((i) => i.direction).join() === "0,1" && p.items.every((i) => i.counterparty === OTHER)); });
test("a balance matter needs access to the balance and nothing else, then a seal", () => {
  const ev = matter(0, 0); assert.deepEqual(holderPlan(ev, new Set(), CLOSING, {}), { step: "grant", handles: [CLOSING], left: 1 }); assert.deepEqual(holderPlan(ev, new Set([CLOSING.toLowerCase()]), CLOSING, {}), { step: "seal", leftOut: [] });
});
test("a transfer that arrives before sealing sends the holder back to grant it and the new balance", () => {
  const p = holderPlan(matter(6, 5), all(5), h(1000), {}); assert.ok(p.step === "grant" && p.handles.join() === [h(5), h(1000)].join());
});
test("a left-out transfer is never granted, and is named before sealing", () => {
  const c = pick({ 2: "leave" }); const g = holderPlan(matter(5, 0), new Set(), CLOSING, c); assert.ok(g.step === "grant" && !g.handles.includes(h(2)));
  const ev = matter(5, 0); ev.registrations = [0, 1, 3, 4].map((i) => ({ handle: h(i), producedHandle: h(i), direction: "in" }));
  assert.deepEqual(holderPlan(ev, all(5), CLOSING, c), { step: "seal", leftOut: [3] });
});
test("a refused transfer is never granted, and is refused after the rest", () => {
  const c = pick({ 4: "refuse" }); const g = holderPlan(matter(5, 0), new Set(), CLOSING, c); assert.ok(g.step === "grant" && !g.handles.includes(h(4)));
  assert.deepEqual(holderPlan(matter(5, 4), all(4), CLOSING, c), { step: "refuse", handle: h(4), n: 5 });
});
test("more than 50 grants are split", () => { const p = holderPlan(matter(60, 0), new Set(), CLOSING, {}); assert.ok(p.step === "grant" && p.handles.length === 50 && p.left === 61); });
test("a sealed matter has nothing left to do", () => { assert.equal(holderPlan(matter(5, 5, "Sealed"), new Set(), CLOSING, {}).step, "done"); });
test("errors become plain messages", () => {
  assert.match(plain({ name: "X", cause: { name: "UserRejectedRequestError", code: 4001 } }), /declined/); assert.match(plain(new Error("insufficient funds for gas * price + value")), /testnet BNB/);
  assert.match(plain({ name: "ContractFunctionExecutionError", cause: { name: "ContractFunctionRevertedError", data: { errorName: "AccessNotGranted" } } }), /new transfer/); assert.match(plain({ name: "RelayerRequestFailedError" }), /decryption service/);
  assert.match(plain(undefined), /Something went wrong/);
});
