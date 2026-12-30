import { useEffect, useState, type ReactNode } from "react";
import { VERDICT_TEXT, formatAmount, type Check, type ExaminerView, type Findings, type TransferFinding, type Verdict } from "@checker";

const EXPLORER = "https://testnet.bscscan.com";
export const short = (v: string) => `${v.slice(0, 6)}\u2026${v.slice(-4)}`;
export function Ref({ kind, value, full }: { kind: "tx" | "address"; value: string; full?: boolean }) {
  return <a className="ref" href={`${EXPLORER}/${kind}/${value}`} target="_blank" rel="noreferrer" title={value} aria-label={`${kind === "tx" ? "Transaction" : "Address"} ${value}, opens BscScan`}>{full ? value : short(value)}</a>;
}
export const Bar = ({ label = "Withheld", w }: { label?: string; w?: string }) => <span className="bar" role="img" aria-label={label} style={w ? { width: w } : undefined} />;
export const Amount = ({ v, d }: { v: string | bigint; d: number }) => <span className="amt">{formatAmount(String(v), d)}</span>;
export function Stamp({ verdict, children }: { verdict: Verdict; children?: ReactNode }) {
  return <div className={`stamp ${verdict}`} role="status"><strong key={verdict}>{verdict}</strong><p>{VERDICT_TEXT[verdict]}</p>{children}</div>;
}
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
  const t = f.terms!; const { symbol, decimals } = f.token!;
  return <dl className="terms">
    <div><dt>Rule</dt><dd>Transfers of <Amount v={t.threshold} d={decimals} /> {symbol} or more are produced</dd></div>
    <div><dt>Token</dt><dd>{symbol} <Ref kind="address" value={t.token} /></dd></div>
    <div><dt>Holder</dt><dd><Ref kind="address" value={t.holder} /></dd></div>
    <div><dt>Examiner</dt><dd><Ref kind="address" value={t.examiner} /></dd></div>
    <div><dt>Scope</dt><dd className="amt">Block {f.scope?.fromBlock ?? t.fromBlock}{f.scope ? ` to ${f.scope.toBlock}` : " onwards"}</dd></div>
    <div><dt>Deadline</dt><dd>{new Date(t.deadline * 1000).toLocaleString()}</dd></div>
    <div><dt>Status</dt><dd>{f.status}</dd></div>
    {f.responsiveCount !== undefined && <div><dt>Transfers meeting the rule</dt><dd className="amt">{f.responsiveCount}</dd></div>}
  </dl>;
}
export function Transfers({ f, examiner, extra, caption }: { f: Findings; examiner?: ExaminerView; extra?: { head: string; cell: (t: TransferFinding) => ReactNode }; caption: string }) {
  const d = f.token?.decimals ?? 0;
  return <><p className="fine">{caption}</p><div className="scroll" tabIndex={0} role="region" aria-label="Transfers"><table className="ledger">
    <thead><tr><th scope="col">No.</th><th scope="col">Direction</th><th scope="col">Status</th>{examiner && <th scope="col" className="num">Amount</th>}{extra && <th scope="col">{extra.head}</th>}<th scope="col">Transaction</th><th scope="col" className="num">Block</th><th scope="col" className="num">Log</th></tr></thead>
    <tbody>{f.transfers.map((t) => {
      const e = examiner?.rows[t.n - 1]; const s = e && e.status !== "Unknown" ? e.status : t.status; const flagged = s === "Missing" || s === "Refused";
      return <tr key={t.n} className={flagged ? "flag" : undefined}>
        <td className="amt">{t.n}</td><td>{DIRECTION[t.direction]}</td><td><span className={flagged ? "bad" : undefined}>{s}</span>{t.reason && <small>{"\u201c"}{t.reason}{"\u201d"}</small>}</td>
        {examiner && <td className="num">{e?.status === "Produced" ? <Amount v={e.amount!} d={d} /> : e?.status === "Withheld" ? <Bar /> : "\u2013"}</td>}
        {extra && <td>{extra.cell(t)}</td>}
        <td><Ref kind="tx" value={t.txHash} /></td><td className="num amt">{t.block}</td><td className="num amt">{t.logIndex}</td>
      </tr>;
    })}</tbody>
  </table></div></>;
}
const RESULT = { pass: "Passed", fail: "Failed", unverified: "Not verified" } as const;
/** Transaction hashes in a finding become links. Encrypted handles look the same but are not transactions. */
export const Detail = ({ c }: { c: Check }) => <>{c.detail.split(/(0x[0-9a-fA-F]{64})/).map((p, i) => (i % 2 && c.id !== "unexpected" ? <Ref key={i} kind="tx" value={p} /> : p))}</>;
export function Checks({ checks }: { checks: Check[] }) {
  return <ol className="checks">{checks.map((c) => <li key={c.id} className={c.result}><span className="result">{RESULT[c.result]}</span><div><strong>{c.title}</strong><p><Detail c={c} /></p></div></li>)}</ol>;
}
