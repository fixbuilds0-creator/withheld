import { Panel } from "../brand.tsx";
import { Link } from "../router.tsx";
import { MISSING } from "../samples.ts";

/** Each statement about another project comes from the page it links to. Recheck them all before changing CHECKED. */
const CHECKED = "1 January 2027";
const WAYS = ["Hand-picked records", "Viewing permission or key", "Withheld"];
const ROWS: [string, string, string, string][] = [
  ["The reader sees only what was agreed", "If the holder picks honestly", "No, every amount", "Yes"],
  ["The reader can tell if a payment is missing", "No", "Yes, because all are open", "Yes, and it is named"],
  ["Answers yes or no without showing amounts", "No", "No", "Yes"],
  ["Catches one payment split into several", "No", "The reader has to spot it", "Yes, for each recipient"],
  ["Others can check it without seeing amounts", "No", "No", "Yes, with no wallet"],
  ["Access can be withdrawn later", "No", "Depends on the project", "No"],
  ["Effort", "Low", "Low", "Higher. Both sides take part"]];
const OTHERS: { name: string; does: string; differs: string; sources: [string, string][] }[] = [
  { name: "Zama viewing permissions", does: "A holder lets one address read their balances and transfer amounts for a token. It can expire or be revoked.", differs: "The reader sees every amount for that token. Withheld uses the same encrypted tokens, but opens only what the agreed rule allows.", sources: [["Zama", "https://www.zama.org/post/selective-disclosure-with-the-zama-protocol"]] },
  { name: "Zcash and RAILGUN viewing keys", does: "A viewing key shows a reader the private transactions of an address or wallet. Zcash also describes disclosing a single payment.", differs: "A viewing key opens the lot. A single payment says nothing about the ones beside it. Withheld covers every transfer in scope without opening them all.", sources: [["Zcash viewing keys", "https://zodl.com/explaining-viewing-keys"], ["RAILGUN review", "https://ethbeat.org/privacy/projects/railgun"]] },
  { name: "Solana auditor keys", does: "A token's issuer can set an auditor key. Whoever holds it can decrypt the amount of every confidential transfer of that token.", differs: "The issuer decides, and it covers every holder. With Withheld, one holder agrees to one question from one examiner.", sources: [["Solana", "https://solana.com/developers/docs/tokens/extensions/confidential-transfer/issuer-guide"]] },
  { name: "Privacy Pools", does: "It shows that a withdrawal came from an approved set of deposits, without showing which one.", differs: "It answers where money came from. Withheld answers whether a payment record is complete. They solve different problems.", sources: [["Privacy Pools review", "https://ethbeat.org/privacy/projects/privacy-pools"]] }];

export const Why = () => <>
  <Panel tone="pink"><h1>Why use Withheld?</h1><p className="measure">Most ways of sharing private payment records open everything, or ask the reader to trust a selection. Withheld opens what was agreed and proves that nothing in scope was skipped.</p>
    <p className="actions"><Link className="button" to={`/verify/${MISSING.report.findings.matter}`}>See it catch a missing payment</Link></p></Panel>
  <section><h2>Three ways to hand over records</h2><div className="scroll" tabIndex={0} role="region" aria-label="Three ways to hand over records"><table className="ledger versus"><thead><tr><td />{WAYS.map((w) => <th key={w} scope="col">{w}</th>)}</tr></thead>
    <tbody>{ROWS.map(([what, ...r]) => <tr key={what}><th scope="row">{what}</th>{r.map((x, i) => <td key={i} data-way={WAYS[i]}>{x}</td>)}</tr>)}</tbody></table></div></section>
  <section><h2>Next to other projects</h2><ul className="others">{OTHERS.map((o) => <li key={o.name}><h3>{o.name}</h3><div><p>{o.does}</p><p><strong>The difference:</strong> {o.differs}</p><p className="fine">Source: {o.sources.map(([label, href], i) => <span key={href}>{i > 0 && ", "}<a href={href} target="_blank" rel="noreferrer">{label}</a></span>)}</p></div></li>)}</ul>
    <p className="fine after">Checked on {CHECKED}. These projects change, so read their own pages before you decide.</p></section>
  <section><h2>When to use something else</h2><ul className="measure"><li>The reader may see every amount. A viewing permission is simpler.</li><li>You need to withdraw access later. A grant to a Withheld matter is permanent.</li>
    <li>The list of transfers is itself hidden, as in a shielded pool. Withheld needs a public list to compare with.</li><li>You need an audited product for real funds today. Withheld is unaudited and on testnet only.</li></ul></section>
  <section><h2>You do not have to take our word for it</h2><p className="measure">Every claim about a matter can be checked in your browser without a wallet. The code is public, and each result on testnet has a hash you can reproduce.</p>
    <p className="actions"><Link className="button" to="/verify">Check a matter</Link></p><p><Link to="/features">See every feature</Link></p></section></>;
