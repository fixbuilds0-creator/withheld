import { useEffect, useState, type ReactNode } from "react";
import { askText, formatAmount, verdictText, type Check, type ExaminerView, type Findings, type TransferFinding, type Verdict } from "@checker";
import { Stack, rowsOf, tint, type Row } from "./brand.tsx";
import { Link } from "./router.tsx";
import { SAMPLES } from "./samples.ts";

const EXPLORER = "https://testnet.bscscan.com";
export const short = (v: string) => `${v.slice(0, 6)}\u2026${v.slice(-4)}`;
export function Ref({ kind, value, full }: { kind: "tx" | "address"; value: string; full?: boolean }) {
  return <a className="ref" href={`${EXPLORER}/${kind}/${value}`} target="_blank" rel="noreferrer" title={value} aria-label={`${kind === "tx" ? "Transaction" : "Address"} ${value}, opens BscScan`}>{full ? value : short(value)}</a>;
}
/** An amount behind glass. */
export const Bar = ({ label = "Withheld", t = "cream" }: { label?: string; t?: string }) => <span className={`bar strip glass t-${t}`} role="img" aria-label={label} />;
export const Amount = ({ v, d }: { v: string | bigint; d: number }) => <span className="amt">{formatAmount(String(v), d)}</span>;
export function Stamp({ verdict, f, rows = [], children }: { verdict: Verdict; f: Findings; rows?: Row[]; children?: ReactNode }) {
  return <div className={`stamp panel ${verdict}`}><div className="verdict" role="status"><strong key={verdict}>{verdict}</strong><p>{verdictText(verdict, f)}</p>{children}</div><Stack rows={rows} /></div>;
}
export const Samples = ({ n }: { n?: number }) => <ul className="bands">{SAMPLES.slice(0, n).map(({ report: r, title, text }) => <li key={title}><Link to={`/verify/${r.findings.matter}`} className={`band ${r.verdict}`}><span><strong>{r.verdict}</strong><span>{title}. {text}</span></span><Stack rows={rowsOf(r.findings)} across /></Link></li>)}</ul>;
export function Elapsed({ children }: { children: ReactNode }) {
  const [s, set] = useState(0);
  useEffect(() => { const t0 = Date.now(); const t = setInterval(() => set(Math.floor((Date.now() - t0) / 1000)), 1000); return () => clearInterval(t); }, []);
  return <p className="wait" role="status">{children} <span className="amt" aria-hidden="true">{s} s</span></p>;
}
export function Notice({ kind = "note", title, children }: { kind?: "note" | "warn"; title?: string; children: ReactNode }) {
  return <div className={`notice ${kind}`} role={kind === "warn" ? "alert" : undefined}>{title && <strong>{title}</strong>}<div>{children}</div></div>;
}
export function Copy({ text, children = "Copy" }: { text: string; children?: ReactNode }) {
  const [done, set] = useState(false);
  return <button type="button" className="quiet" onClick={() => navigator.clipboard.writeText(text).then(() => { set(true); setTimeout(() => set(false), 1500); })}>{done ? "Copied" : children}</button>;
}
export function save(name: string, type: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type })); const a = document.createElement("a"); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
}
export const DIRECTION = { in: "In", out: "Out", self: "To self" } as const;

