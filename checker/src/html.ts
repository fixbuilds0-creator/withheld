import { crossCheckText } from "./report.ts";
import type { Findings, Report, TransferFinding, Verdict } from "./types.ts";

const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export function formatAmount(base: string, decimals: number): string {
  const s = base.padStart(decimals + 1, "0"); const whole = s.slice(0, s.length - decimals).replace(/\B(?=(\d{3})+$)/g, ","); const frac = decimals ? s.slice(-decimals).replace(/0+$/, "") : "";
  return frac ? `${whole}.${frac}` : whole;
}
export const VERDICT_TEXT = {
  COMPLETE: "No in-scope transfer was found to be missing, and every check passed.",
  INCOMPLETE: "At least one check failed. Each failure is listed below.",
  UNVERIFIED: "No failure was proven, but something could not be checked. It is listed below.",
} as const;
export const verdictText = (v: Verdict, f?: Findings) => (v === "COMPLETE" && f?.terms?.ask === "balance" ? "Every check passed." : VERDICT_TEXT[v]);
/** What the matter asks, in one sentence. */
export function askText(f: Findings): string {
  const t = f.terms!; const line = `${formatAmount(t.threshold, f.token?.decimals ?? 0)} ${f.token?.symbol ?? ""}`.trim();
  if (t.ask === "paid out") return `Yes or no: did everything paid out add up to ${line} or more?`;
  if (t.ask === "paid to") return `Yes or no: did payments to ${t.subject} add up to ${line} or more?`;
  if (t.ask === "balance") return `Yes or no: did the wallet hold ${line} or more when the matter was sealed?`;
  return `Transfers of ${line} or more are produced`;
}
const RESULT = { pass: "Passed", fail: "Failed", unverified: "Not verified" } as const;
const EXPLORER: Record<number, string> = { 97: "https://testnet.bscscan.com" };
const CSS = `:root{color-scheme:light}body{font:15px/1.5 Georgia,serif;color:#1a1a18;background:#faf8f2;max-width:62rem;margin:2.5rem auto;padding:0 1.25rem}h1{font-size:1.5rem;margin:0}h2{font-size:1.05rem;margin:2.2rem 0 .5rem;border-bottom:1px solid #1a1a18;padding-bottom:.25rem}.verdict{border:2px solid #1a1a18;padding:1rem 1.25rem;margin:1.5rem 0}.verdict b{font:700 1.7rem/1.2 ui-monospace,Consolas,monospace;letter-spacing:.04em}.verdict p{margin:.4rem 0 0}.INCOMPLETE{border-color:#9b2c1f}.INCOMPLETE b{color:#9b2c1f}.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums}th,td{text-align:left;vertical-align:top;padding:.45rem .8rem .45rem 0;border-bottom:1px solid #d5d0c2}th{font-weight:600;font-size:.85rem}td.num{text-align:right;white-space:nowrap}code{font:12.5px ui-monospace,Consolas,monospace;overflow-wrap:anywhere}a{color:inherit}.fail{color:#9b2c1f;font-weight:700}.bar{display:inline-block;background:#1a1a18;color:#1a1a18;width:6.5rem;height:1em;vertical-align:-.12em;print-color-adjust:exact;-webkit-print-color-adjust:exact}.note{color:#55524a}li{margin:.25rem 0}@media print{body{background:#fff;margin:0;max-width:none}tr{break-inside:avoid}}`;

