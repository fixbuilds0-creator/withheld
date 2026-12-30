import { DEFAULT_RPC, DEPLOYMENTS, SECOND_RPC, clientFor, collect, evaluate, hostOf, relayerDecrypt, rpcSource, type Evidence, type Findings, type Hex } from "@checker";

export const CHAIN_ID = 97;
export const FACTORY = DEPLOYMENTS[CHAIN_ID]!.factory;
/** Development only: VITE_FORK_RPC points at a local fork. Production builds drop this branch. */
export const FORK: string | undefined = import.meta.env.DEV ? import.meta.env.VITE_FORK_RPC : undefined;
export const RPC = FORK ?? DEFAULT_RPC;
export const client = clientFor(RPC);
export const SOURCE_NAME = hostOf(RPC);
const main = rpcSource(client, SOURCE_NAME);
const second = rpcSource(clientFor(SECOND_RPC), hostOf(SECOND_RPC));

export interface Checked { ev: Evidence; findings: Findings; ranAt: string }
/** The same code path as `withheld verify`, run in this browser. */
export async function check(matter: Hex, o: { full: boolean; onProgress?: (t: string) => void }): Promise<Checked> {
  const chain = await main.chainId();
  if (chain !== CHAIN_ID) throw new Error(`The log source is on chain ${chain}, not ${CHAIN_ID}.`);
  const ev = await collect({ matter, factory: FACTORY, source: main, second: o.full ? second : undefined, decrypt: relayerDecrypt(client), onProgress: o.onProgress });
  return { ev, findings: evaluate(ev), ranAt: new Date().toISOString() };
}
