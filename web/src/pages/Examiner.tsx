import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { ABI, askText, buildReport, combined, examinerView, renderHtml, type Ask, type Hex } from "@checker";
import { getAddress, isAddress, parseEventLogs, parseUnits, zeroAddress } from "viem";
import { FACTORY, SOURCE_NAME, client } from "../check.ts";
import { rowsOf } from "../brand.tsx";
import { Link, absolute, go } from "../router.tsx";
import { Amount, Checks, Copy, Elapsed, Notice, Ref, Stamp, Terms, Transfers, save } from "../ui.tsx";
import { FACTORY_ABI, MATTER_ABI, REGISTRY, REGISTRY_ABI } from "../wallet/setup.ts";
import { BATCH } from "../wallet/plan.ts";
import { Earlier, NotGenuine, WrittenTerms, hashTerms, mattersOf, readReasons, readFragment, termsFragment, useMatter, useReveal, useSend } from "../wallet/shared.tsx";

const ASKS: { ask: Ask; label: string; figure: string; terms: string }[] = [
  { ask: "amounts", label: "Show me the large payments", figure: "Produce transfers of this much or more", terms: "Every transfer at or above the threshold, to or from the holder's wallet, is produced.\nTransfers below it are withheld and shown to the examiner as zero.\nWithheld payments to one recipient are added up, and the total is produced if it reaches the threshold." },
  { ask: "paid out", label: "Did everything paid out reach a figure? Yes or no", figure: "Did it add up to this much or more?", terms: "The examiner learns only whether everything paid out of the holder's wallet adds up to the threshold or more." },
  { ask: "paid to", label: "Did payments to one address reach a figure? Yes or no", figure: "Did they add up to this much or more?", terms: "The examiner learns only whether payments from the holder's wallet to the address named in the matter add up to the threshold or more." },
  { ask: "balance", label: "Does the wallet hold a figure? Yes or no", figure: "Does it hold this much or more?", terms: "The examiner learns only whether the holder's wallet holds the threshold or more at the moment the holder seals." }];
