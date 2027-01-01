import { LIMITATIONS } from "@checker";
import { Panel } from "../brand.tsx";
import { Link } from "../router.tsx";

const doc = (id: string, text: string) => <Link to={`/docs/${id}`}>{text}</Link>;

const WHO: [string, string, string, string][] = [
  ["Addresses, times and number of transfers", "Yes", "Yes", "Yes"], ["The question, threshold and scope", "Yes", "Yes", "Yes"], ["Which wallet is examined, and which wallet asked", "Yes", "Yes", "Yes"],
  ["Produced amounts", "No", "Yes", "Yes"], ["Withheld amounts", "No", "Only that each is below the threshold", "Yes"],
  ["Withheld payments to one recipient, added up", "No", "Only if the total reaches the threshold", "Yes"], ["Number of transfers meeting the rule", "No", "Yes", "Yes"],
  ["The answer to a yes or no question", "No", "Yes", "Yes"], ["Reasons for a refusal", "No, only a hash", "Yes", "Yes"], ["Whether the balances reconcile", "Yes", "Yes", "Yes"],
];
export function Limits() {
  return <><Panel tone="cream"><h1>Who sees what, and what this cannot do</h1></Panel>
    <section><h2>Who sees what</h2><div className="scroll" tabIndex={0} role="region" aria-label="Who sees what"><table className="ledger who"><thead><tr><th scope="col">Information</th><th scope="col">Public</th><th scope="col">Examiner</th><th scope="col">Holder</th></tr></thead>
      <tbody>{WHO.map(([a, ...r]) => <tr key={a}><th scope="row">{a}</th>{r.map((x, i) => <td key={i}>{x}</td>)}</tr>)}</tbody></table></div>
      <p className="measure">Amounts you decrypt stay in this tab's memory. They are not saved to the browser or sent anywhere by this app, and they are gone when you close the tab. The log providers and Zama's relayer can see your network address and which matter you look up.</p></section>
    <section><h2>Limits</h2><ul className="measure">{LIMITATIONS.map((l) => <li key={l}>{l}</li>)}
      <li>A holder's grant cannot be taken back.</li><li>It does not carry over directly to shielded pools, where the list of transfers is not public.</li></ul></section>
    <section><h2>Read more</h2><ul className="measure"><li>{doc("confidentiality", "Confidentiality")}: who can decrypt each value, and what can still leak</li><li>{doc("limitations", "Limitations")}: including the test that shows why the log comparison is needed</li>
      <li>{doc("architecture", "Architecture")}: how a matter works and how the verdict is reached</li><li>{doc("mainnet", "Path to mainnet")}: audit, log access, gas and fees</li></ul></section></>;
}
