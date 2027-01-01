import type { Evidence, Hex, Transfer } from "@checker";

export const BATCH = 15; // Matter.MAX_BATCH
export const GRANTS = 50; // keeps one multicall near 1.6 million gas
export const DIRECTION_ID = { in: 0, out: 1, self: 2 } as const;
export type Choice = "register" | "refuse" | "leave";
export type Plan =
  | { step: "unknown-opening" } | { step: "grant-opening"; handles: Hex[] } | { step: "accept"; opening: Hex }
  | { step: "grant"; handles: Hex[]; left: number } | { step: "register"; items: { amount: Hex; counterparty: Hex; direction: number }[]; done: number; total: number }
  | { step: "refuse"; handle: Hex; n: number } | { step: "seal"; leftOut: number[] } | { step: "done" };

const zero = (h: string) => /^0x0*$/.test(h);
const low = (h: string) => h.toLowerCase();
export const directionOf = (t: Transfer, holder: string) => (low(t.from) === low(t.to) ? "self" : low(t.to) === low(holder) ? "in" : "out");

/** What the holder should do next, worked out from chain state alone, so a page refresh loses nothing but unsent choices. */
export function holderPlan(ev: Evidence, granted: ReadonlySet<string>, closing: Hex, choices: Readonly<Record<string, Choice>>): Plan {
  if (ev.status === "Proposed") {
    if (!ev.openingOnChain) return { step: "unknown-opening" };
    if (!zero(ev.openingOnChain) && !granted.has(low(ev.openingOnChain))) return { step: "grant-opening", handles: [ev.openingOnChain] };
    return { step: "accept", opening: ev.openingOnChain };
  }
  if (ev.status !== "Open") return { step: "done" };
  const recorded = new Set([...ev.registrations, ...ev.refusals].map((r) => low(r.handle)));
  const unique = new Map<string, { t: Transfer; n: number }>();
  ev.transfers.forEach((t, i) => { if (!unique.has(low(t.handle))) unique.set(low(t.handle), { t, n: i + 1 }); });
  const pending = [...unique].filter(([h]) => !recorded.has(h));
  const by = (c: Choice) => pending.filter(([h]) => (choices[h] ?? "register") === c).map(([, x]) => x);
  const register = by("register");
  const need = [...register.map((x) => x.t.handle), ...(zero(closing) ? [] : [closing])].filter((h, i, a) => !granted.has(low(h)) && a.findIndex((x) => low(x) === low(h)) === i);
  if (need.length) return { step: "grant", handles: need.slice(0, GRANTS), left: need.length };
  if (register.length) return { step: "register", items: register.slice(0, BATCH).map(({ t }) => { const d = directionOf(t, ev.terms!.holder); return { amount: t.handle, counterparty: d === "in" ? t.from : t.to, direction: DIRECTION_ID[d] }; }), done: ev.registrations.length, total: ev.registrations.length + register.length };
  const refuse = by("refuse")[0];
  if (refuse) return { step: "refuse", handle: refuse.t.handle, n: refuse.n };
  return { step: "seal", leftOut: by("leave").map((x) => x.n) };
}
