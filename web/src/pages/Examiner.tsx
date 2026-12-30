import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { ABI, buildReport, combined, examinerView, renderHtml, type Hex } from "@checker";
import { getAddress, isAddress, parseEventLogs, parseUnits } from "viem";
import { FACTORY, SOURCE_NAME, client } from "../check.ts";
import { rowsOf } from "../brand.tsx";
import { Link, absolute, go } from "../router.tsx";
import { Checks, Copy, Elapsed, Notice, Ref, Stamp, Terms, Transfers, save } from "../ui.tsx";
import { FACTORY_ABI, MATTER_ABI, REGISTRY, REGISTRY_ABI } from "../wallet/setup.ts";
import { NotGenuine, WrittenTerms, hashTerms, readFragment, termsFragment, useMatter, useReveal, useSend } from "../wallet/shared.tsx";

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
  const [v, set] = useState({ token: "", holder: "", threshold: "10000", from: "", date: "", deadline: local(new Date(Date.now() + 14 * 86_400_000)), terms: "SYNTHETIC TERMS - TEST DATA ONLY\nEvery transfer at or above the threshold, to or from the holder's wallet, is produced.\nTransfers below it are withheld and shown to the examiner as zero.\n" });
  const [bad, setBad] = useState<string>(); const [finding, setFinding] = useState(false);
  const field = (k: keyof typeof v) => ({ id: k, value: v[k], onChange: (e: { target: { value: string } }) => { set((o) => ({ ...o, [k]: e.target.value })); setBad(undefined); } });
  const token = tokens.data?.find((t) => t.address === v.token) ?? tokens.data?.find((t) => t.symbol === "cUSDCMock") ?? tokens.data?.[0];
  const pick = async (date: string) => { set((o) => ({ ...o, date })); const t = Date.parse(date); if (!t) return; setFinding(true); try { const b = await blockAt(Math.floor(t / 1000)); set((o) => (o.date === date ? { ...o, from: String(b) } : o)); } catch { setBad("The block for that date could not be found. Enter a block number instead."); } finally { setFinding(false); } };
  const submit = async (e: FormEvent) => {
    e.preventDefault(); if (!token) return setBad("The token list has not loaded yet.");
    const holder = v.holder.trim(); if (!isAddress(holder)) return setBad("Enter the holder's full wallet address.");
    if (getAddress(holder) === account) return setBad("The holder must be a different wallet from yours.");
    if (!new RegExp(`^\\d+(\\.\\d{1,${token.decimals}})?$`).test(v.threshold.trim())) return setBad("Enter the threshold as a plain number, such as 10000.");
    const threshold = parseUnits(v.threshold.trim(), token.decimals); if (threshold <= 0n || threshold >= 2n ** 64n) return setBad("The threshold must be above zero and within the token's range.");
    if (!/^\d+$/.test(v.from.trim())) return setBad("Choose a start date or enter a start block."); if (BigInt(v.from.trim()) > (await client.getBlockNumber())) return setBad("The start block has not happened yet.");
    const deadline = Math.floor(Date.parse(v.deadline) / 1000); if (!(deadline > Date.now() / 1000)) return setBad("The deadline must be in the future.");
    if (!v.terms.trim()) return setBad("Write the terms, so both sides can prove what was agreed.");
    const receipt = await tx.send("Proposing the matter", { address: FACTORY, abi: FACTORY_ABI, functionName: "createMatter", args: [token.address, getAddress(holder), threshold, BigInt(v.from.trim()), BigInt(deadline), hashTerms(v.terms)] });
    const made = receipt && parseEventLogs({ abi: FACTORY_ABI, eventName: "MatterCreated", logs: receipt.logs })[0]; if (made) go(`/examiner/${made.args.matter}${termsFragment(v.terms)}`);
  };
  return <section><h2>Propose a matter</h2><form className="form" onSubmit={submit} noValidate>
    <div className="field"><label htmlFor="holder">Holder's wallet</label><input {...field("holder")} placeholder="0x" autoComplete="off" spellCheck={false} /></div>
    <div className="pair"><div className="field"><label htmlFor="token">Token</label><select {...field("token")} value={token?.address ?? ""} disabled={!tokens.data}>{tokens.data ? tokens.data.map((t) => <option key={t.address} value={t.address}>{t.symbol}</option>) : <option value="">{tokens.isError ? "Could not load" : "Loading"}</option>}</select></div>
      <div className="field"><label htmlFor="threshold">Produce transfers of this much or more</label><input {...field("threshold")} inputMode="decimal" /></div></div>
    <div className="pair"><div className="field"><label htmlFor="date">Start of the period</label><input type="datetime-local" id="date" value={v.date} max={local(new Date())} onChange={(e) => pick(e.target.value)} /></div>
      <div className="field"><label htmlFor="from">{finding ? "Start block, finding it now" : "Start block"}</label><input {...field("from")} inputMode="numeric" /></div></div>
    <div className="field"><label htmlFor="deadline">Deadline for the holder to seal</label><input type="datetime-local" {...field("deadline")} /></div>
    <div className="field"><label htmlFor="terms-text">Written terms</label><p className="fine">Only a hash goes on chain. The text travels in the link you send the holder. Do not enter real client details on this testnet.</p><textarea {...field("terms")} id="terms-text" rows={5} /></div>
    {bad && <Notice kind="warn">{bad}</Notice>}<p className="actions"><button disabled={tx.busy || finding}>Propose matter</button></p>{tx.status}</form></section>;
}

