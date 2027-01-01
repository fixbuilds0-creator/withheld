import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ABI, reasonHash, type Hex } from "@checker";
import { encodeFunctionData } from "viem";
import { client } from "../check.ts";
import { Link, absolute } from "../router.tsx";
import { Amount, Copy, Elapsed, Notice, Ref, Terms, Transfers } from "../ui.tsx";
import { ACL, ACL_ABI, MATTER_ABI } from "../wallet/setup.ts";
import { Earlier, NotGenuine, WrittenTerms, mattersOf, newSalt, readReasons, reasonsFragment, useMatter, useReveal, useSend } from "../wallet/shared.tsx";
import { BATCH, holderPlan, type Choice, type Plan } from "../wallet/plan.ts";
import { Estimate } from "./Estimate.tsx";

const CHOICES: [Choice, string][] = [["register", "Register"], ["refuse", "Refuse"], ["leave", "Leave out"]];
export function HolderMatter({ matter, account }: { matter: Hex; account: Hex }) {
  const q = useMatter(matter); const tx = useSend(); const own = useReveal();
  const [choices, setChoices] = useState<Record<string, Choice>>({}); const [reason, setReason] = useState(""); const [agreed, setAgreed] = useState(false); const [note, setNote] = useState(""); const [reasons, setReasons] = useState(readReasons);
  const terms = q.data?.ev.terms;
  const earlier = useQuery({ queryKey: ["mine", "earlier", matter], enabled: !!terms && q.data?.findings.status === "Proposed", queryFn: async () => {
    const all = await mattersOf("holder", terms!.holder);
    const rows = await Promise.all(all.filter(({ m }) => m !== matter).map(async ({ m }) => ({ m, status: Number(await client.readContract({ address: m, abi: ABI, functionName: "status" })), token: await client.readContract({ address: m, abi: ABI, functionName: "token" }) })));
    return rows.filter((r) => [1, 2, 3].includes(r.status) && r.token === terms!.token).map((r) => r.m);
  } });
  const head = <p>Matter <Ref kind="address" value={matter} full /></p>;
  if (q.isPending) return <>{head}<Elapsed>Reading the matter and your transfers</Elapsed></>;
  if (q.isError) return <>{head}<Notice kind="warn">The matter could not be read. <button className="quiet" onClick={() => q.refetch()}>Try again</button></Notice></>;
  const { ev, findings: f, granted, closing } = q.data;
  if (!ev.recognised || !terms) return <>{head}<NotGenuine /></>;
  const { symbol, decimals } = ev.token!; const ask = terms.ask ?? "amounts"; const line = <><Amount v={terms.threshold} d={decimals} /> {symbol}</>;
  if (terms.holder !== account) return <>{head}<Notice kind="warn" title="This matter is about another wallet">Its holder is <Ref kind="address" value={terms.holder} />. Switch to that account in your wallet, or <Link to={`/verify/${matter}`}>view the public check</Link>.</Notice></>;
  if (ev.version === 1) return <>{head}<Earlier matter={matter} /></>;
  const plan = holderPlan(ev, granted, closing, choices); const coverage = f.checks.find((c) => c.id === "coverage");
  const allow = (hs: Hex[]) => ({ address: ACL as Hex, abi: ACL_ABI, functionName: "multicall", args: [hs.map((h) => encodeFunctionData({ abi: ACL_ABI, functionName: "allow", args: [h, matter] }))] });
  const call = (functionName: string, args: unknown[] = []) => ({ address: matter, abi: MATTER_ABI, functionName, args });
  const refuse = async (h: Hex) => {
    // Kept in this page's address before anything is sent, so a refresh cannot lose the only copy.
    const r = { text: reason.trim(), salt: newSalt() }; const next = { ...readReasons(), [h.toLowerCase()]: r }; history.replaceState(null, "", reasonsFragment(next)); setReasons(next);
    if (await tx.send("Recording the refusal", call("refuse", [h, reasonHash(r)]))) setReason("");
  };
  const refusedWith = Object.fromEntries(f.transfers.flatMap((t) => { const r = reasons[t.handle.toLowerCase()]; return r && t.reasonHash === reasonHash(r) ? [[t.handle, r]] : []; })); const reasonLink = Object.keys(refusedWith).length ? absolute(`/examiner/${matter}${reasonsFragment(refusedWith)}`) : "";
  const seal = async () => {
    setNote(""); const fresh = await q.refetch(); // the balance handle changes with every transfer, so look again first
    if (!fresh.isSuccess) { setNote("The latest transfers could not be read, so nothing was sent. Try again in a moment."); return; }
    if (holderPlan(fresh.data.ev, fresh.data.granted, fresh.data.closing, choices).step !== "seal") { setNote("A new transfer arrived, so sealing now would fail. It has been added to the list. Follow the next step, then seal."); return; }
    await tx.send("Sealing", call("seal"));
  };

  if (ev.status === "Proposed") return <>{head}
    <section><h2>What you are being asked to agree to</h2><Terms f={f} /><WrittenTerms hash={terms.termsHash} /></section>
    <section><h2>What the examiner will learn</h2><ul className="measure">
      {ask === "amounts" ? <><li>The exact amount of every transfer you register that is {line} or more.</li>
        <li>For every other registered transfer, only that it was below that figure.</li>
        <li>The total of the smaller payments to one recipient, if they add up to {line} or more. One payment alone is never shown this way.</li></>
        : <li>One word, yes or no. {ask === "balance" ? <>It says whether this wallet holds {line} or more when you seal.</> : ask === "paid to" ? <>It says whether payments to <Ref kind="address" value={terms.subject!} /> add up to {line} or more.</> : <>It says whether everything paid out adds up to {line} or more.</>} The examiner sees no amount.</li>}
      {ask !== "balance" && <li>Which transfers you refuse or leave out. Anyone can see this, and whether your balances reconcile.</li>}
      <li>Anyone can already see that this wallet is being asked, and which wallet is asking.</li></ul>
      <Notice kind="warn" title="Access cannot be taken back">Granting the matter access to an amount is permanent, even if the matter is never sealed. The contract is not able to show the examiner an original amount.</Notice>
      {!!earlier.data?.length && <Notice kind="warn" title="You have earlier matters on this token">Answers from several matters can be compared to narrow down an amount you withheld. Work it out below before you accept. Earlier: {earlier.data.map((m, i) => <span key={m}>{i ? ", " : ""}<Ref kind="address" value={m} /></span>)}.</Notice>}
      {plan.step === "unknown-opening" ? <Notice kind="warn">Your balance just before the start block could not be read, so the matter cannot be accepted safely yet. <button className="quiet" onClick={() => q.refetch()}>Try again</button></Notice> : <>
        <label className="tick"><input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} /> I understand what will be revealed, and that access is permanent</label>
        {plan.step === "grant-opening" && <p className="measure">Your wallet already held {symbol} before the start block. There are two steps: grant access to that opening balance, then accept. The examiner does not see the balance.</p>}
        <p className="actions">{plan.step === "grant-opening" ? <button disabled={!agreed || tx.busy} onClick={() => tx.send("Granting access to the opening balance", allow(plan.handles))}>Grant access to the opening balance</button>
          : plan.step === "accept" && <button disabled={!agreed || tx.busy} onClick={() => tx.send("Accepting", call("accept", [plan.opening]))}>Accept this matter</button>}</p></>}
      {tx.status}</section>
    {earlier.data && <Estimate ev={ev} earlier={earlier.data} />}</>;

  const open = ev.status === "Open"; const hidden = f.transfers.filter((t) => !(t.handle.toLowerCase() in own.values));
  return <>{head}
    {!open && <Notice title={ev.status === "Sealed" ? "Sealed" : ev.status}>{ev.status === "Sealed" ? "Your part is finished." : ev.status === "Defaulted" ? "The examiner recorded that the deadline passed without a seal." : "The examiner cancelled this matter."} <Link to={`/verify/${matter}`}>Open the public check</Link></Notice>}
    {coverage?.result === "unverified" && <Notice kind="warn" title="The transfer list may be incomplete">{coverage.detail} <button className="quiet" onClick={() => q.refetch()}>Try again</button></Notice>}
    {open && <section><h2>Next step</h2>{Date.now() / 1000 > terms.deadline && <Notice kind="warn">The deadline has passed. You can still seal until the examiner records a default.</Notice>}
      <NextStep plan={plan} busy={tx.busy} symbol={symbol} reason={reason} setReason={setReason} total={f.transfers.length} recorded={ev.registrations.length + ev.refusals.length}
        balanceOnly={ask === "balance"} grant={(hs) => { setNote(""); void tx.send("Granting access", allow(hs)); }} register={(items) => tx.send("Registering", call("register", [items]))} refuse={refuse} seal={seal} />
      {note && <Notice kind="warn">{note}</Notice>}{tx.status}</section>}
    {reasonLink && <section><h2>Send your reasons to the examiner</h2><p className="measure">Only a hash of each reason is on chain. This link carries the reasons themselves. Copy it now, because nothing else keeps them.</p><p className="linkbox"><code>{`${reasonLink.slice(0, 117)}\u2026`}</code> <Copy text={reasonLink}>Copy link</Copy></p></section>}
    {ask !== "balance" && <section><h2>Your transfers in scope</h2>
      {hidden.length > 0 && <p className="actions"><button className="second" disabled={own.busy} onClick={() => own.reveal(hidden.map((t) => ({ handle: t.handle, contract: terms.token })), [terms.token])}>Show my amounts</button></p>}{own.status}
      {f.transfers.length === 0 ? <p>No transfers of {symbol} have been found since block {terms.fromBlock}.</p>
        : <Transfers f={f} caption="Amounts you reveal here stay in this tab" extra={{ head: open ? "Your amount and choice" : "Your amount", cell: (t) => { const h = t.handle.toLowerCase(); const v = own.values[h];
          return <div className="choice">{v === undefined ? <span className="fine">Hidden</span> : <span><Amount v={v} d={decimals} />{t.status === "Registered" && ask === "amounts" && <small>{BigInt(v) >= BigInt(terms.threshold) ? "Examiner sees this amount" : "Examiner sees that it was below the threshold"}</small>}</span>}
            {open && t.status === "Missing" && <select aria-label={`Choice for transfer ${t.n}`} value={choices[h] ?? "register"} disabled={tx.busy} onChange={(e) => setChoices((c) => ({ ...c, [h]: e.target.value as Choice }))}>{CHOICES.map(([c, label]) => <option key={c} value={c}>{label}</option>)}</select>}</div>; } }} />}</section>}
    <section><h2>Terms</h2><Terms f={f} /></section></>;
}