/** A self-contained page: no scripts and no outside requests. */
export function renderHtml(r: Report): string {
  const f = r.findings; const t = f.terms; const d = f.token?.decimals ?? 0; const unit = esc(f.token?.symbol ?? "");
  const base = EXPLORER[f.chainId];
  const link = (kind: "tx" | "address", v: string, text = v) => (base ? `<a href="${base}/${kind}/${esc(v)}"><code>${esc(text)}</code></a>` : `<code>${esc(text)}</code>`);
  const row = (k: string, v: string) => `<tr><th scope="row">${k}</th><td>${v}</td></tr>`;
  const amounts = !!r.examiner && (t?.ask ?? "amounts") === "amounts";
  const amount = (x: TransferFinding) => {
    const e = r.examiner?.rows[x.n - 1]; if (!e || !amounts) return "";
    return `<td class="num">${e.status === "Produced" ? `${formatAmount(e.amount!, d)} ${unit}` : e.status === "Withheld" ? `<span class="bar" role="img" aria-label="Withheld"></span>` : "&ndash;"}</td>`;
  };
  const statusText = (x: TransferFinding) => { const given = x.reason ?? r.examiner?.rows[x.n - 1]?.reason; const why = given ? `Reason given: ${esc(given)}` : x.reasonHash ? "The reason was given to the examiner only" : ""; const s = r.examiner?.rows[x.n - 1]?.status ?? x.status; const text = s === "Unknown" ? "Registered" : s; return `<span class="${s === "Missing" || s === "Refused" ? "fail" : ""}">${text}</span>${why ? `<br><span class="note">${why}</span>` : ""}`; };
  const allChecks = [...f.checks, ...(r.examiner ? [r.examiner.check] : [])];
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Withheld report: ${r.verdict}</title><style>${CSS}</style></head><body>
<h1>Withheld: completeness report</h1>
<p class="note">${f.chainId === 97 ? "BNB Smart Chain testnet. Test data only." : `Chain ${f.chainId}.`} ${r.examiner ? `<strong>Examiner copy: contains ${r.examiner.answer === undefined ? "produced amounts" : "the answer"}. Do not share publicly.</strong>` : "Public copy: contains no amounts."}</p>
<div class="verdict ${r.verdict}"><b>${r.verdict}</b><p>${verdictText(r.verdict, f)}</p>${allChecks.some((c) => c.result !== "pass") ? `<ul>${allChecks.filter((c) => c.result !== "pass").map((c) => `<li>${esc(c.detail)}</li>`).join("")}</ul>` : ""}</div>
${r.examiner?.answer === undefined ? "" : `<h2>Answer</h2><p>${esc(askText(f))} <strong>${r.examiner.answer ? "Yes" : "No"}.</strong></p>`}
<h2>Terms</h2><div class="scroll"><table>${row("Matter", link("address", f.matter))}${t ? row("Token", `${unit} ${link("address", t.token)}`) + row("Holder", link("address", t.holder)) + row("Examiner", link("address", t.examiner)) + row("Rule", esc(askText(f))) + (f.schema === 2 && t.ask === "amounts" ? row("Split payments", "Smaller payments to one recipient are totalled, and the total is produced if it reaches the same figure") : "") + row("Scope", f.scope ? `Block ${f.scope.fromBlock} to ${f.scope.toBlock}` : `From block ${t.fromBlock}`) + row("Deadline", new Date(t.deadline * 1000).toISOString()) + row("Hash of written terms", `<code>${esc(t.termsHash)}</code>`) : ""}${f.status ? row("Status", esc(f.status)) : ""}${f.responsiveCount === undefined ? "" : row("Transfers meeting the rule", String(f.responsiveCount))}${row("Factory", link("address", f.factory))}</table></div>
${f.transfers.length ? `<h2>Transfers in scope</h2><div class="scroll"><table><thead><tr><th>No.</th><th>Direction</th><th>Status</th>${amounts ? "<th>Amount</th>" : ""}<th>Block</th><th>Log</th><th>Transaction</th></tr></thead><tbody>${f.transfers.map((x) => `<tr><td>${x.n}</td><td>${{ in: "In", out: "Out", self: "To self" }[x.direction]}</td><td>${statusText(x)}</td>${amount(x)}<td>${x.block}</td><td>${x.logIndex}</td><td>${link("tx", x.txHash)}</td></tr>`).join("")}</tbody></table></div>${r.examiner ? "" : `<p class="note">"Registered" means submitted to the rule. The public cannot tell ${(t?.ask ?? "amounts") === "amounts" ? "whether a registered amount was produced or withheld" : "what the answer was"}.</p>`}` : ""}
${r.examiner?.splits?.length ? `<h2>Withheld payments to the same recipient</h2><div class="scroll"><table><thead><tr><th>Recipient</th><th>Payments withheld</th><th>Total</th></tr></thead><tbody>${r.examiner.splits.map((s) => `<tr><td>${link("address", s.recipient)}</td><td>${s.payments}</td><td>${s.total === undefined ? "Not opened" : s.total === "0" ? "Below the threshold" : `${formatAmount(s.total, d)} ${unit}`}</td></tr>`).join("")}</tbody></table></div>` : ""}
<h2>Checks</h2><div class="scroll"><table><thead><tr><th>Check</th><th>Result</th><th>Evidence</th></tr></thead><tbody>${allChecks.map((c) => `<tr><td>${esc(c.title)}</td><td class="${c.result === "fail" ? "fail" : ""}">${RESULT[c.result]}</td><td>${esc(c.detail)}</td></tr>`).join("")}</tbody></table></div>
<h2>Limits of this report</h2><ul>${f.limitations.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>
<h2>How it was produced</h2><div class="scroll"><table>${row("Run at", esc(r.run.ranAt))}${row("Tool", `${esc(r.run.tool)} ${esc(r.run.version)}`)}${row("Log source", `${esc(r.run.source)}, ${r.run.ranges.length} block ranges`)}${row("Second source", esc(crossCheckText(r)))}${row("Findings hash (SHA-256)", `<code>${r.findingsHash}</code>`)}${row("Report hash (SHA-256)", `<code>${r.reportHash}</code>`)}</table></div>
<p class="note">Anyone can rerun the check. Two runs over the same sealed matter should give the same findings hash.</p>
</body></html>
`;
}
