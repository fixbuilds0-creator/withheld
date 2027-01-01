import type { Ask, Direction, Hex } from "@checker";

/**
 * How closely could examiners who compare notes pin down each amount? The holder's own amounts go in, every answer those
 * amounts give is worked out, and then only the answers are used to bound each amount again. Runs in the holder's browser.
 *
 * Every bound returned is one that can really be deduced. A cleverer combination might narrow an amount further,
 * and knowledge from outside the chain is not counted, so treat a result as "at least this much is revealed".
 */
export const MAX = 2n ** 64n - 1n;
export type Range = [low: bigint, high: bigint];
export interface Move { handle: string; direction: Direction; to: Hex; block: number; /** minted or wrapped, redeemed or unwrapped: the amount is public */ open: boolean }
/** registered: the handles the matter covers. until: the last block it covers. */
export interface Asked { ask: Ask; threshold: bigint; subject?: Hex; splits: boolean; registered: ReadonlySet<string>; until: number }
type Fact = { terms: Map<string, bigint>; low: bigint; high: bigint };
const START = "start"; const WIDE = 2n ** 200n;
const low = (h: string) => h.toLowerCase(); const min = (a: bigint, b: bigint) => (a < b ? a : b); const max = (a: bigint, b: bigint) => (a > b ? a : b);
const floor = (a: bigint, b: bigint) => { const q = a / b; return a % b !== 0n && a < 0n !== b < 0n ? q - 1n : q; }; const ceil = (a: bigint, b: bigint) => -floor(-a, b);
const sign = (m: Move) => (m.direction === "in" ? 1n : m.direction === "out" ? -1n : 0n);

/** Every answer a matter gives an examiner, worked out from the holder's own amounts. */
function learned(m: Asked, moves: Move[], own: ReadonlyMap<string, bigint>): Fact[] {
  const sum = (ms: Move[]) => ms.reduce((s, x) => s + own.get(x.handle)!, 0n); const all = (ms: Move[]) => new Map(ms.map((x) => [x.handle, 1n]));
  const side = (terms: Fact["terms"], value: bigint): Fact => (value >= m.threshold ? { terms, low: m.threshold, high: WIDE } : { terms, low: 0n, high: m.threshold - 1n });
  if (m.ask === "balance") {
    const ms = moves.filter((x) => x.block <= m.until && sign(x)); const terms = new Map([[START, 1n], ...ms.map((x): [string, bigint] => [x.handle, sign(x)])]);
    return [side(terms, ms.reduce((s, x) => s + sign(x) * own.get(x.handle)!, own.get(START)!))];
  }
  const mine = moves.filter((x) => m.registered.has(x.handle)); const out = mine.filter((x) => x.direction === "out");
  if (m.ask === "paid out") return out.length ? [side(all(out), sum(out))] : [];
  if (m.ask === "paid to") { const to = out.filter((x) => low(x.to) === low(m.subject!)); return to.length ? [side(all(to), sum(to))] : []; }
  const facts = mine.map((x): Fact => { const v = own.get(x.handle)!; return v >= m.threshold ? { terms: all([x]), low: v, high: v } : { terms: all([x]), low: 0n, high: m.threshold - 1n }; });
  if (m.splits) for (const to of new Set(out.map((x) => low(x.to)))) {
    const held = out.filter((x) => low(x.to) === to && own.get(x.handle)! < m.threshold); const total = sum(held);
    if (held.length > 1) facts.push(total >= m.threshold ? { terms: all(held), low: total, high: total } : { terms: all(held), low: 0n, high: m.threshold - 1n });
  }
  return facts;
}
/** One answer minus another, when what they share cancels out. Two questions about nearly the same payments say a lot about the difference. */
function differences(facts: Fact[]): Fact[] {
  const found: Fact[] = [];
  for (const a of facts) for (const b of facts) {
    if (a === b || ![...b.terms.keys()].some((k) => a.terms.has(k))) continue;
    const terms = new Map(a.terms); for (const [k, c] of b.terms) { const d = (terms.get(k) ?? 0n) - c; if (d) terms.set(k, d); else terms.delete(k); }
    if (terms.size && terms.size < a.terms.size) found.push({ terms, low: a.low - b.high, high: a.high - b.low });
  }
  return found;
}
const term = (c: bigint, [l, h]: Range): Range => (c > 0n ? [c * l, c * h] : [c * h, c * l]);
function bounds(every: Fact[], moves: Move[], own: ReadonlyMap<string, bigint>, fresh: boolean): Map<string, Range> {
  const r = new Map<string, Range>(moves.map((m) => [m.handle, m.open ? [own.get(m.handle)!, own.get(m.handle)!] : [0n, MAX]])); r.set(START, [0n, fresh ? 0n : MAX]);
  for (let pass = 0, changed = true; changed && pass < 60; pass++) {
    changed = false;
    for (const f of every) {
      let lo = 0n, hi = 0n; for (const [k, c] of f.terms) { const [a, b] = term(c, r.get(k)!); lo += a; hi += b; }
      for (const [k, c] of f.terms) {
        const now = r.get(k)!; const [a, b] = term(c, now); const from = f.low - (hi - b), to = f.high - (lo - a); // what this term alone must lie between
        const next: Range = c > 0n ? [max(now[0], ceil(from, c)), min(now[1], floor(to, c))] : [max(now[0], ceil(to, c)), min(now[1], floor(from, c))];
        if (next[0] !== now[0] || next[1] !== now[1]) { r.set(k, next); changed = true; const [a2, b2] = term(c, next); lo += a2 - a; hi += b2 - b; }
      }
    }
  }
  return r;
}

export interface Narrowed { handle: string; own: bigint; before: Range; after: Range }
/** before: from earlier matters alone. after: with the new one added. start is the balance just before the first transfer given, or undefined if the wallet had never held the token, which is public. */
export function narrow(moves: Move[], amounts: Readonly<Record<string, string | bigint>>, start: bigint | undefined, earlier: Asked[], next: Asked): { rows: Narrowed[]; answer?: boolean } {
  const ms = moves.map((m) => ({ ...m, handle: low(m.handle) })); const own = new Map<string, bigint>([[START, start ?? 0n], ...Object.entries(amounts).map(([h, v]): [string, bigint] => [low(h), BigInt(v)])]);
  const clean = (a: Asked): Asked => ({ ...a, registered: new Set([...a.registered].map(low)) });
  // A balance can never go below zero, which anyone may use.
  const standing: Fact[] = []; const terms = new Map([[START, 1n]]); for (const m of ms) { if (!sign(m)) continue; terms.set(m.handle, sign(m)); if (sign(m) < 0n) standing.push({ terms: new Map(terms), low: 0n, high: WIDE }); }
  const old = earlier.flatMap((m) => learned(clean(m), ms, own)); const added = learned(clean(next), ms, own);
  // Differences are only taken between answers, so a long history stays quick.
  const solve = (facts: Fact[]) => bounds([...standing, ...facts, ...differences(facts)], ms, own, start === undefined);
  const before = solve(old), after = solve([...old, ...added]);
  return { rows: ms.map((m) => ({ handle: m.handle, own: own.get(m.handle)!, before: before.get(m.handle)!, after: after.get(m.handle)! })), ...(next.ask === "amounts" ? {} : { answer: (added[0]?.low ?? 0n) >= next.threshold }) };
}
