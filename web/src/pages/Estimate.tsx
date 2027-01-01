import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ABI, type Evidence, type Hex, type Transfer } from "@checker";
import { client, evidence, walletTransfers } from "../check.ts";
import { Amount, DIRECTION, Elapsed, Notice } from "../ui.tsx";
import { MAX, narrow, type Asked, type Move, type Range } from "../wallet/narrow.ts";
import { directionOf } from "../wallet/plan.ts";
import { useReveal } from "../wallet/shared.tsx";

const NOBODY = `0x${"0".repeat(40)}`; const empty = (h: string) => /^0x0*$/.test(h); const END = Number.MAX_SAFE_INTEGER;
/** What one matter covers. A matter still open is counted as if everything in scope will be registered. */
function asked(ev: Evidence, moves: Move[]): Asked | undefined {
  const t = ev.terms!; const ask = t.ask ?? "amounts"; if (ev.status === "Defaulted" && ask !== "amounts") return undefined; // it never gave an answer
  const closed = ev.status === "Sealed" || ev.status === "Defaulted";
  return { ask, threshold: BigInt(t.threshold), ...(t.subject ? { subject: t.subject } : {}), splits: ev.version === 2, until: closed ? ev.toBlock! : END, registered: new Set(closed ? ev.registrations.map((r) => r.handle) : moves.filter((m) => m.block >= t.fromBlock).map((m) => m.handle)) };
}
const Bounds = ({ r: [low, high], d }: { r: Range; d: number }) => low === high ? <>Exactly <Amount v={low} d={d} /></> : high >= MAX ? (low ? <><Amount v={low} d={d} /> or more</> : <>Nothing</>) : low ? <><Amount v={low} d={d} /> to <Amount v={high} d={d} /></> : <>Up to <Amount v={high} d={d} /></>;

/** Shows the holder what this matter would give away, counting earlier ones. Everything is worked out in this tab. */
export function Estimate({ ev, earlier }: { ev: Evidence; earlier: Hex[] }) {
  const t = ev.terms!; const d = ev.token!.decimals; const own = useReveal(); const [wanted, want] = useState(false);
  const q = useQuery({ queryKey: ["mine", "estimate", ev.matter, earlier.join()], enabled: wanted, staleTime: Infinity, queryFn: async () => {
    const others: Evidence[] = []; for (const m of earlier) others.push(await evidence(m));
    const head = Number(await client.getBlockNumber()); const from = (e: Evidence) => (e.terms!.ask === "balance" ? (e.toBlock ?? head) + 1 : e.terms!.fromBlock);
    const base = Math.min(...[ev, ...others].map(from)); const list: Transfer[] = base <= head ? await walletTransfers(t.token, t.holder, base) : [];
    const start = base ? ((await client.readContract({ address: t.token, abi: ABI, functionName: "confidentialBalanceOf", args: [t.holder], ...(base <= head ? { blockNumber: BigInt(base - 1) } : {}) })) as Hex) : ("0x" as Hex);
    return { others, list, start };
  } });
  const handles = q.data ? [...new Set([...q.data.list.map((x) => x.handle), ...(empty(q.data.start) ? [] : [q.data.start])])] : []; const hidden = handles.filter((h) => !(h.toLowerCase() in own.values));
  const result = q.data && !hidden.length && (() => {
    const moves = q.data.list.map((x): Move => ({ handle: x.handle, direction: directionOf(x, t.holder), to: x.to, block: x.block, open: x.from === NOBODY || x.to === NOBODY }));
    return narrow(moves, own.values, empty(q.data.start) ? undefined : BigInt(own.values[q.data.start.toLowerCase()]!), q.data.others.flatMap((o) => asked(o, moves) ?? []), asked(ev, moves)!);
  })();
  const changed = result ? result.rows.filter((r) => r.after[0] !== r.before[0] || r.after[1] !== r.before[1]).length : 0;
  return <section><h2>What could be worked out about your payments</h2>
    <p className="measure">One answer says little. Several together can close in on an amount. This adds up what examiners could deduce if they all compared notes{earlier.length ? `, counting your ${earlier.length === 1 ? "earlier matter" : `${earlier.length} earlier matters`}` : ""}. The sum is done in this tab, and your amounts stay in it.</p>
    {!result && <p className="actions">{!q.data ? <button className="second" disabled={q.isFetching} onClick={() => (wanted ? void q.refetch() : want(true))}>Find my payments</button> : <button className="second" disabled={own.busy} onClick={() => own.reveal(hidden.map((h) => ({ handle: h, contract: t.token })), [t.token])}>Open my amounts and work it out</button>}</p>}
    {q.isFetching && <Elapsed>Reading your payments{earlier.length ? " and earlier matters" : ""}</Elapsed>}{q.isError && <Notice kind="warn">Your payments could not be read. Try again.</Notice>}{own.status}
    {result && <>{result.answer !== undefined && <Notice title={`As things stand, the answer would be ${result.answer ? "yes" : "no"}`}>The examiner sees that answer once you seal. A new transfer before then could change it.</Notice>}
      {result.rows.length > 0 && <><p className="fine">{changed ? `This matter would narrow ${changed} of ${result.rows.length} amounts.` : "This matter would not narrow any single amount further."} Someone who knows more from elsewhere could do better than this.</p>
        <div className="scroll" tabIndex={0} role="region" aria-label="What could be worked out"><table className="ledger"><thead><tr><th scope="col">No.</th><th scope="col">Direction</th><th scope="col" className="num">Your amount</th><th scope="col">Can be worked out today</th><th scope="col">After this matter</th></tr></thead>
          <tbody>{result.rows.map((r, i) => { const same = r.after[0] === r.before[0] && r.after[1] === r.before[1]; return <tr key={r.handle}><td className="amt">{i + 1}</td><td>{DIRECTION[directionOf(q.data!.list[i]!, t.holder)]}</td><td className="num"><Amount v={r.own} d={d} /></td><td><Bounds r={r.before} d={d} /></td><td>{same ? "No change" : <strong><Bounds r={r.after} d={d} /></strong>}</td></tr>; })}</tbody></table></div></>}</>}
  </section>;
}
