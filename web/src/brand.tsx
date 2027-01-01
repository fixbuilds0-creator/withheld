import type { ReactNode } from "react";
import type { ExaminerView, Findings } from "@checker";
import { formatAmount } from "@checker";
import { MARK } from "./art/mark.ts";

export const COLOURS = ["orange", "pink", "sky", "yellow", "cream"] as const;
export const tint = (n: number) => COLOURS[(n - 1) % COLOURS.length]!;

const RIB = 5.4, SQUEEZE = 1.7; const RIBS = Array.from({ length: Math.ceil((MARK.width - MARK.from) / RIB) }, (_, i) => MARK.from + i * RIB);
/** Used once per page, so its ids are fixed. */
export const Logo = () => <svg className="logo" viewBox={`0 -33 ${MARK.width} 36`} aria-hidden="true" fill="currentColor">
  <defs><path id="wm" d={MARK.d} /><clipPath id="wm-clear"><rect x="-4" y="-40" width={MARK.from + 4} height="50" /></clipPath>{RIBS.map((x, i) => <clipPath key={i} id={`wm-${i}`}><rect x={x} y="-40" width={RIB - 0.35} height="50" /></clipPath>)}</defs>
  <use href="#wm" clipPath="url(#wm-clear)" />{RIBS.map((x, i) => { const m = x + RIB / 2; return <g key={i} clipPath={`url(#wm-${i})`}><use href="#wm" transform={`translate(${m}) scale(${1 / SQUEEZE} 1) translate(${-m})`} /></g>; })}</svg>;

export type Row = { state: "glass" | "shown" | "missing" | "refused"; amount?: string };
/** Questions show no amounts, so every registered transfer stays behind glass. */
export const rowsOf = (f: Findings, view?: ExaminerView): Row[] => f.transfers.map((t) => {
  const e = view?.rows[t.n - 1]; const s = e && e.status !== "Unknown" ? e.status : t.status;
  return s === "Missing" ? { state: "missing" } : s === "Refused" ? { state: "refused" } : s === "Produced" ? { state: "shown", amount: formatAmount(String(e!.amount), f.token?.decimals ?? 0) } : { state: "glass" };
});
const WORD = { glass: "behind glass", shown: "shown", missing: "missing", refused: "refused" };
/** One strip per transfer. The glass is a fixed picture, so it says nothing about the amount behind it. */
export function Stack({ rows, across }: { rows: Row[]; across?: boolean }) {
  if (!rows.length) return null; const size = rows.length > 12 ? "many" : rows.length > 6 ? "some" : "few"; const count = (s: Row["state"]) => rows.filter((r) => r.state === s).length;
  const label = `${rows.length} transfers: ${(Object.keys(WORD) as Row["state"][]).filter(count).map((s) => `${count(s)} ${WORD[s]}${s === "missing" || s === "refused" ? ` (number ${rows.flatMap((r, i) => (r.state === s ? [i + 1] : [])).join(", ")})` : ""}`).join(", ")}`;
  return <div className={`stack ${across ? "across" : size}`} role="img" aria-label={label}>{rows.map((r, i) => <div key={i} className={`strip ${r.state} t-${tint(i + 1)}`}>{!across && size !== "many" && (r.amount ?? (r.state === "missing" ? `Payment ${i + 1} is missing` : r.state === "refused" ? `Payment ${i + 1} was refused` : ""))}</div>)}</div>;
}
export const Panel = ({ tone, slim, children }: { tone: "sky" | "pink" | "yellow" | "cream"; slim?: boolean; children: ReactNode }) => <div className={`panel p-${tone}${slim ? " slim" : ""}`}>{children}</div>;
