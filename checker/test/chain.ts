// A simulated chain for tests. No network, no real data.
import { encodeAbiParameters, encodeEventTopics, getAddress, keccak256, toHex } from "viem";
import { ABI, MATTER_EVENTS } from "../src/chain.ts";
import type { Ask, Hex, LogQuery, PublicResult, RawLog, Source } from "../src/types.ts";

export const addr = (label: string) => getAddress(`0x${keccak256(toHex(`test:${label}`)).slice(-40)}`) as Hex;
export const handle = (label: string) => keccak256(toHex(`handle:${label}`));
export const ZERO = `0x${"0".repeat(64)}` as Hex;
export const TOKEN = addr("token"), HOLDER = addr("holder"), EXAMINER = addr("examiner"), FACTORY = addr("factory"), MATTER = addr("matter"), NEWER = addr("newer factory");
const DIR = { in: 0, out: 1, self: 2 } as const;
const STATUS = { Proposed: 0, Open: 1, Sealed: 2, Defaulted: 3, Cancelled: 4 } as const;

export class Chain {
  version: 1 | 2; ask: Ask = "amounts"; subject: Hex = `0x${"0".repeat(40)}`;
  constructor(version: 1 | 2 = 1) { this.version = version; }
  logs: RawLog[] = []; genuine = true; status: keyof typeof STATUS = "Open"; opening: Hex = ZERO; before: Hex = ZERO; archive = true;
  fromBlock = 100; sealedAt = 0; registered = 0; head = 20_000; threshold = 1_000n;
  result: PublicResult | Error = { reconciled: true, responsiveCount: 1, signaturesValid: true };
  private push(address: Hex, eventName: any, args: any, data: Hex, block: number, logIndex: number) {
    this.logs.push({ address, topics: encodeEventTopics({ abi: this.version === 2 && address === MATTER ? MATTER_EVENTS : ABI, eventName, args } as any) as Hex[], data, blockNumber: block, logIndex, transactionHash: keccak256(toHex(`tx:${block}`)) });
  }
  transfer(name: string, from: Hex, to: Hex, block: number, logIndex = 0, token = TOKEN) { this.push(token, "ConfidentialTransfer", { from, to, amount: handle(name) }, "0x", block, logIndex); return this; }
  register(name: string, direction: keyof typeof DIR, block = 5_000, logIndex = this.logs.length, other?: Hex) {
    this.registered++; const t = this.logs.find((l) => l.topics[3] === handle(name)); const side = (i: number) => getAddress(`0x${t!.topics[i]!.slice(-40)}`); const counterparty = this.version === 2 ? other ?? (direction === "in" ? side(1) : side(2)) : undefined;
    this.push(MATTER, "Registered", { handle: handle(name), producedHandle: handle(`produced:${name}`), counterparty }, encodeAbiParameters([{ type: "uint8" }], [DIR[direction]]), block, logIndex); return this;
  }
  refuse(name: string, reason: string, block = 5_000, logIndex = this.logs.length) { this.push(MATTER, "Refused", { handle: handle(name) }, this.version === 2 ? (reason as Hex) : encodeAbiParameters([{ type: "string" }], [reason]), block, logIndex); return this; }
  seal(block = 12_000, logIndex = 5) {
    this.status = "Sealed"; this.sealedAt = block;
    this.push(MATTER, "SealedMatter", {}, encodeAbiParameters([{ type: "uint64" }, { type: "bytes32" }, { type: "bytes32" }, { type: "bytes32" }], [BigInt(block), handle("closing"), handle("reconciled"), handle("count")]), block, logIndex); return this;
  }
  default(block = 12_000, logIndex = 5) { this.status = "Defaulted"; this.push(MATTER, "DefaultedMatter", {}, encodeAbiParameters([{ type: "uint8" }, { type: "uint256" }], [1, BigInt(this.registered)]), block, logIndex); return this; }
  source(name = "simulated", hook?: (q: LogQuery, found: RawLog[]) => RawLog[]): Source {
    return {
      name, chainId: async () => 97, blockNumber: async () => this.head,
      getLogs: async (q) => {
        const found = this.logs.filter((l) => l.address === q.address && l.blockNumber >= q.fromBlock && l.blockNumber <= q.toBlock && q.topics.every((t, i) => t === null || l.topics[i]?.toLowerCase() === t.toLowerCase()));
        return hook ? hook(q, found) : found;
      },
      read: async (address, fn, args = [], block) => {
        if (fn === "isMatter") return address === (this.version === 2 ? NEWER : FACTORY) && this.genuine && args[0] === MATTER;
        if (address === TOKEN && fn === "symbol") return "cTEST";
        if (address === TOKEN && fn === "decimals") return 6;
        if (address === TOKEN && fn === "confidentialBalanceOf") { if (!this.archive) throw new Error("missing trie node"); if (block !== this.fromBlock - 1) throw new Error("wrong block"); return this.before; }
        const extra = { ask: ["amounts", "paid out", "paid to", "balance"].indexOf(this.ask), subject: this.subject };
        const m: Record<string, unknown> = { ...(this.version === 2 ? extra : { responsiveCount: handle("count") }), token: TOKEN, holder: HOLDER, examiner: EXAMINER, threshold: this.threshold, fromBlock: BigInt(this.fromBlock), deadline: 1_800_000_000n, termsHash: handle("terms"), status: STATUS[this.status], registeredCount: BigInt(this.registered), openingBalance: this.opening, sealedAtBlock: BigInt(this.sealedAt), reconciled: handle("reconciled") };
        if (address !== MATTER || !(fn in m)) throw new Error(`Unexpected read ${fn}`);
        return m[fn];
      },
    };
  }
  decrypt = async (_reconciled?: Hex, count?: Hex) => {
    if (this.result instanceof Error) throw this.result;
    if (this.version === 1) return this.result;
    if (count) throw new Error("Version 2 has no public count."); const { responsiveCount: _, ...r } = this.result; return r;
  };
}
const A = addr("a"), B = addr("b");
/** In 100, out 200, out 300. All registered, sealed, reconciled. */
export function good() {
  return new Chain().transfer("t1", A, HOLDER, 100).transfer("t2", HOLDER, B, 200).transfer("t3", HOLDER, A, 11_900)
    .transfer("other", A, B, 250).transfer("otherToken", A, HOLDER, 260, 0, addr("token2"))
    .register("t1", "in").register("t2", "out").register("t3", "out").seal();
}