export function ExaminerMatter({ matter, account }: { matter: Hex; account: Hex }) {
  const q = useMatter(matter); const tx = useSend(); const opened = useReveal(); const [text, setText] = useState(readFragment);
  const head = <p>Matter <Ref kind="address" value={matter} full /></p>;
  if (q.isPending) return <>{head}<Elapsed>Reading the matter</Elapsed></>;
  if (q.isError) return <>{head}<Notice kind="warn">The matter could not be read. <button className="quiet" onClick={() => q.refetch()}>Try again</button></Notice></>;
  const { ev, findings: f, ranAt } = q.data; const { terms } = ev;
  if (!ev.recognised || !terms) return <>{head}<NotGenuine /></>;
  if (terms.examiner !== account) return <>{head}<Notice kind="warn" title="Another wallet is the examiner">The examiner is <Ref kind="address" value={terms.examiner} />. Switch to that account in your wallet, or <Link to={`/verify/${matter}`}>view the public check</Link>.</Notice></>;
  // The examiner opens the contract's output, then each value is matched back to its transfer.
  const amounts = Object.fromEntries(ev.registrations.filter((r) => r.producedHandle.toLowerCase() in opened.values).map((r) => [r.handle, opened.values[r.producedHandle.toLowerCase()]!]));
  const closed = ev.registrations.filter((r) => !(r.producedHandle.toLowerCase() in opened.values)); const view = ev.registrations.length && !closed.length ? examinerView(f, amounts) : undefined;
  const report = buildReport(f, ev, SOURCE_NAME, view, ranAt); const live = ev.status === "Proposed" || ev.status === "Open"; const late = Date.now() / 1000 > terms.deadline;
  const link = absolute(`/holder/${matter}`) + (text && hashTerms(text) === terms.termsHash ? termsFragment(text) : ""); const act = (label: string, functionName: string) => tx.send(label, { address: matter, abi: MATTER_ABI, functionName });
  return <>{head}
    {ev.status === "Proposed" && <section><h2>Send this link to the holder</h2><p className="measure">The matter starts when the holder accepts. {link.includes("#") ? "The link includes the written terms." : "Paste the written terms below to include them in the link."}</p><p className="linkbox"><code>{link.length > 120 ? `${link.slice(0, 117)}\u2026` : link}</code> <Copy text={link}>Copy link</Copy></p><WrittenTerms hash={terms.termsHash} onMatch={setText} /></section>}
    {!live && ev.status !== "Cancelled" && <Stamp verdict={combined(f, view)} rows={rowsOf(f, view)} />}{ev.status === "Cancelled" && <Notice title="Cancelled">You cancelled this matter before it was accepted.</Notice>}
    {ev.status === "Open" && <Notice title="In progress">The holder has recorded {ev.registrations.length + ev.refusals.length} of {f.transfers.length} transfers. This page updates by itself.</Notice>}
    {f.transfers.length > 0 && <section><h2>Transfers in scope</h2>
      {closed.length > 0 && <p className="actions"><button disabled={opened.busy} onClick={() => opened.reveal(closed.map((r) => ({ handle: r.producedHandle, contract: matter })), [matter])}>Open the produced amounts</button></p>}{opened.status}
      <Transfers f={f} examiner={view} caption={view ? "Glass means the amount was below the threshold. You cannot see it." : "Amounts are encrypted until you open them"} /></section>}
    {!live && f.transfers.length > 0 && <section><h2>Checks</h2><Checks checks={[...f.checks, ...(view ? [view.check] : [])]} /></section>}
    <section><h2>Terms</h2><Terms f={f} /></section>
    <section><h2>Report</h2><p className="measure">{view ? "Your copy includes the produced amounts. Do not share it publicly." : "Open the produced amounts first if you want them in your copy."} The public version is on the <Link to={`/verify/${matter}`}>Verify page</Link>.</p>
      <p className="hash"><span>Findings hash</span> <code>{report.findingsHash}</code></p>
      <p className="actions"><button className="second" onClick={() => save(`withheld-examiner-${matter}.html`, "text/html", renderHtml(report))}>Download printable report</button> <button className="second" onClick={() => save(`withheld-examiner-${matter}.json`, "application/json", JSON.stringify(report, null, 2) + "\n")}>Download JSON</button></p></section>
    {live && <section><h2>End this matter</h2>{ev.status === "Proposed" && <p className="actions"><button className="second" disabled={tx.busy} onClick={() => act("Cancelling", "cancel")}>Cancel the proposal</button></p>}
      {late ? <p className="actions"><button className="second" disabled={tx.busy} onClick={() => act("Recording the default", "markDefaulted")}>Record a default</button></p> : <p>If the holder has not sealed by {new Date(terms.deadline * 1000).toLocaleString()}, you can record a default here.</p>}{tx.status}</section>}</>;
}
