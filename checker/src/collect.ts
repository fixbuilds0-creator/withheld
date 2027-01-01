import { decodeEventLog, encodeEventTopics, getAddress, pad } from "viem";
import { ABI, MATTER_EVENTS } from "./chain.ts";
import type { Ask, CrossCheck, Evidence, Hex, LogQuery, MatterStatus, Position, PublicDecrypt, RangeRecord, RawLog, Registration, Refusal, Source, Terms, Transfer } from "./types.ts";

const STATUS: MatterStatus[] = ["Proposed", "Open", "Sealed", "Defaulted", "Cancelled"];
const DIRECTION = ["in", "out", "self"] as const;
const ASK: Ask[] = ["amounts", "paid out", "paid to", "balance"];
const ZERO = `0x${"0".repeat(64)}` as Hex;
const TRANSFER = encodeEventTopics({ abi: ABI, eventName: "ConfidentialTransfer" })[0] as Hex;
const message = (e: unknown) => String((e as any)?.shortMessage ?? (e as any)?.message ?? e).split("\n")[0]!.replace(/https?:\/\/\S+/g, "[url]").slice(0, 160);
const before = (a: Position, b: Position) => a.block - b.block || a.logIndex - b.logIndex;
const key = (l: RawLog) => `${l.blockNumber}:${l.logIndex}:${l.transactionHash}`.toLowerCase();

export interface ScanOptions {
  /** Largest block range to ask for. It is halved automatically when an RPC refuses it. */
  range?: number; retries?: number; pause?: (ms: number) => Promise<void>; onProgress?: (text: string) => void;
}
export interface CollectOptions extends ScanOptions {
  matter: Hex; factory: Hex; source: Source; second?: Source; decrypt: PublicDecrypt;
  /** The factory for version 1 matters, asked only when the current one does not know this matter. */
  version1?: Hex;
}

/** Fetches every range or records that it failed. Nothing is skipped silently. */
async function scan(source: Source, queries: Omit<LogQuery, "fromBlock" | "toBlock">[], from: number, to: number, o: ScanOptions) {
  const pause = o.pause ?? ((ms) => new Promise<void>((r) => setTimeout(r, ms)));
  const ranges: RangeRecord[] = []; const logs = new Map<string, RawLog>();
  async function fetchRange(a: number, b: number): Promise<void> {
    let error: unknown; let busy = false;
    for (let attempt = 0; attempt <= (o.retries ?? 2); attempt++) {
      try {
        const found = (await Promise.all(queries.map((q) => source.getLogs({ ...q, fromBlock: a, toBlock: b })))).flat();
        if (found.some((l) => l.blockNumber < a || l.blockNumber > b)) throw new Error("The RPC returned logs from outside the requested range.");
        for (const l of found) logs.set(key(l), l);
        ranges.push({ from: a, to: b, ok: true, logs: new Set(found.map(key)).size });
        return;
      } catch (e) {
        error = e;
        // Asking a busy server for smaller pieces only adds to the load, so wait and never split.
        if (/429|too many requests|rate.?limit/i.test(message(e))) { busy = true; if (attempt < (o.retries ?? 2)) await pause(1_500 * 2 ** attempt); continue; }
        busy = false;
        if (/range|too many|exceed|limit.*block|block.*limit|response size/i.test(message(e)) && b - a >= 100) break;
        if (attempt < (o.retries ?? 2)) await pause(500 * 2 ** attempt);
      }
    }
    if (!busy && b - a >= 100) { const mid = Math.floor((a + b) / 2); await fetchRange(a, mid); await fetchRange(mid + 1, b); return; }
    ranges.push({ from: a, to: b, ok: false, logs: 0, error: message(error) });
  }
  const size = o.range ?? 10_000;
  for (let a = from; a <= to; a += size) {
    await fetchRange(a, Math.min(a + size - 1, to));
    // An RPC that is down for good should not be asked thousands of times.
    if (ranges.filter((r) => !r.ok).length >= 8) { if (a + size <= to) ranges.push({ from: a + size, to, ok: false, logs: 0, error: "Skipped after repeated failures." }); break; }
    o.onProgress?.(`${source.name}: blocks to ${Math.min(a + size - 1, to)} of ${to}`);
  }
  return { ranges, logs: [...logs.values()] };
}
const toTransfer = (l: RawLog): Transfer => {
  const { args } = decodeEventLog({ abi: ABI, eventName: "ConfidentialTransfer", data: l.data, topics: l.topics as any }) as any;
  return { handle: args.amount, from: getAddress(args.from), to: getAddress(args.to), block: l.blockNumber, logIndex: l.logIndex, txHash: l.transactionHash };
};

