import { sha256, toBytes } from "viem";
import { combined } from "./evaluate.ts";
import type { Evidence, ExaminerView, Findings, Hex, Report } from "./types.ts";

export const TOOL = "withheld-checker";
export const VERSION = "0.1.0";

/** JSON with sorted keys and no spacing, so equal content always gives equal text. */
export function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => `${JSON.stringify(k)}:${canonical(x)}`).join(",")}}`;
  return JSON.stringify(v);
}
export const hashOf = (v: unknown): Hex => sha256(toBytes(canonical(v)));

/**
 * findingsHash covers only what was found, so two reviewers can compare it. The time, RPC sources and any
 * examiner-only amounts sit outside it. reportHash covers the whole file.
 */
export function buildReport(findings: Findings, ev: Evidence, source: string, examiner?: ExaminerView, ranAt = new Date().toISOString()): Report {
  const body = {
    verdict: combined(findings, examiner), findings, findingsHash: hashOf(findings), ...(examiner ? { examiner } : {}),
    run: { tool: TOOL, version: VERSION, ranAt, source, ranges: ev.coverage.ranges, crossCheck: ev.coverage.crossCheck },
  };
  return { ...body, reportHash: hashOf(body) };
}
export function checkReport(r: Report): { findingsIntact: boolean; reportIntact: boolean } {
  const { reportHash, ...body } = r;
  return { findingsIntact: hashOf(r.findings) === r.findingsHash, reportIntact: hashOf(body) === reportHash };
}
/** What was done about a second log source, in words. */
export function crossCheckText(r: Report): string {
  const c = r.run.crossCheck;
  if (!r.run.ranges.length) return "No transfer logs were read.";
  if (c.state === "not done") return "The transfer logs came from one source only. No second source was used.";
  if (c.state === "agrees") return `A second source, ${c.source}, returned the same transfers.`;
  if (c.state === "failed") return `A second source, ${c.source}, was tried but could not supply every block, so the logs rest on one source.`;
  return `A second source, ${c.source}, returned different transfers: ${c.onlyInOne.join("; ")}.`;
}
