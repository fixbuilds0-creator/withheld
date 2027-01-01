import { useEffect, useState } from "react";
import { LEFT_OUT, Payments, ROWS, type View } from "../Hero.tsx";
import { Link } from "../router.tsx";
import { MISSING, SAMPLES } from "../samples.ts";
import { Bar, Samples } from "../ui.tsx";
import { tint } from "../brand.tsx";

const VIEWS = ["Holder", "Examiner", "Public"];
const STEPS: [string, string][] = [
  ["Examiner", "Proposes the terms: one wallet, one token, one question, a threshold and a deadline."],
  ["Holder", "Accepts, then gives the matter's contract access to each encrypted amount."],
  ["Contract", "Compares each amount with the threshold without decrypting it. The examiner can open the result, never the original."],
  ["Holder", "Seals the matter. The contract tests, still encrypted, that the money in and out matches the closing balance."],
  ["Anyone", "Compares every public transfer with what was registered. A missing one is named."]];
export function Home() {
  const [view, setView] = useState<View>(0); const [omit, setOmit] = useState(false); const [touched, touch] = useState(false);
  // Opens with every amount showing, then the glass slides over the small ones.
  useEffect(() => { if (touched) return; const t = setTimeout(() => setView(1), 1000); return () => clearTimeout(t); }, [touched]);
  const look = (v: View) => { touch(true); setView(v); }; const drop = () => { touch(true); setOmit(!omit); if (!omit && !view) setView(1); };
  return <>
    <div className="hero"><div className="pitch"><h1>Prove nothing was left out.</h1>
      <p>Withheld checks disclosures of confidential token payments. Small amounts stay behind the glass, every one of them still counts, and a missing one shows.</p>
      <p className="actions"><Link className="button" to={`/verify/${MISSING.report.findings.matter}`}>Open a real matter</Link></p>
      <div className="ctl"><div className="seg" role="group" aria-label="See the payments as">{VIEWS.map((v, i) => <button key={v} type="button" aria-pressed={view === i} onClick={() => look(i as View)}>{v}</button>)}</div>
        <button type="button" className="second" onClick={drop}>{omit ? "Put it back" : "Leave one out"}</button></div>
      <p className="fine" role="status">Invented amounts. The checker would report <strong>{omit ? "INCOMPLETE" : "COMPLETE"}</strong>.</p></div>
      <Payments view={view} omit={omit} /></div>

    <section className="claim"><h2>Viewing keys show what someone chose to disclose. Withheld proves what they left out.</h2>
      <p>In a dispute or an audit, one side hands over payment records and the other cannot tell whether something was held back. Opening every payment would settle it, but shows far more than was agreed. Withheld applies an agreed rule to every transfer while the amounts stay encrypted, then checks the result against the public chain. <Link to="/why">Compare it with the alternatives</Link></p></section>

    <section><h2>One set of payments, three views</h2>
      <p className="measure">The agreed rule here is that transfers of 10,000 or more are produced. For anything smaller, the examiner learns only that it was below the line.</p>
      <div className="scroll" tabIndex={0} role="region" aria-label="Worked example"><table className="ledger example">
        <caption>Worked example with invented amounts</caption>
        <thead><tr><th scope="col">Transfer</th><th scope="col" className="num">Holder sees</th><th scope="col" className="num">Examiner sees</th><th scope="col" className="num">Public sees</th></tr></thead>
        <tbody>{ROWS.map(({ dir, amount, produced }, i) => { const gone = omit && i === LEFT_OUT; const t = tint(i + 1); return <tr key={i} className={gone ? "Missing" : undefined}>
          <th scope="row">{i + 1} {dir}</th><td className={`num amt c-${t}`}>{amount}</td><td className="num">{gone ? "Nothing" : produced ? <span className={`amt c-${t}`}>{amount}</span> : <Bar t={t} />}</td>
          <td className="num">{gone ? "Missing" : <Bar t={t} label="Registered, amount hidden" />}</td></tr>; })}</tbody></table></div></section>

    <section><h2>Ask for an answer instead of amounts</h2>
      <p className="measure">Some questions need no amount at all. The examiner can ask one of these and learn only yes or no:</p>
      <ul className="measure"><li>Did everything paid out add up to this much?</li><li>Did payments to this address add up to this much?</li><li>Does the wallet hold at least this much?</li></ul>
      <p className="measure">Cutting one payment into smaller ones does not hide it either. Withheld payments to the same recipient are added up while still encrypted, and the examiner sees the total if it reaches the threshold.</p>
      <p><Link to="/features">See every feature</Link></p></section>

    <section><h2>Real matters on testnet</h2><Samples n={3} />{SAMPLES.length > 3 && <p><Link to="/verify">See all {SAMPLES.length}</Link></p>}</section>

    <section><h2>Who does what</h2><ol className="steps">{STEPS.map(([who, text], i) => <li key={i}><strong>{who}</strong><p>{text}</p></li>)}</ol></section>
  </>;
}
