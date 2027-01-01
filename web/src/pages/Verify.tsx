import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { buildReport, crossCheckText, renderHtml, type Hex } from "@checker";
import { isAddress } from "viem";
import { SOURCE_NAME, check } from "../check.ts";
import { Panel, rowsOf } from "../brand.tsx";
import { go } from "../router.tsx";
import { recorded } from "../samples.ts";
import { Checks, Copy, Detail, Elapsed, Notice, Ref, Samples, Stamp, Terms, Transfers, save } from "../ui.tsx";

export function Verify({ matter }: { matter?: string }) {
  if (matter && isAddress(matter)) return <Result matter={matter} />;
  return <><Panel tone="sky"><h1>Verify a matter</h1><p className="measure">Checks a matter against the public transfer logs, in this browser. You need no wallet and no account.</p>
    {matter && <Notice kind="warn">"{matter}" is not a valid address.</Notice>}
    <Finder to="/verify" button="Verify" /></Panel>
    <section><h2>Try one from testnet</h2><Samples /></section></>;
}
export function Finder({ to, button }: { to: string; button: string }) {
  const [v, set] = useState(""); const [bad, setBad] = useState(false);
  const submit = (e: FormEvent) => { e.preventDefault(); const a = v.trim(); if (isAddress(a)) go(`${to}/${a}`); else setBad(true); };
  return <form className="finder" onSubmit={submit} noValidate><label htmlFor="matter">Matter address</label><div>
    <input id="matter" value={v} onChange={(e) => { set(e.target.value); setBad(false); }} placeholder="0x" autoComplete="off" spellCheck={false} aria-invalid={bad} aria-describedby={bad ? "matter-error" : undefined} /><button>{button}</button></div>
    {bad && <p id="matter-error" className="bad">Enter a full address: 0x followed by 40 characters.</p>}</form>;
}
function Result({ matter }: { matter: Hex }) {
  // The verdict appears as soon as the main source is read. The second source is slower, so it follows.
  const first = useQuery({ queryKey: ["verify", matter], queryFn: () => check(matter, { full: false }), staleTime: Infinity });
  const compared = useQuery({ queryKey: ["compare", matter, first.dataUpdatedAt], queryFn: () => check(matter, { full: true }), enabled: !!first.data?.findings.scope, staleTime: Infinity });
  const comparing = compared.isFetching; const q = { ...first, data: compared.data ?? first.data };
  const saved = recorded(matter);
  const report = q.data && buildReport(q.data.findings, q.data.ev, SOURCE_NAME, undefined, q.data.ranAt);
  const f = report?.findings;
  const fallback = saved && !q.isFetching && (q.isError || (f && f.verdict === "UNVERIFIED")) ? <Notice title="Recorded result">
    The CLI checked this matter on {new Date(saved.run.ranAt).toLocaleString()} and recorded <strong>{saved.verdict}</strong>, with findings hash <code>{saved.findingsHash}</code>. This is a saved result, not a live one. To reproduce it, run <code>npm run withheld -- verify {matter}</code> in the checker folder.</Notice> : null;
  return <>
    <div className="title"><h1>Verify</h1><Ref kind="address" value={matter} full /></div>
    {q.isPending ? <Elapsed>Reading the public transfer logs and asking for the public result</Elapsed>
      : q.isError ? <Notice kind="warn" title="The check could not be completed">The log source or network did not respond, so there is no verdict. <button className="quiet" onClick={() => q.refetch()}>Try again</button></Notice>
      : f && report && <>
        <Stamp verdict={f.verdict} f={f} rows={rowsOf(f)}>{f.checks.some((c) => c.result !== "pass") && <ul>{f.checks.filter((c) => c.result !== "pass").map((c) => <li key={c.id}><Detail c={c} /></li>)}</ul>}</Stamp>
        <p className="fine">Checked live in this browser at {new Date(report.run.ranAt).toLocaleTimeString()}. {comparing ? "Comparing with a second log provider." : f.scope && crossCheckText(report)} <button className="quiet" onClick={() => q.refetch()} disabled={q.isFetching || comparing}>{q.isFetching ? "Checking" : "Check again"}</button></p>
        {fallback}
        {f.transfers.length > 0 && <section><h2>Transfers in scope</h2><Transfers f={f} caption={`${f.transfers.length} public transfers, compared with what was registered`} />
          <p className="fine">"Registered" means submitted to the rule. The public cannot tell {(f.terms?.ask ?? "amounts") === "amounts" ? "whether a registered amount was produced or withheld" : "what the answer was"}.</p></section>}
        <section><h2>Checks</h2><Checks checks={f.checks} /></section>
        {f.terms?.ask && f.terms.ask !== "amounts" && f.status === "Sealed" && <Notice title="The answer is not public">This matter asks a yes or no question. Only the examiner and the holder can open the answer. Anyone can check that it was worked out from the whole record.</Notice>}
        {f.terms && f.token && <section><h2>Terms</h2><Terms f={f} /></section>}
        <section><h2>Check it yourself</h2><p className="measure">Two people checking the same sealed matter should get the same findings hash.</p>
          <p className="hash"><span>Findings hash</span> <code>{report.findingsHash}</code> <Copy text={report.findingsHash} /></p>
          <p className="actions"><button onClick={() => save(`withheld-${matter}.html`, "text/html", renderHtml(report))}>Download printable report</button> <button className="second" onClick={() => save(`withheld-${matter}.json`, "application/json", JSON.stringify(report, null, 2) + "\n")}>Download JSON</button></p>
          <details><summary>Limits of this result</summary><ul>{f.limitations.map((l) => <li key={l}>{l}</li>)}</ul></details></section>
      </>}
    {q.isError && fallback}
  </>;
}
