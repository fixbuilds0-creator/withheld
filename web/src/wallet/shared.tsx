import { useCallback, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useZamaSDK } from "@zama-fhe/react-sdk";
import { ABI, type Hex, type Reason } from "@checker";
import { keccak256, stringToBytes, toHex, type TransactionReceipt } from "viem";
import { bscTestnet } from "viem/chains";
import { useConnect, useConnection, useConnectors, useDisconnect, useSwitchChain, useWriteContract } from "wagmi";
import { CHAIN_ID, FACTORY, VERSION1, check, client } from "../check.ts";
import { Panel } from "../brand.tsx";
import { Link } from "../router.tsx";
import { Elapsed, Notice, Ref } from "../ui.tsx";
import { plain } from "./errors.ts";
import { ACL, ACL_ABI, FACTORY_ABI } from "./setup.ts";

export function ConnectBar({ head, tone, slim, children }: { head: ReactNode; slim?: boolean; tone: "yellow" | "pink"; children: (account: Hex) => ReactNode }) {
  const { address, isConnected, chainId } = useConnection(); const connectors = useConnectors();
  const connect = useConnect(); const disconnect = useDisconnect(); const change = useSwitchChain();
  const error = connect.error ?? change.error;
  // Named wallets announce themselves. The generic entry is only useful when none does.
  const named = connectors.filter((c) => c.id !== "injected"); const list = named.length ? named : connectors;
  const present = named.length > 0 || typeof (globalThis as any).ethereum !== "undefined";
  if (!isConnected || !address) return <Panel tone={tone}>{head}<h2>Connect a wallet</h2>
    {present ? <><p className="measure">Use a wallet that has only ever held test funds. Connecting shows this page your address and nothing else.</p><p className="actions">{list.map((c) => <button key={c.uid} disabled={connect.isPending} onClick={() => connect.mutate({ connector: c })}>{c.id === "injected" ? "Browser wallet" : c.name}</button>)}</p></>
      : <p className="measure">No wallet was found in this browser. Install a wallet extension such as MetaMask and reload. You do not need one to <Link to="/verify">verify a matter</Link>.</p>}
    {error && <Notice kind="warn">{plain(error)}</Notice>}</Panel>;
  return <><Panel tone={tone} slim={slim}>{head}<p className="account">Connected as <Ref kind="address" value={address} /> <button className="quiet" onClick={() => disconnect.mutate({})}>Disconnect</button></p></Panel>
    {chainId !== CHAIN_ID ? <Notice kind="warn" title="Wrong network"><p>This page only works on BNB Smart Chain testnet.</p><button disabled={change.isPending} onClick={() => change.mutate({ chainId: bscTestnet.id })}>Switch network</button>{error && <p>{plain(error)}</p>}</Notice> : children(address)}</>;
}

type Phase = "check" | "wallet" | "chain";
const PHASE: Record<Phase, string> = { check: "Checking the transaction", wallet: "Waiting for you to confirm in your wallet", chain: "Waiting for the network to confirm" };
export function useSend() {
  const { address } = useConnection(); const write = useWriteContract(); const cache = useQueryClient();
  const [busy, setBusy] = useState<{ label: string; phase: Phase; hash?: Hex }>(); const [error, setError] = useState<string>();
  const send = useCallback(async (label: string, req: { address: Hex; abi: any; functionName: string; args?: readonly unknown[] }): Promise<TransactionReceipt | undefined> => {
    setError(undefined); setBusy({ label, phase: "check" });
    try {
      await client.simulateContract({ ...req, account: address } as any); // a refusal shows here, before the wallet opens and before any fee
      setBusy({ label, phase: "wallet" });
      const hash = await write.mutateAsync({ ...req, chainId: CHAIN_ID } as any);
      setBusy({ label, phase: "chain", hash });
      const receipt = await client.waitForTransactionReceipt({ hash, confirmations: 3, timeout: 120_000 });
      if (receipt.status !== "success") throw new Error("reverted");
      return receipt;
    } catch (e) { console.warn(label, e); setError(plain(e)); return undefined; }
    finally { await cache.invalidateQueries({ queryKey: ["matter"] }); await cache.invalidateQueries({ queryKey: ["mine"] }); setBusy(undefined); }
  }, [address, cache, write]);
  const status = <div aria-live="polite">{busy && <Elapsed key={busy.phase}>{busy.label}. {PHASE[busy.phase]}{busy.hash && <> <Ref kind="tx" value={busy.hash} /></>}.</Elapsed>}{error && <Notice kind="warn">{error}</Notice>}</div>;
  return { send, busy: !!busy, status };
}