const transferQueriesFor = (token: Hex, holder: Hex) => [[TRANSFER, pad(holder)], [TRANSFER, null, pad(holder)]].map((topics) => ({ address: token, topics: topics as (Hex | null)[] }));
/** Every transfer of one wallet in a block range, in order. Throws if any part could not be read. */
export async function transfersOf(o: ScanOptions & { source: Source; token: Hex; holder: Hex; from: number; to: number }): Promise<Transfer[]> {
  const { ranges, logs } = await scan(o.source, transferQueriesFor(o.token, o.holder), o.from, o.to, o);
  if (ranges.some((r) => !r.ok)) throw new Error("Some blocks could not be read.");
  return logs.map(toTransfer).sort(before);
}

export async function collect(o: CollectOptions): Promise<Evidence> {
  const { source } = o; const matter = getAddress(o.matter); const factory = getAddress(o.factory);
  const chainId = await source.chainId();
  const ev: Evidence = {
    chainId, matter, factory, recognised: false, version: 2, transfers: [], registrations: [], refusals: [], registeredCount: 0,
    coverage: { ranges: [], crossCheck: { state: "not done", ranges: [], onlyInOne: [] } },
  };
  ev.recognised = (await source.read(factory, "isMatter", [matter])) === true;
  if (!ev.recognised && o.version1 && (await source.read(o.version1, "isMatter", [matter])) === true) Object.assign(ev, { recognised: true, version: 1, factory: getAddress(o.version1) });
  if (!ev.recognised) return ev; // Nothing an unknown contract says about itself can be trusted.

  const get = (name: string) => source.read(matter, name);
  const [token, holder, examiner, threshold, fromBlock, deadline, termsHash, status, count, opening] = (await Promise.all(
    ["token", "holder", "examiner", "threshold", "fromBlock", "deadline", "termsHash", "status", "registeredCount", "openingBalance"].map(get))) as any[];
  const terms: Terms = { token: getAddress(token), holder: getAddress(holder), examiner: getAddress(examiner), threshold: String(threshold), fromBlock: Number(fromBlock), deadline: Number(deadline), termsHash };
  if (ev.version === 2) {
    const [ask, subject] = (await Promise.all([get("ask"), get("subject")])) as [number, Hex];
    terms.ask = ASK[Number(ask)]!; if (terms.ask === "paid to") terms.subject = getAddress(subject);
  }
  ev.terms = terms; ev.status = STATUS[Number(status)]!; ev.registeredCount = Number(count); ev.openingHandle = opening;
  const [symbol, decimals] = await Promise.all([source.read(terms.token, "symbol"), source.read(terms.token, "decimals")]);
  ev.token = { symbol: String(symbol), decimals: Number(decimals) };
  if (ev.status === "Cancelled") return ev;
  if (terms.ask === "balance") { // one reading at the seal, made by the contract itself, so there is no list of transfers to compare
    ev.openingOnChain = ZERO; if (ev.status === "Sealed") ev.toBlock = Number(await get("sealedAtBlock"));
    return ev;
  }

  // Balance handle just before the scope starts. Any transfer sets it, so zero proves there was none.
  ev.openingOnChain = terms.fromBlock === 0 ? ZERO : null;
  for (const s of terms.fromBlock === 0 ? [] : [source, o.second]) {
    if (!s) continue;
    try { ev.openingOnChain = (await s.read(terms.token, "confidentialBalanceOf", [terms.holder], terms.fromBlock - 1)) as Hex; break; } catch { /* try the next source */ }
  }
  if (ev.status === "Proposed") return ev; // the holder needs the opening balance above to accept

  // A sealed matter ends at its seal. Any other is read up to the latest block.
  const end = ev.status === "Sealed" ? Number(await get("sealedAtBlock")) : await source.blockNumber();
  const transferQueries = transferQueriesFor(terms.token, terms.holder);
  const [main, second] = await Promise.all([
    scan(source, [...transferQueries, { address: matter, topics: [] }], terms.fromBlock, end, o),
    o.second ? scan(o.second, transferQueries, terms.fromBlock, end, o) : undefined,
  ]);
  ev.coverage.ranges = main.ranges;

  let stop: Position = { block: end, logIndex: Number.MAX_SAFE_INTEGER };
  const own = main.logs.filter((l) => getAddress(l.address) === matter).sort((a, b) => a.blockNumber - b.blockNumber || a.logIndex - b.logIndex);
  for (const l of own) {
    const { eventName, args } = decodeEventLog({ abi: ev.version === 2 ? MATTER_EVENTS : ABI, data: l.data, topics: l.topics as any }) as any;
    const at = { block: l.blockNumber, logIndex: l.logIndex };
    if (eventName === "Registered") ev.registrations.push({ handle: args.handle, producedHandle: args.producedHandle, direction: DIRECTION[args.direction as 0]!, ...(args.counterparty ? { counterparty: args.counterparty } : {}) } satisfies Registration);
    if (eventName === "Refused") ev.refusals.push({ handle: args.handle, ...(ev.version === 2 ? { reasonHash: args.reasonHash } : { reason: args.reason }) } satisfies Refusal);
    if (eventName === "SealedMatter") { ev.seal = { ...at, txHash: l.transactionHash }; stop = at; }
    if (eventName === "DefaultedMatter") stop = at;
  }
  ev.toBlock = stop.block;
  const inScope = (ls: RawLog[]) => ls.filter((l) => getAddress(l.address) === terms.token).filter((l) => before({ block: l.blockNumber, logIndex: l.logIndex }, stop) < 0);
  const first = inScope(main.logs); const all = new Map(first.map((l) => [key(l), l]));
  if (second) {
    const other = inScope(second.logs); const mine = new Set(first.map(key)); const theirs = new Set(other.map(key));
    const onlyInOne = [...first.filter((l) => !theirs.has(key(l))), ...other.filter((l) => !mine.has(key(l)))].map((l) => `${l.transactionHash} log ${l.logIndex}`);
    const complete = second.ranges.every((r) => r.ok);
    // Logs only the second source has are kept, so a gap in the first cannot hide a transfer.
    for (const l of other) all.set(key(l), l);
    const extra = other.some((l) => !mine.has(key(l)));
    ev.coverage.crossCheck = { source: o.second!.name, ranges: second.ranges, onlyInOne: complete || extra ? onlyInOne : [],
      state: extra || (complete && onlyInOne.length) ? "disagrees" : complete ? "agrees" : "failed" } satisfies CrossCheck;
  }
  ev.transfers = [...all.values()].map(toTransfer).sort(before);

  if (ev.status === "Sealed") {
    try {
      const [r, c] = (await Promise.all([get("reconciled"), ev.version === 1 ? get("responsiveCount") : undefined])) as [Hex, Hex | undefined];
      ev.publicResult = await o.decrypt(r, c);
    } catch (e) { ev.publicResult = { error: message(e) }; }
  }
  return ev;
}