const draft = (i: number) => `SYNTHETIC TERMS - TEST DATA ONLY\n${ASKS[i]!.terms}\n`;
const yes = (v: string | undefined) => (v === undefined ? undefined : v === "true" || v === "1");
const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
/** The first block at or after a time. */
async function blockAt(time: number) {
  const head = await client.getBlock(); if (Number(head.timestamp) <= time) return Number(head.number);
  let lo = 1, hi = Number(head.number);
  while (lo < hi) { const mid = Math.floor((lo + hi) / 2); if (Number((await client.getBlock({ blockNumber: BigInt(mid) })).timestamp) < time) lo = mid + 1; else hi = mid; }
  return lo;
}
export function Propose({ account }: { account: Hex }) {
  const tx = useSend();
  const tokens = useQuery({ queryKey: ["tokens"], staleTime: Infinity, queryFn: async () => {
    const pairs = await client.readContract({ address: REGISTRY!, abi: REGISTRY_ABI, functionName: "getTokenConfidentialTokenPairs" });
    return Promise.all(pairs.filter((p) => p.isValid).map(async ({ confidentialTokenAddress: address }) => { const [symbol, decimals] = await Promise.all([client.readContract({ address, abi: ABI, functionName: "symbol" }), client.readContract({ address, abi: ABI, functionName: "decimals" })]); return { address, symbol, decimals }; }));
  } });
  const before = useQuery({ queryKey: ["mine", "count", account], queryFn: async () => (await mattersOf("examiner", account)).length });
  const [ask, setAsk] = useState(0); const choice = ASKS[ask]!; const [v, set] = useState({ token: "", holder: "", subject: "", threshold: "10000", from: "", date: "", deadline: local(new Date(Date.now() + 14 * 86_400_000)), terms: draft(0) });
  const change = (i: number) => { set((o) => (o.terms === draft(ask) ? { ...o, terms: draft(i) } : o)); setAsk(i); setBad(undefined); };
  const [bad, setBad] = useState<string>(); const [finding, setFinding] = useState(false);
  const field = (k: keyof typeof v) => ({ id: k, value: v[k], onChange: (e: { target: { value: string } }) => { set((o) => ({ ...o, [k]: e.target.value })); setBad(undefined); } });
  const token = tokens.data?.find((t) => t.address === v.token) ?? tokens.data?.find((t) => t.symbol === "cUSDCMock") ?? tokens.data?.[0];
  const pick = async (date: string) => { set((o) => ({ ...o, date })); const t = Date.parse(date); if (!t) return; setFinding(true); try { const b = await blockAt(Math.floor(t / 1000)); set((o) => (o.date === date ? { ...o, from: String(b) } : o)); } catch { setBad("The block for that date could not be found. Enter a block number instead."); } finally { setFinding(false); } };
  const submit = async (e: FormEvent) => {
    e.preventDefault(); if (!token) return setBad("The token list has not loaded yet.");
    const holder = v.holder.trim(); if (!isAddress(holder)) return setBad("Enter the holder's full wallet address.");
    if (getAddress(holder) === account) return setBad("The holder must be a different wallet from yours.");
    const subject = v.subject.trim(); if (choice.ask === "paid to" && (!isAddress(subject) || getAddress(subject) === getAddress(holder))) return setBad("Enter the full address the payments went to. It cannot be the holder.");
    if (!new RegExp(`^\\d+(\\.\\d{1,${token.decimals}})?$`).test(v.threshold.trim())) return setBad("Enter the figure as a plain number, such as 10000.");
    const threshold = parseUnits(v.threshold.trim(), token.decimals); if (threshold <= 0n || threshold >= 2n ** 64n) return setBad("The figure must be above zero and within the token's range.");
    const from = choice.ask === "balance" ? String(await client.getBlockNumber()) : v.from.trim();
    if (!/^\d+$/.test(from)) return setBad("Choose a start date or enter a start block."); if (BigInt(from) > (await client.getBlockNumber())) return setBad("The start block has not happened yet.");
    const deadline = Math.floor(Date.parse(v.deadline) / 1000); if (!(deadline > Date.now() / 1000)) return setBad("The deadline must be in the future.");
    if (!v.terms.trim()) return setBad("Write the terms, so both sides can prove what was agreed.");
    const receipt = await tx.send("Proposing the matter", { address: FACTORY, abi: FACTORY_ABI, functionName: "createMatter", args: [{ token: token.address, holder: getAddress(holder), ask, subject: choice.ask === "paid to" ? getAddress(subject) : zeroAddress, threshold, fromBlock: BigInt(from), deadline: BigInt(deadline), termsHash: hashTerms(v.terms) }] });
    const made = receipt && parseEventLogs({ abi: FACTORY_ABI, eventName: "MatterCreated", logs: receipt.logs })[0]; if (made) go(`/examiner/${made.args.matter}${termsFragment(v.terms)}`);
  };
  return <section><h2>Propose a matter</h2>{!!before.data && <Notice title="Consider a new wallet for this one">Anyone can see which wallets you have examined from this address. This wallet already has {before.data === 1 ? "one matter" : `${before.data} matters`}, so the next one can be linked to {before.data === 1 ? "it" : "them"}. Funding the new wallet from this one would link them too.</Notice>}<form className="form" onSubmit={submit} noValidate>
    <div className="field"><label htmlFor="ask">What do you need to know?</label><p className="fine">{ask ? "You will see the answer and no amount. " : ""}One matter asks one thing. Ask for the least that settles the point.</p><select id="ask" value={ask} onChange={(e) => change(Number(e.target.value))}>{ASKS.map((a, i) => <option key={a.ask} value={i}>{a.label}</option>)}</select></div>
    <div className="field"><label htmlFor="holder">Holder's wallet</label><input {...field("holder")} placeholder="0x" autoComplete="off" spellCheck={false} /></div>
    <div className="pair"><div className="field"><label htmlFor="token">Token</label><select {...field("token")} value={token?.address ?? ""} disabled={!tokens.data}>{tokens.data ? tokens.data.map((t) => <option key={t.address} value={t.address}>{t.symbol}</option>) : <option value="">{tokens.isError ? "Could not load" : "Loading"}</option>}</select></div>
      <div className="field"><label htmlFor="threshold">{choice.figure}</label><input {...field("threshold")} inputMode="decimal" /></div></div>
    {choice.ask === "paid to" && <div className="field"><label htmlFor="subject">Address the payments went to</label><p className="fine">This address is public, like the rest of the terms.</p><input {...field("subject")} placeholder="0x" autoComplete="off" spellCheck={false} /></div>}
    {choice.ask !== "balance" && <div className="pair"><div className="field"><label htmlFor="date">Start of the period</label><input type="datetime-local" id="date" value={v.date} max={local(new Date())} onChange={(e) => pick(e.target.value)} /></div>
      <div className="field"><label htmlFor="from">{finding ? "Start block, finding it now" : "Start block"}</label><input {...field("from")} inputMode="numeric" /></div></div>}
    <div className="field"><label htmlFor="deadline">Deadline for the holder to seal</label><input type="datetime-local" {...field("deadline")} /></div>
    <div className="field"><label htmlFor="terms-text">Written terms</label><p className="fine">Only a hash goes on chain. The text travels in the link you send the holder. Do not enter real client details on this testnet.</p><textarea {...field("terms")} id="terms-text" rows={5} /></div>
    {bad && <Notice kind="warn">{bad}</Notice>}<p className="actions"><button disabled={tx.busy || finding}>Propose matter</button></p>{tx.status}</form></section>;
}