/** Decrypts with one signature per set of contracts. Values stay in this component. */
export function useReveal() {
  const sdk = useZamaSDK(); const [values, setValues] = useState<Record<string, string>>({}); const [busy, setBusy] = useState(false); const [error, setError] = useState<string>();
  const reveal = async (items: { handle: Hex; contract: Hex }[], permits: Hex[]) => {
    setBusy(true); setError(undefined);
    try {
      await sdk.permits.grantPermit(permits);
      const r = await sdk.decryption.decryptValues(items.map((x) => ({ encryptedValue: x.handle, contractAddress: x.contract })));
      const next = Object.fromEntries(Object.entries(r).map(([h, v]) => [h.toLowerCase(), String(v)])); setValues((o) => ({ ...o, ...next }));
    } catch (e) { console.warn("Decrypting", e); setError(plain(e)); } finally { setBusy(false); }
  };
  const status = <div aria-live="polite">{busy && <Elapsed>Sign in your wallet, then wait while Zama's network decrypts. The signature costs nothing.</Elapsed>}{error && <Notice kind="warn">{error}</Notice>}</div>;
  return { values, reveal, busy, status };
}

export function useMatter(matter: Hex) {
  return useQuery({ queryKey: ["matter", matter], refetchInterval: (q) => (["Proposed", "Open"].includes(q.state.data?.findings.status ?? "") ? 20_000 : false), queryFn: async () => {
    const c = await check(matter, { full: false }); const { ev } = c;
    if (!ev.recognised) return { ...c, granted: new Set<string>(), closing: "0x" as Hex };
    const closing = (await client.readContract({ address: ev.terms!.token, abi: ABI, functionName: "confidentialBalanceOf", args: [ev.terms!.holder] })) as Hex;
    const handles = [...new Set([...ev.transfers.map((t) => t.handle), closing, ...(ev.openingOnChain ? [ev.openingOnChain] : [])])].filter((h) => !/^0x0*$/.test(h));
    const granted = new Set<string>();
    if (ev.status === "Proposed" || ev.status === "Open") for (let i = 0; i < handles.length; i += 10)
      await Promise.all(handles.slice(i, i + 10).map(async (h) => { if (await client.readContract({ address: ACL, abi: ACL_ABI, functionName: "persistAllowed", args: [h, matter] })) granted.add(h.toLowerCase()); }));
    return { ...c, granted, closing };
  } });
}
export const NotGenuine = () => <Notice kind="warn" title="This is not a Withheld matter">The Withheld factory did not create this contract. Do not grant it access to anything.</Notice>;

/** Made by the first version. Its contract has other functions, so these pages cannot act on it, but anyone can still check it. */
export const Earlier = ({ matter }: { matter: Hex }) => <Notice title="This matter uses version 1">It can still be checked in full. <Link to={`/verify/${matter}`}>Open the public check</Link></Notice>;
/** Oldest first, from both versions. */
export async function mattersOf(role: "holder" | "examiner", account: Hex) {
  const lists = await Promise.all([VERSION1, FACTORY].map((address) => client.readContract({ address, abi: FACTORY_ABI, functionName: role === "holder" ? "mattersForHolder" : "mattersByExaminer", args: [account] })));
  return lists.flatMap((l, i) => l.map((m) => ({ m, old: i === 0 })));
}

const STATUS = ["Proposed", "Open", "Sealed", "Defaulted", "Cancelled"];
export function Mine({ role, account }: { role: "holder" | "examiner"; account: Hex }) {
  const q = useQuery({ queryKey: ["mine", role, account], queryFn: async () => {
    const list = await mattersOf(role, account);
    return Promise.all(list.reverse().slice(0, 25).map(async ({ m, old }) => ({ m, old, status: STATUS[Number(await client.readContract({ address: m, abi: ABI, functionName: "status" }))]! })));
  } });
  return <section><h2>Your matters</h2>{q.isPending ? <p>Loading</p> : q.isError ? <Notice kind="warn">Your matters could not be loaded. <button className="quiet" onClick={() => q.refetch()}>Try again</button></Notice>
    : q.data.length === 0 ? <p>{role === "holder" ? "Nobody has proposed a matter to this wallet." : "This wallet has not proposed a matter."}</p>
    : <div className="scroll"><table className="ledger"><thead><tr><th scope="col">Matter</th><th scope="col">Status</th></tr></thead><tbody>{q.data.map(({ m, old, status }) => <tr key={m}><td><Link className="ref" to={old ? `/verify/${m}` : `/${role}/${m}`}>{m}</Link></td><td>{status}{old && ", version 1"}</td></tr>)}</tbody></table></div>}</section>;
}

// The written terms travel in the part of the link after #, which browsers do not send to any server.
export const hashTerms = (t: string) => keccak256(stringToBytes(t.replace(/\r\n?/g, "\n")));
export const termsFragment = (t: string) => `#terms=${encodeURIComponent(t.replace(/\r\n?/g, "\n"))}`;
export function readFragment() { try { return decodeURIComponent(location.hash.match(/^#terms=(.*)$/s)?.[1] ?? ""); } catch { return ""; } }
export function WrittenTerms({ hash, onMatch }: { hash: Hex; onMatch?: (text: string) => void }) {
  const [text, setText] = useState(readFragment); const ok = !!text && hashTerms(text) === hash;
  if (ok) return <figure className="sheet"><figcaption>Written terms. They match the hash recorded on chain.</figcaption><pre>{text}</pre></figure>;
  return <div className="field"><label htmlFor="terms">Written terms</label><p className="fine">Paste the terms the examiner sent you, to confirm they are the ones recorded on chain.</p>
    <textarea id="terms" rows={4} value={text} aria-invalid={!!text} onChange={(e) => { setText(e.target.value); if (hashTerms(e.target.value) === hash) onMatch?.(e.target.value); }} />
    {text && <p className="bad">This text does not match the hash recorded on chain. Every space and line break counts.</p>}</div>;
}

// Refusal reasons travel the same way. Only a salted hash goes on chain, so a short reason cannot be guessed from it.
type Reasons = Record<string, Reason>;
export const newSalt = (): Hex => toHex(crypto.getRandomValues(new Uint8Array(32)));
export const reasonsFragment = (r: Reasons) => `#reasons=${encodeURIComponent(JSON.stringify(r))}`;
export function readReasons(): Reasons {
  try {
    const r = JSON.parse(decodeURIComponent(location.hash.match(/^#reasons=(.*)$/s)?.[1] ?? "{}"));
    return Object.fromEntries(Object.entries<any>(r).filter(([, x]) => typeof x?.text === "string" && /^0x[0-9a-f]{64}$/i.test(x.salt)).map(([h, x]) => [h.toLowerCase(), { text: x.text.slice(0, 500), salt: x.salt }]));
  } catch { return {}; }
}