function NextStep(p: { plan: Plan; busy: boolean; symbol: string; reason: string; setReason: (r: string) => void; total: number; recorded: number; balanceOnly: boolean; grant: (h: Hex[]) => void; register: (i: { amount: Hex; direction: number }[]) => void; refuse: (h: Hex) => void; seal: () => void }) {
  const { plan } = p; const [sureOf, setSureOf] = useState(""); // the omissions the holder confirmed; a changed list needs a new tick
  const omitted = plan.step === "seal" ? plan.leftOut.join(", ") : ""; const sure = !!omitted && sureOf === omitted;
  const progress = !p.balanceOnly && <p className="progress"><span className="amt">{p.recorded} of {p.total}</span> recorded <progress max={Math.max(p.total, 1)} value={p.recorded} aria-label="Transfers recorded" /></p>;
  if (plan.step === "grant") return <>{progress}<p className="measure">Give the matter access to {p.balanceOnly ? "your current balance" : plan.left === 1 ? "one encrypted value" : `${plan.left} encrypted values`}{p.balanceOnly ? ", so it can compare it with the figure while it stays encrypted." : ": the transfers you chose to register, and your current balance for the balance test."} {plan.left > plan.handles.length ? `This takes ${Math.ceil(plan.left / plan.handles.length)} transactions.` : "This is one transaction."} It is permanent.</p><p className="actions"><button disabled={p.busy} onClick={() => p.grant(plan.handles)}>Grant access</button></p></>;
  if (plan.step === "register") return <>{progress}<p className="measure">Submit {plan.items.length === 1 ? "one transfer" : `${plan.items.length} transfers`} to the rule. <span className="amt">{plan.done} of {plan.total}</span> registered so far, up to {BATCH} in each transaction.</p><p className="actions"><button disabled={p.busy} onClick={() => p.register(plan.items)}>Register {plan.items.length === 1 ? "one transfer" : `${plan.items.length} transfers`}</button></p></>;
  if (plan.step === "refuse") return <>{progress}<div className="field"><label htmlFor="reason">Reason for refusing transfer {plan.n}</label><p className="fine">Only the examiner sees this. Anyone can see that you refused, and a hash that cannot be turned back into your words.</p><input id="reason" value={p.reason} maxLength={200} onChange={(e) => p.setReason(e.target.value)} /></div><p className="actions"><button disabled={p.busy || !p.reason.trim()} onClick={() => p.refuse(plan.handle)}>Record refusal</button></p></>;
  if (plan.step === "seal") return <>{progress}{plan.leftOut.length ? <Notice kind="warn" title={`Transfer ${plan.leftOut.join(", ")} will be reported as missing`}><p>Anyone checking this matter will see INCOMPLETE and the exact transaction you left out. You can still change your choice below.</p><label className="tick"><input type="checkbox" checked={sure} onChange={(e) => setSureOf(e.target.checked ? omitted : "")} /> Seal it anyway</label></Notice> : <p className="measure">{p.balanceOnly ? "Sealing reads your balance at that moment and answers the question. It can only be done once." : "Every transfer has been dealt with. Sealing closes the matter and runs the balance test. Nothing can be added afterwards."}</p>}<p className="actions"><button disabled={p.busy || (plan.leftOut.length > 0 && !sure)} onClick={p.seal}>Seal the matter</button></p></>;
  return null;
}
