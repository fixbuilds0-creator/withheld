export type Hex = `0x${string}`;
export type Direction = "in" | "out" | "self";
export type MatterStatus = "Proposed" | "Open" | "Sealed" | "Defaulted" | "Cancelled";
export type Verdict = "COMPLETE" | "INCOMPLETE" | "UNVERIFIED";
export type CheckResult = "pass" | "fail" | "unverified";

export interface RawLog { address: Hex; topics: Hex[]; data: Hex; blockNumber: number; logIndex: number; transactionHash: Hex }
export interface LogQuery { address: Hex; topics: (Hex | null)[]; fromBlock: number; toBlock: number }

/** The only way the checker reads a chain, so tests and the web app can supply their own. */
export interface Source {
  name: string;
  chainId(): Promise<number>;
  blockNumber(): Promise<number>;
  getLogs(q: LogQuery): Promise<RawLog[]>;
  read(address: Hex, functionName: string, args?: unknown[], blockNumber?: number): Promise<unknown>;
}
export interface PublicResult { reconciled: boolean; responsiveCount: number; signaturesValid: boolean }
export type PublicDecrypt = (reconciled: Hex, responsiveCount: Hex) => Promise<PublicResult>;

export interface Terms { token: Hex; holder: Hex; examiner: Hex; threshold: string; fromBlock: number; deadline: number; termsHash: Hex }
export interface Position { block: number; logIndex: number }
export interface Transfer extends Position { handle: Hex; from: Hex; to: Hex; txHash: Hex }
export interface Registration { handle: Hex; producedHandle: Hex; direction: Direction }
export interface Refusal { handle: Hex; reason: string }
export interface RangeRecord { from: number; to: number; ok: boolean; logs: number; error?: string }

/** Everything read from outside. The verdict depends on this and nothing else. */
export interface Evidence {
  chainId: number; matter: Hex; factory: Hex; recognised: boolean;
  terms?: Terms; token?: { symbol: string; decimals: number }; status?: MatterStatus;
  toBlock?: number; seal?: Position & { txHash: Hex };
  transfers: Transfer[]; registrations: Registration[]; refusals: Refusal[]; registeredCount: number;
  openingHandle?: Hex;
  /** Balance handle at fromBlock - 1, or null when no source could serve that state. */
  openingOnChain?: Hex | null;
  coverage: { ranges: RangeRecord[]; crossCheck: CrossCheck };
  publicResult?: PublicResult | { error: string };
}
export interface CrossCheck { state: "not done" | "failed" | "agrees" | "disagrees"; source?: string; ranges: RangeRecord[]; onlyInOne: string[] }

export interface Check { id: string; title: string; result: CheckResult; detail: string }
export type TransferStatus = "Registered" | "Refused" | "Missing";
export interface TransferFinding extends Transfer { n: number; direction: Direction; registeredDirection?: Direction; status: TransferStatus; reason?: string }
export interface Findings {
  schema: 1; chainId: number; matter: Hex; factory: Hex; terms?: Terms; token?: { symbol: string; decimals: number }; status?: MatterStatus;
  scope?: { fromBlock: number; toBlock: number; sealTx?: Hex; sealLogIndex?: number };
  reconciled?: boolean; responsiveCount?: number;
  transfers: TransferFinding[]; unmatched: Hex[]; checks: Check[]; verdict: Verdict; limitations: string[];
}
export interface ExaminerView { rows: { n: number; status: "Produced" | "Withheld" | "Refused" | "Missing" | "Unknown"; amount?: string }[]; check: Check }
export interface Run { tool: string; version: string; ranAt: string; source: string; ranges: RangeRecord[]; crossCheck: CrossCheck }
export interface Report { verdict: Verdict; findings: Findings; findingsHash: Hex; examiner?: ExaminerView; run: Run; reportHash: Hex }
