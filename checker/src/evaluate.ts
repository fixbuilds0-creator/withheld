import { concat, keccak256, stringToHex } from "viem";
import type { Check, CheckResult, Direction, Evidence, ExaminerView, Findings, Hex, Opened, Reason, Split, TransferFinding, Verdict } from "./types.ts";

/** Part of the findings, and so of the findings hash. Do not change the wording for version 1. */
const VERSION_1 = [
  "Covers one known wallet and one token. It cannot reveal an undisclosed wallet.",
  "The balance test alone does not catch omissions that cancel out. The comparison with the token's public transfer logs does.",
  "Wrapping and unwrapping amounts are public, which can help someone infer other amounts.",
  "Repeated matters over the same wallet can narrow a withheld amount.",
  "Observers appointed by the token's owner may be able to decrypt amounts independently.",
  "Relies on Zama's coprocessors and key-management network for correct computation and decryption, and on the RPC sources named in this report for the transfer logs.",
  "Unaudited software on a test network. Not legal advice, and no claim about admissibility in any court.",
];
export const LIMITATIONS = [
  ...VERSION_1.slice(0, -1),
  "Withheld payments are totalled for each recipient. Payments split between several recipients can still stay below the threshold.",
  "A balance question covers one moment, the seal. Money can be moved in just before it and out again after.",
  "Anyone can see which wallet was examined and which wallet asked, whatever the result.",
  VERSION_1.at(-1)!,
];
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const verdictOf = (checks: Check[]): Verdict => checks.some((c) => c.result === "fail") ? "INCOMPLETE" : checks.some((c) => c.result === "unverified") ? "UNVERIFIED" : "COMPLETE";
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Turns evidence into findings. Pure: the same evidence always gives the same findings. */
export function evaluate(ev: Evidence): Findings {
  const checks: Check[] = [];
  const add = (id: string, title: string, result: CheckResult, detail: string) => { checks.push({ id, title, result, detail }); };
  const out: Findings = { schema: ev.version, chainId: ev.chainId, matter: ev.matter, factory: ev.factory, terms: ev.terms, token: ev.token, status: ev.status, transfers: [], unmatched: [], checks, verdict: "UNVERIFIED", limitations: ev.version === 1 ? VERSION_1 : LIMITATIONS };
  const finish = () => { out.verdict = verdictOf(checks); return JSON.parse(JSON.stringify(out)) as Findings; };

  add("factory", "Created by the Withheld factory", ev.recognised ? "pass" : "fail",
    ev.recognised ? "The factory lists this contract as a genuine matter." : "The factory does not recognise this address, so nothing it reports was read. Do not grant it access to any amount.");
  if (!ev.recognised) return finish();

  if (ev.status === "Sealed") add("sealed", "Sealed by the holder", "pass", `Sealed in block ${ev.toBlock}.`);
  else if (ev.status === "Defaulted") add("sealed", "Sealed by the holder", "fail", "The holder did not seal the matter by the deadline, and the examiner recorded a default.");
  else if (ev.status === "Cancelled") add("sealed", "Sealed by the holder", "unverified", "The examiner cancelled this matter before it was accepted. There is nothing to check.");
  else add("sealed", "Sealed by the holder", "unverified", ev.status === "Proposed" ? "The holder has not accepted this matter yet." : "The holder is still producing records. This is a progress view, not a result.");
  if (ev.status === "Proposed" || ev.status === "Cancelled") return finish();

  if (ev.terms!.ask === "balance") {
    if (ev.status === "Sealed") add("balance", "The balance came from the token", "pass", "The contract read the wallet's balance from the token itself when the holder sealed, so the holder could not supply another figure. This question needs no list of transfers.");
    return finish();
  }

  const terms = ev.terms!; const final = ev.status !== "Open";
  out.scope = { fromBlock: terms.fromBlock, toBlock: ev.toBlock!, sealTx: ev.seal?.txHash, sealLogIndex: ev.seal?.logIndex };
  const gaps = ev.coverage.ranges.filter((r) => !r.ok); const { crossCheck } = ev.coverage;
  const problems: string[] = [];
  if (gaps.length) problems.push(`${plural(gaps.length, "block range")} could not be read: ${gaps.map((r) => `${r.from}-${r.to}`).join(", ")}.`);
  let next = terms.fromBlock; for (const r of [...ev.coverage.ranges].sort((a, b) => a.from - b.from)) { if (r.from > next) break; next = Math.max(next, r.to + 1); }
  if (!gaps.length && next <= ev.toBlock!) problems.push("The block ranges read do not cover the whole scope.");
  if (ev.registrations.length !== ev.registeredCount) problems.push(`The matter counts ${plural(ev.registeredCount, "registration")} but ${ev.registrations.length} were found in its logs.`);
  if (ev.status === "Sealed" && !ev.seal) problems.push("The seal event was not found, so the end of the scope is uncertain.");
  if (crossCheck.state === "disagrees") problems.push("Two log sources returned different transfers.");
  const covered = problems.length === 0;
  add("coverage", "Every block in scope was read", covered ? "pass" : "unverified", covered ? `Blocks ${terms.fromBlock} to ${ev.toBlock} were read without a gap.` : problems.join(" "));
  /** A problem only counts as proven when the logs are complete and the matter is closed. */
  const proven = (bad: boolean): CheckResult => (!covered ? "unverified" : bad ? (final ? "fail" : "unverified") : "pass");
  const caveat = covered ? "" : " The logs are incomplete, so this is not proven.";

  const registered = new Map(ev.registrations.map((r) => [r.handle.toLowerCase(), r]));
  const refused = new Map(ev.refusals.map((r) => [r.handle.toLowerCase(), r]));
  const seen = new Map<string, number>();
  out.transfers = ev.transfers.map((t, i): TransferFinding => {
    const h = t.handle.toLowerCase(); seen.set(h, (seen.get(h) ?? 0) + 1);
    const direction: Direction = same(t.from, t.to) ? "self" : same(t.to, terms.holder) ? "in" : "out";
    const reg = registered.get(h); const ref = refused.get(h);
    return { n: i + 1, ...t, direction, status: reg ? "Registered" : ref ? "Refused" : "Missing", ...(reg ? { registeredDirection: reg.direction } : {}), ...(reg?.counterparty ? { registeredCounterparty: reg.counterparty } : {}), ...(ref?.reason === undefined ? {} : { reason: ref.reason }), ...(ref?.reasonHash ? { reasonHash: ref.reasonHash } : {}) };
  });
  const list = (ts: TransferFinding[]) => ts.map((t) => `transfer ${t.n} (${t.txHash}, log ${t.logIndex})`).join("; ");
  const missing = out.transfers.filter((t) => t.status === "Missing");
  add("missing", "No in-scope transfer is missing", proven(missing.length > 0),
    (missing.length ? `${plural(missing.length, "transfer")} on chain ${missing.length === 1 ? "was" : "were"} ${final ? "never" : "not yet"} registered or refused: ${list(missing)}.` : `No in-scope transfer was found to be missing. ${plural(out.transfers.length, "transfer")} compared.`) + caveat);
  const refusals = out.transfers.filter((t) => t.status === "Refused");
  add("refusals", "No transfer was refused", proven(refusals.length > 0), (refusals.length ? `The holder refused ${plural(refusals.length, "transfer")}: ${list(refusals)}.` : "No refusals were recorded.") + caveat);
  out.unmatched = [...registered.values(), ...refused.values()].filter((r) => !seen.has(r.handle.toLowerCase())).map((r) => r.handle as Hex);
  add("unexpected", "Every registered amount matches a transfer in scope", proven(out.unmatched.length > 0),
    (out.unmatched.length ? `${plural(out.unmatched.length, "registered or refused amount")} ${out.unmatched.length === 1 ? "matches" : "match"} no transfer of this wallet in scope: ${out.unmatched.join(", ")}.` : "All registered and refused amounts were found in the token's logs.") + caveat);
  const repeated = out.transfers.filter((t) => seen.get(t.handle.toLowerCase())! > 1);
  add("duplicates", "Each transfer has its own amount", proven(repeated.length > 0), (repeated.length ? `One encrypted amount appears in more than one transfer, so a single registration cannot cover them: ${list(repeated)}.` : "No encrypted amount appears in two transfers.") + caveat);
  const wrong = out.transfers.filter((t) => t.registeredDirection && t.registeredDirection !== t.direction);
  add("directions", "Directions match the logs", proven(wrong.length > 0), (wrong.length ? `Registered with the wrong direction: ${wrong.map((t) => `transfer ${t.n} is "${t.direction}" but was registered as "${t.registeredDirection}"`).join("; ")}.` : "Every registered direction matches the sender and recipient in the log.") + caveat);
  if (ev.version === 2) {
    const other = (t: TransferFinding) => (t.direction === "in" ? t.from : t.to);
    const swapped = out.transfers.filter((t) => t.registeredCounterparty && !same(t.registeredCounterparty, other(t)));
    add("counterparties", "The other side of each transfer matches the logs", proven(swapped.length > 0), (swapped.length ? `Registered with the wrong address: ${swapped.map((t) => `transfer ${t.n} was with ${other(t)} but was registered as ${t.registeredCounterparty}`).join("; ")}.` : "Every registered counterparty matches the log.") + caveat);
  }

  const zero = /^0x0*$/.test(ev.openingHandle ?? "0x");
  if (ev.openingOnChain === null || ev.openingOnChain === undefined) add("opening", "Opening balance is genuine", "unverified", `No source could supply the balance at block ${terms.fromBlock - 1}, so the opening balance was not checked.`);
  else if (!same(ev.openingOnChain, ev.openingHandle!)) add("opening", "Opening balance is genuine", "fail", zero ? "The holder declared no opening balance, but the wallet had already used this token." : "The opening balance is not the wallet's balance just before the first block in scope.");
  else add("opening", "Opening balance is genuine", "pass", zero ? "The wallet had never sent or received this token before the first block in scope." : "It matches the token's own record just before the first block in scope.");

  const title = "Balances reconcile"; const pub = ev.publicResult;
  if (ev.status !== "Sealed") add("reconciled", title, "unverified", "The balance test only runs when the matter is sealed.");
  else if (!pub || "error" in pub) add("reconciled", title, "unverified", "The public result could not be decrypted. Try again later.");
  else if (!pub.signaturesValid) add("reconciled", title, "unverified", "The decrypted result did not carry valid key-management signatures.");
  else {
    out.reconciled = pub.reconciled; out.responsiveCount = pub.responsiveCount;
    add("reconciled", title, pub.reconciled ? "pass" : "fail", pub.reconciled ? "Opening balance plus amounts in equals amounts out plus closing balance, tested under encryption. Signatures verified."
      : `Opening balance plus amounts in does not equal amounts out plus closing balance. Signatures verified.${refusals.length ? " Refused amounts are not counted, so this is expected after a refusal." : ""}`);
  }
  return finish();
}