export function ExaminerMatter({ matter, account }: { matter: Hex; account: Hex }) {
  const q = useMatter(matter); const tx = useSend(); const opened = useReveal(); const [text, setText] = useState(readFragment); const [reasons] = useState(readReasons);
  // Results the contract made for the examiner: the answer, or a total for each recipient. An empty handle means not worked out yet.
  const d = q.data; const asks = d?.ev.version === 2 ? (d.ev.terms?.ask ?? "amounts") : undefined; const ended = d?.ev.status === "Sealed" || d?.ev.status === "Defaulted";
  const recipients = [...new Set(d?.findings.transfers.filter((t) => t.direction === "out" && t.status === "Registered").map((t) => t.to) ?? [])];
  const results = useQuery({ queryKey: ["matter", matter, "results", d?.ev.status, recipients.length], enabled: !!asks && ended, queryFn: async () => {
    const read = (functionName: "answer" | "splitTotal", args: readonly Hex[] = []) => client.readContract({ address: matter, abi: ABI, functionName, args } as any) as Promise<Hex>;
    return asks === "amounts" ? { totals: Object.fromEntries(await Promise.all(recipients.map(async (r) => [r, await read("splitTotal", [r])] as const))) } : { totals: {}, answer: d!.ev.status === "Sealed" ? await read("answer") : undefined };
  } });
  const head = <p>Matter <Ref kind="address" value={matter} full /></p>;
  if (q.isPending) return <>{head}<Elapsed>Reading the matter</Elapsed></>;
  if (q.isError) return <>{head}<Notice kind="warn">The matter could not be read. <button className="quiet" onClick={() => q.refetch()}>Try again</button></Notice></>;
  const { ev, findings: f, ranAt } = q.data; const { terms } = ev;
  if (!ev.recognised || !terms) return <>{head}<NotGenuine /></>;
  if (terms.examiner !== account) return <>{head}<Notice kind="warn" title="Another wallet is the examiner">The examiner is <Ref kind="address" value={terms.examiner} />. Switch to that account in your wallet, or <Link to={`/verify/${matter}`}>view the public check</Link>.</Notice></>;
  if (ev.version === 1) return <>{head}<Earlier matter={matter} /></>;
  // The examiner opens the contract's output, then each value is matched back to its transfer.
  const amounts = Object.fromEntries(ev.registrations.filter((r) => r.producedHandle.toLowerCase() in opened.values).map((r) => [r.handle, opened.values[r.producedHandle.toLowerCase()]!]));
  const closed = ev.registrations.filter((r) => !(r.producedHandle.toLowerCase() in opened.values)); const ask = terms.ask ?? "amounts";
  const handles: Record<string, Hex> = results.data?.totals ?? {}; const made = (r: string) => !!handles[r] && !/^0x0*$/.test(handles[r]!); const valueOf = (h?: Hex) => (h ? opened.values[h.toLowerCase()] : undefined);
  const totals = Object.fromEntries(Object.entries(handles).flatMap(([r, h]) => (valueOf(h) === undefined ? [] : [[r, valueOf(h)!]])));
  const answerHandle = results.data?.answer; const answer = yes(valueOf(answerHandle));
  const ready = ask === "amounts" ? ev.registrations.length > 0 && !closed.length : answer !== undefined; const view = ready ? examinerView(f, { amounts, totals, reasons, ...(answer === undefined ? {} : { answer }) }) : undefined;
  const splits = ended ? (view?.splits ?? []) : []; const toAdd = splits.filter((s) => !made(s.recipient)).map((s) => s.recipient); const toOpen = splits.filter((s) => made(s.recipient) && s.total === undefined).map((s) => s.recipient);
  const report = buildReport(f, ev, SOURCE_NAME, view, ranAt); const live = ev.status === "Proposed" || ev.status === "Open"; const late = Date.now() / 1000 > terms.deadline;
  const link = absolute(`/holder/${matter}`) + (text && hashTerms(text) === terms.termsHash ? termsFragment(text) : ""); const act = (label: string, functionName: string) => tx.send(label, { address: matter, abi: MATTER_ABI, functionName });
  return <>{head}
    {ev.status === "Proposed" && <section><h2>Send this link to the holder</h2><p className="measure">The matter starts when the holder accepts. {link.includes("#") ? "The link includes the written terms." : "Paste the written terms below to include them in the link."}</p><p className="linkbox"><code>{link.length > 120 ? `${link.slice(0, 117)}\u2026` : link}</code> <Copy text={link}>Copy link</Copy></p><WrittenTerms hash={terms.termsHash} onMatch={setText} /></section>}
    {!live && ev.status !== "Cancelled" && <Stamp verdict={combined(f, view)} f={f} rows={rowsOf(f, view)} />}{ev.status === "Cancelled" && <Notice title="Cancelled">You cancelled this matter before it was accepted.</Notice>}
    {ev.status === "Open" && <Notice title="In progress">{ask === "balance" ? "The holder has accepted and still has to seal." : `The holder has recorded ${ev.registrations.length + ev.refusals.length} of ${f.transfers.length} transfers.`} This page updates by itself.</Notice>}
    {ask !== "amounts" && ev.status === "Sealed" && <section><h2>The answer</h2><p className="measure">{askText(f)} {answer !== undefined && <strong>{answer ? "Yes." : "No."}</strong>}</p>
      {answer !== undefined && f.verdict !== "COMPLETE" && <Notice kind="warn">Do not rely on this answer. Not every check passed.</Notice>}
      {answer === undefined && <p className="actions"><button disabled={opened.busy || !answerHandle} onClick={() => opened.reveal([{ handle: answerHandle!, contract: matter }], [matter])}>Open the answer</button></p>}{opened.status}</section>}
    {f.transfers.length > 0 && <section><h2>Transfers in scope</h2>
      {ask === "amounts" && closed.length > 0 && <p className="actions"><button disabled={opened.busy} onClick={() => opened.reveal(closed.map((r) => ({ handle: r.producedHandle, contract: matter })), [matter])}>Open the produced amounts</button></p>}{ask === "amounts" && opened.status}
      <Transfers f={f} examiner={view ?? examinerView(f, { reasons })} caption={ask !== "amounts" ? "You cannot see any of these amounts" : view ? "Glass means the amount was below the threshold. You cannot see it." : "Amounts are encrypted until you open them"} />
      {f.transfers.some((t) => t.reasonHash) && !Object.keys(reasons).length && <p className="fine">The holder refused a transfer and gave a reason. Ask them for their link to read it.</p>}</section>}
    {splits.length > 0 && <section><h2>Smaller payments to the same recipient</h2><p className="measure">Each of these was below the threshold by itself. You can have them added up while they stay encrypted. You see a total only if it reaches the threshold.</p>
      <div className="scroll" tabIndex={0} role="region" aria-label="Smaller payments to the same recipient"><table className="ledger"><thead><tr><th scope="col">Recipient</th><th scope="col" className="num">Payments</th><th scope="col">Total</th></tr></thead><tbody>{splits.map((s) => <tr key={s.recipient}><td><Ref kind="address" value={s.recipient} /></td><td className="num amt">{s.payments}</td><td>{s.total === undefined ? (made(s.recipient) ? "Ready to open" : "Not added up yet") : s.total === "0" ? "Below the threshold" : <strong><Amount v={s.total} d={ev.token!.decimals} /> {ev.token!.symbol}</strong>}</td></tr>)}</tbody></table></div>
      {(toAdd.length > 0 || toOpen.length > 0) && <p className="actions">{toAdd.length > 0 && <button disabled={tx.busy || !results.data} onClick={() => tx.send("Adding up the payments", { address: matter, abi: MATTER_ABI, functionName: "totalSplits", args: [toAdd.slice(0, BATCH)] })}>Add them up</button>}
        {toOpen.length > 0 && <button disabled={opened.busy} onClick={() => opened.reveal(toOpen.map((r) => ({ handle: handles[r]!, contract: matter })), [matter])}>Open the {toOpen.length === 1 ? "total" : "totals"}</button>}</p>}{tx.status}</section>}
    {ended && results.isError && <Notice kind="warn">The results could not be read. <button className="quiet" onClick={() => results.refetch()}>Try again</button></Notice>}
    {!live && f.transfers.length > 0 && <section><h2>Checks</h2><Checks checks={[...f.checks, ...(view ? [view.check] : [])]} /></section>}
    <section><h2>Terms</h2><Terms f={f} /></section>
    <section><h2>Report</h2><p className="measure">{view ? `Your copy includes ${ask === "amounts" ? "the produced amounts" : "the answer"}. Do not share it publicly.` : `Open ${ask === "amounts" ? "the produced amounts" : "the answer"} first if you want ${ask === "amounts" ? "them" : "it"} in your copy.`} The public version is on the <Link to={`/verify/${matter}`}>Verify page</Link>.</p>
      <p className="hash"><span>Findings hash</span> <code>{report.findingsHash}</code></p>
      <p className="actions"><button className="second" onClick={() => save(`withheld-examiner-${matter}.html`, "text/html", renderHtml(report))}>Download printable report</button> <button className="second" onClick={() => save(`withheld-examiner-${matter}.json`, "application/json", JSON.stringify(report, null, 2) + "\n")}>Download JSON</button></p></section>
    {live && <section><h2>End this matter</h2>{ev.status === "Proposed" && <p className="actions"><button className="second" disabled={tx.busy} onClick={() => act("Cancelling", "cancel")}>Cancel the proposal</button></p>}
      {late ? <p className="actions"><button className="second" disabled={tx.busy} onClick={() => act("Recording the default", "markDefaulted")}>Record a default</button></p> : <p>If the holder has not sealed by {new Date(terms.deadline * 1000).toLocaleString()}, you can record a default here.</p>}{tx.status}</section>}</>;
}
