import { useState } from "react";
import { Link } from "../router.tsx";
import { SAMPLES } from "../samples.ts";
import { Bar, Stamp } from "../ui.tsx";

const ROWS: [string, string, boolean][] = [["In", "50,000", true], ["Out", "900", false], ["Out", "12,000", true], ["Out", "9,999", false], ["Out", "10,000", true]];
export function Home() {
  const [omit, setOmit] = useState(false);
  return <>
    <section className="lede"><h1>Viewing keys show what someone chose to disclose. Withheld proves what they <span className="redact">left out</span>.</h1>
      <div><p>Confidential tokens hide payment amounts. When a wallet's owner has to hand records to a liquidator, auditor or opposing expert, the other side cannot tell whether something was held back.</p>
        <p>Withheld applies an agreed rule to every transfer while the amounts stay encrypted, then checks the result against the public chain. A missing transfer is named.</p>
        <p className="actions"><Link className="button" to={`/verify/${SAMPLES[1]!.report.findings.matter}`}>Open a matter with a payment left out</Link></p></div></section>

    <section><h2>One set of payments, three views</h2>
      <p className="measure">The agreed rule is that transfers of 10,000 or more are produced. Anything smaller stays hidden, and the examiner learns only that it was below the line.</p>
      <div className="scroll" tabIndex={0} role="region" aria-label="Worked example"><table className="ledger example">
        <caption>Worked example with invented amounts</caption>
        <thead><tr><th scope="col">Transfer</th><th scope="col" className="num">Holder sees</th><th scope="col" className="num">Examiner sees</th><th scope="col">Public sees</th></tr></thead>
        <tbody>{ROWS.map(([dir, amount, produced], i) => { const gone = omit && i === 2; return <tr key={i} className={gone ? "flag" : undefined}>
          <td>{i + 1}. {dir}</td><td className="num amt">{amount}</td><td className="num">{gone ? <span className="bad">Nothing</span> : produced ? <span className="amt">{amount}</span> : <Bar />}</td>
          <td>{gone ? <span className="bad">Missing</span> : "Registered"}</td></tr>; })}</tbody></table></div>
      <div className="try"><label className="tick"><input type="checkbox" checked={omit} onChange={(e) => setOmit(e.target.checked)} /> Leave out the 12,000 payment</label>
        <Stamp verdict={omit ? "INCOMPLETE" : "COMPLETE"} /></div>
      <p className="fine">This table is an illustration. The matters below ran on testnet with the same amounts.</p></section>

    <section><h2>Three matters on testnet</h2>
      <ul className="cases">{SAMPLES.map(({ report: r, title, text }) => <li key={title}><Link to={`/verify/${r.findings.matter}`}><h3>{title}</h3><p>{text}</p><span className={`tag ${r.verdict}`}>{r.verdict}</span></Link></li>)}</ul></section>

    <section><h2>How a matter runs</h2><ol className="steps">
      <li><strong>The examiner proposes terms.</strong> One wallet, one token, a start block, a threshold and a deadline.</li>
      <li><strong>The holder accepts.</strong> They grant the matter's contract access to each encrypted amount.</li>
      <li><strong>The contract applies the rule.</strong> It compares each amount with the threshold without decrypting it. The examiner can open the result, never the original.</li>
      <li><strong>The holder seals the matter.</strong> The contract tests, still encrypted, that the money in and out matches the closing balance.</li>
      <li><strong>Anyone checks it.</strong> The checker compares every public transfer with what was registered.</li></ol></section>
  </>;
}