/** A refusal reason is hashed with a random salt, so a short reason cannot be guessed from the chain. */
export const reasonHash = (r: Reason): Hex => keccak256(concat([r.salt, stringToHex(r.text)]));

/** Recipients with at least two registered payments. When the amounts are known, only those with at least two withheld. */
export function splitRecipients(f: Findings, withheld?: ReadonlySet<number>): Split[] {
  if (f.terms?.ask !== "amounts") return [];
  const found = new Map<Hex, number>();
  for (const t of f.transfers) if (t.direction === "out" && t.status === "Registered" && (!withheld || withheld.has(t.n))) found.set(t.to, (found.get(t.to) ?? 0) + 1);
  return [...found].filter(([, n]) => n > 1).map(([recipient, payments]) => ({ recipient, payments }));
}

/** Adds what only the examiner can see. Amounts are in base units. */
export function examinerView(f: Findings, opened: Opened): ExaminerView {
  const lower = <T>(o: Record<string, T> = {}) => new Map(Object.entries(o).map(([k, v]) => [k.toLowerCase(), v]));
  const known = lower(opened.amounts); const reasons = lower(opened.reasons); const ask = f.terms?.ask ?? "amounts";
  const rows = f.transfers.map((t): ExaminerView["rows"][number] => {
    const r = reasons.get(t.handle.toLowerCase());
    if (t.status !== "Registered") return { n: t.n, status: t.status, ...(r && t.reasonHash && same(reasonHash(r), t.reasonHash) ? { reason: r.text } : {}) };
    if (ask !== "amounts") return { n: t.n, status: "Registered" };
    const v = known.get(t.handle.toLowerCase());
    return v === undefined ? { n: t.n, status: "Unknown" } : BigInt(v) > 0n ? { n: t.n, status: "Produced", amount: BigInt(v).toString() } : { n: t.n, status: "Withheld" };
  });
  if (ask !== "amounts") {
    const { answer } = opened; const sound = f.verdict === "COMPLETE";
    return { rows, ...(answer === undefined ? {} : { answer }), check: { id: "answer", title: "The answer was opened", result: answer === undefined ? "unverified" : "pass",
      detail: answer === undefined ? "The examiner has not opened the answer." : `The answer is ${answer ? "yes" : "no"}.${sound ? "" : " Do not rely on it, because the other checks did not all pass."}` } };
  }
  const totals = lower(opened.totals);
  const splits = f.schema === 1 ? undefined : splitRecipients(f, new Set(rows.filter((r) => r.status === "Withheld").map((r) => r.n))).map((s): Split => { const total = totals.get(s.recipient.toLowerCase()); return total === undefined ? s : { ...s, total }; });
  const title = f.schema === 1 ? "Produced amounts agree with the public count" : "Every registered amount was opened";
  const check = (result: CheckResult, detail: string): ExaminerView => ({ rows, ...(splits ? { splits } : {}), check: { id: "amounts", title, result, detail } });
  const produced = rows.filter((r) => r.status === "Produced"); const unknown = rows.filter((r) => r.status === "Unknown").length;
  if (unknown || (f.schema === 1 && f.unmatched.length)) return check("unverified", unknown ? `No amount was supplied for ${plural(unknown, "registered transfer")}.` : "Some registered amounts match no transfer, so the counts cannot be compared.");
  if (f.schema === 1 && f.responsiveCount === undefined) return check("unverified", "The public count is not available.");
  const low = produced.filter((r) => BigInt(r.amount!) < BigInt(f.terms!.threshold));
  if (low.length) return check("fail", `${plural(low.length, "supplied amount")} ${low.length === 1 ? "is" : "are"} above zero but below the threshold, which the contract cannot produce.`);
  if (f.schema === 2) return check("pass", `${plural(produced.length, "transfer")} met the rule, out of ${rows.filter((r) => r.status === "Produced" || r.status === "Withheld").length} registered. Only the examiner and the holder can see this count.`);
  const ok = produced.length === f.responsiveCount;
  return check(ok ? "pass" : "fail", `${plural(produced.length, "supplied amount")} above zero, and the public count is ${f.responsiveCount}.`);
}
export const combined = (f: Findings, x?: ExaminerView): Verdict => (x ? verdictOf([...f.checks, x.check]) : f.verdict);