export function Terms({ f }: { f: Findings }) {
  const t = f.terms!; const { symbol } = f.token!; const [before, after] = askText(f).split(t.subject ?? "\n");
  return <dl className="terms">
    <div><dt>Rule</dt><dd>{before}{after !== undefined && <><Ref kind="address" value={t.subject!} />{after}</>}</dd></div>
    {f.schema === 2 && t.ask === "amounts" && <div><dt>Split payments</dt><dd>Smaller payments to one recipient are totalled, and the total is produced if it reaches the same figure</dd></div>}
    <div><dt>Token</dt><dd>{symbol} <Ref kind="address" value={t.token} /></dd></div>
    <div><dt>Holder</dt><dd><Ref kind="address" value={t.holder} /></dd></div>
    <div><dt>Examiner</dt><dd><Ref kind="address" value={t.examiner} /></dd></div>
    {t.ask !== "balance" && <div><dt>Scope</dt><dd className="amt">Block {f.scope?.fromBlock ?? t.fromBlock}{f.scope ? ` to ${f.scope.toBlock}` : " onwards"}</dd></div>}
    <div><dt>Deadline</dt><dd>{new Date(t.deadline * 1000).toLocaleString()}</dd></div>
    <div><dt>Status</dt><dd>{f.status}</dd></div>
    {f.responsiveCount !== undefined && <div><dt>Transfers meeting the rule</dt><dd className="amt">{f.responsiveCount}</dd></div>}
  </dl>;
}
export function Transfers({ f, examiner, extra, caption }: { f: Findings; examiner?: ExaminerView | undefined; extra?: { head: string; cell: (t: TransferFinding) => ReactNode }; caption: string }) {
  const d = f.token?.decimals ?? 0; const amounts = examiner?.rows.some((r) => r.status === "Produced" || r.status === "Withheld");
  return <><p className="fine">{caption}</p><div className="scroll" tabIndex={0} role="region" aria-label="Transfers"><table className="ledger">
    <thead><tr><th scope="col">No.</th><th scope="col">Direction</th><th scope="col">Status</th>{amounts && <th scope="col" className="num">Amount</th>}{extra && <th scope="col">{extra.head}</th>}<th scope="col">Transaction</th><th scope="col" className="num">Block</th><th scope="col" className="num">Log</th></tr></thead>
    <tbody>{f.transfers.map((t) => {
      const e = examiner?.rows[t.n - 1]; const reason = t.reason ?? e?.reason; const s = e && e.status !== "Unknown" ? e.status : t.status; const flagged = s === "Missing" || s === "Refused";
      return <tr key={t.n} className={flagged ? s : undefined}>
        <td className="amt">{t.n}</td><td>{DIRECTION[t.direction]}</td><td><span className={flagged ? "bad" : undefined}>{s}</span>{reason ? <small>{"\u201c"}{reason}{"\u201d"}</small> : t.reasonHash && <small>Reason given to the examiner only</small>}</td>
        {amounts && <td className="num">{e?.status === "Produced" ? <span className={`c-${tint(t.n)}`}><Amount v={e.amount!} d={d} /></span> : e?.status === "Withheld" ? <Bar t={tint(t.n)} /> : "\u2013"}</td>}
        {extra && <td>{extra.cell(t)}</td>}
        <td><Ref kind="tx" value={t.txHash} /></td><td className="num amt">{t.block}</td><td className="num amt">{t.logIndex}</td>
      </tr>;
    })}</tbody>
  </table></div></>;
}
const ICON = { pass: "M5 10.5l3.5 3.5L15 6.5", fail: "M6 6l8 8M14 6l-8 8", unverified: "M7 7.8a3 3 0 1 1 4.2 2.7c-.8.4-1.2.9-1.2 1.8M10 15v.1" } as const;
const RESULT = { pass: "Passed", fail: "Failed", unverified: "Not verified" } as const;
/** Transaction hashes in a finding become links. Encrypted handles look the same but are not transactions. */
export const Detail = ({ c }: { c: Check }) => <>{c.detail.split(/(0x[0-9a-fA-F]{64})/).map((p, i) => (i % 2 && c.id !== "unexpected" ? <Ref key={i} kind="tx" value={p} /> : p))}</>;
export function Checks({ checks }: { checks: Check[] }) {
  return <ol className="checks">{checks.map((c) => <li key={c.id} className={c.result}><span className="result"><svg viewBox="0 0 20 20" aria-hidden="true"><path d={ICON[c.result]} /></svg>{RESULT[c.result]}</span><div><strong>{c.title}</strong><p><Detail c={c} /></p></div></li>)}</ol>;
}
