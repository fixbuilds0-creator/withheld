import { LIMITATIONS } from "@checker";
import { Panel } from "../brand.tsx";

const DOCS = "https://github.com/fixbuilds0-creator/withheld/blob/main/docs/";
const doc = (file: string, text: string) => <a href={`${DOCS}${file}.md`} target="_blank" rel="noreferrer">{text}</a>;

const WHO: [string, string, string, string][] = [
  ["Addresses, times and number of transfers", "Yes", "Yes", "Yes"], ["Threshold and scope", "Yes", "Yes", "Yes"],
  ["Produced amounts", "No", "Yes", "Yes"], ["Withheld amounts", "No", "Only that each is below the threshold", "Yes"],
  ["Number of transfers meeting the rule", "Yes", "Yes", "Yes"], ["Whether the balances reconcile", "Yes", "Yes", "Yes"],
];
export function Limits() {
  return <><Panel tone="cream"><h1>Who sees what, and what this cannot do</h1></Panel>
    <section><h2>Who sees what</h2><div className="scroll" tabIndex={0} role="region" aria-label="Who sees what"><table className="ledger who"><thead><tr><th scope="col">Information</th><th scope="col">Public</th><th scope="col">Examiner</th><th scope="col">Holder</th></tr></thead>
      <tbody>{WHO.map(([a, ...r]) => <tr key={a}><th scope="row">{a}</th>{r.map((x, i) => <td key={i}>{x}</td>)}</tr>)}</tbody></table></div>
      <p className="measure">Amounts you decrypt stay in this tab's memory. They are not saved to the browser or sent anywhere by this app, and they are gone when you close the tab. The log providers and Zama's relayer can see your network address and which matter you look up.</p></section>
    <section><h2>Limits</h2><ul className="measure">{LIMITATIONS.map((l) => <li key={l}>{l}</li>)}
      <li>A holder's grant cannot be taken back.</li><li>It does not carry over directly to shielded pools, where the list of transfers is not public.</li></ul></section>
    <section><h2>Read more</h2><ul className="measure"><li>{doc("CONFIDENTIALITY", "Confidentiality")}: who can decrypt each value, and what can still leak</li><li>{doc("LIMITATIONS", "Limitations")}: including the test that shows why the log comparison is needed</li>
      <li>{doc("ARCHITECTURE", "Architecture")}: how a matter works and how the verdict is reached</li><li>{doc("MAINNET", "Path to mainnet")}: audit, log access, gas and fees</li></ul></section></>;
}
