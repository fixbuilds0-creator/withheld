/**
 * Phase 2: three matters over the same five transfers from Phase 0, with three different productions.
 *   complete  every transfer is registered
 *   omission  one payment is left out and nothing is said about it
 *   refusal   the same payment is refused, with a reason
 *   --network bscTestnet  real transactions and decryption; saves after every transaction, so a rerun resumes
 *   --network bscFork     SIMULATED rehearsal: impersonates the two public addresses on a local fork, no keys and no decryption
 */
import { ethers as E } from "ethers";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { network } from "hardhat";
import { DEFAULT_RPC, SECOND_RPC, clientFor, collect, evaluate, hashOf, hostOf, relayerDecrypt, rpcSource, type Findings } from "../../checker/src/index.ts";
import { custom } from "viem";
import { ACL, ACL_ABI, TOKEN_ABI, USD, fhevmClient } from "./lib.ts";

const conn: any = await network.create();
const { ethers } = conn; const { provider } = ethers;
const live = conn.networkConfig.type === "http";
if (Number((await provider.getNetwork()).chainId) !== 97) throw new Error("Wrong network: chain 97 only.");
const mode = live ? "chain 97, real transactions" : "SIMULATED: local fork of chain 97";
const phase0 = JSON.parse(readFileSync("../evidence/phase0/result-testnet.json", "utf8"));
const deployment = JSON.parse(readFileSync("deployments/97.json", "utf8"));
const FILE = live ? "../evidence/phase2/matters-testnet.json" : "../evidence/phase2/rehearsal-fork.json";
const out: any = live && existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : { mode, chainId: 97, factory: deployment.factory, matters: {} };
const save = () => writeFileSync(FILE, JSON.stringify(out, null, 2) + "\n");

let holder: any, examiner: any;
if (live) [holder, examiner] = await ethers.getSigners();
else for (const a of [phase0.holder, phase0.examiner]) await conn.provider.request({ method: "hardhat_impersonateAccount", params: [a] });
if (!live) [holder, examiner] = [await ethers.getSigner(phase0.holder), await ethers.getSigner(phase0.examiner)];
if (holder.address !== phase0.holder || examiner.address !== phase0.examiner) throw new Error("These are not the two Phase 0 wallets.");
console.log(`Mode: ${mode}\nHolder ${holder.address}\nExaminer ${examiner.address}`);
// Gas each wallet used in evidence/phase2/rehearsal-fork.json, plus about half again.
const gasPrice = (await provider.getFeeData()).gasPrice ?? 100_000_000n;
for (const [n, s, gas] of [["holder", holder, 8_500_000n], ["examiner", examiner, 7_000_000n]] as const) {
  const b = await provider.getBalance(s.address); console.log(`  ${n} balance ${E.formatEther(b)} tBNB`);
  if (live && !Object.keys(out.matters).length && b < gas * gasPrice) throw new Error(`The ${n} wallet needs at least ${E.formatEther(gas * gasPrice)} tBNB.`);
}

const factory: any = await ethers.getContractAt("MatterFactory", deployment.factory, examiner);
const token = new E.Contract(phase0.token, TOKEN_ABI, holder);
const acl = new E.Contract(ACL, ACL_ABI, holder);
const termsHash = E.keccak256(E.toUtf8Bytes(readFileSync("../evidence/phase0/terms.txt", "utf8").replace(/\r/g, "")));
const items = phase0.transfers.map((t: any) => ({ amount: t.handle, direction: t.direction }));
const TARGET = 2; // the 12,000 payment, third in the list
const REASON = "Synthetic example: claimed as privileged";
const closing = await token.confidentialBalanceOf(holder.address);

const KINDS = { complete: "COMPLETE", omission: "INCOMPLETE", refusal: "INCOMPLETE" } as const;
for (const [kind, expected] of Object.entries(KINDS)) {
  const m = (out.matters[kind] ??= { expected, tx: {} });
  console.log(`\n${kind}`);
  const step = async (name: string, send: () => Promise<any>) => {
    if (!m.tx[name]) { m.tx[name] = { hash: (await send()).hash }; save(); }
    const rc = await provider.waitForTransaction(m.tx[name].hash, 1, 120_000);
    if (!rc || rc.status !== 1) throw new Error(`${kind} ${name} failed: ${m.tx[name].hash}`);
    m.tx[name] = { hash: rc.hash, block: rc.blockNumber, gas: rc.gasUsed.toString() }; save();
    console.log(`  ${name.padEnd(8)} gas ${String(rc.gasUsed).padStart(8)}  ${rc.hash}`);
    return rc;
  };
  const deadline = (await provider.getBlock("latest"))!.timestamp + 14 * 86_400;
  const rc = await step("create", () => factory.createMatter(phase0.token, holder.address, 10_000n * USD, phase0.fromBlock, deadline, termsHash));
  m.address = rc.logs.map((l: any) => factory.interface.parseLog(l)).find((e: any) => e?.name === "MatterCreated").args.matter; save();
  const matter: any = await ethers.getContractAt("Matter", m.address, holder);
  const chosen = kind === "complete" ? items : items.filter((_: any, i: number) => i !== TARGET);
  await step("accept", () => matter.accept(E.ZeroHash));
  await step("grant", () => acl.multicall([...chosen.map((x: any) => x.amount), closing].map((h) => acl.interface.encodeFunctionData("allow", [h, m.address]))));
  await step("register", () => matter.register(chosen));
  if (kind === "refusal") await step("refuse", () => matter.refuse(items[TARGET].amount, REASON));
  await step("seal", () => matter.seal());
}

console.log("\nChecking");
const main = clientFor(live ? DEFAULT_RPC : (custom(conn.provider) as any));
const second = live ? rpcSource(clientFor(SECOND_RPC), hostOf(SECOND_RPC)) : undefined;
const decrypt = live ? relayerDecrypt(main) : async () => { throw new Error("Decryption is not possible on a fork."); };
const describe = (f: Findings) => f.checks.filter((c) => c.result !== "pass").map((c) => `${c.id}:${c.result}`);
const want: Record<string, string> = live
  ? { complete: "", omission: "missing:fail,reconciled:fail", refusal: "refusals:fail,reconciled:fail" }
  : { complete: "reconciled:unverified", omission: "missing:fail,reconciled:unverified", refusal: "refusals:fail,reconciled:unverified" };
let ok = true;
for (const [kind, m] of Object.entries<any>(out.matters)) {
  let f!: Findings;
  for (let attempt = 0; attempt < (live ? 4 : 1); attempt++) { // a node or the relayer may lag a few seconds behind the seal
    if (attempt) await new Promise((r) => setTimeout(r, 8_000));
    f = evaluate(await collect({ matter: m.address, factory: deployment.factory, source: rpcSource(main, live ? hostOf(DEFAULT_RPC) : "local fork"), second, decrypt }));
    if (describe(f).join() === want[kind]) break;
  }
  const good = describe(f).join() === want[kind] && (!live || f.verdict === m.expected); ok &&= good;
  Object.assign(m, { verdict: f.verdict, notPassed: describe(f), findingsHash: hashOf(f) });
  console.log(`  ${kind.padEnd(8)} ${m.address}  ${f.verdict}  ${describe(f).join(", ") || "every check passed"}  ${good ? "as expected" : "NOT AS EXPECTED"}`);
}
if (live) {
  // Examiner view. The values are synthetic, so they are safe to publish as evidence.
  const fhevm = fhevmClient(provider); const transportKeyPair = await fhevm.generateTransportKeyPair();
  const addresses = Object.values<any>(out.matters).map((m) => m.address);
  const signedPermit = await fhevm.signDecryptionPermit({ contractAddresses: addresses, startTimestamp: Math.floor(Date.now() / 1000) - 60, durationSeconds: 86_400, signerAddress: examiner.address, signer: examiner, transportKeyPair });
  for (const [kind, m] of Object.entries<any>(out.matters)) {
    const matter: any = await ethers.getContractAt("Matter", m.address, provider);
    const handles = items.filter((_: any, i: number) => kind === "complete" || i !== TARGET).map((x: any) => x.amount as string);
    const produced = await Promise.all(handles.map((h: string) => matter.produced(h)));
    const values = await fhevm.decryptValues({ encryptedValues: produced, contractAddress: m.address, transportKeyPair, signedPermit });
    const amounts = Object.fromEntries(handles.map((h: string, i: number) => [h, String((values as any)[i].value)]));
    mkdirSync(resolve(`../evidence/phase2/${kind}`), { recursive: true });
    writeFileSync(`../evidence/phase2/${kind}/amounts.json`, JSON.stringify({ note: "Synthetic data. Real produced amounts are for the examiner only.", matter: m.address, amounts }, null, 2) + "\n");
    console.log(`  Examiner sees in ${kind}: ${Object.values(amounts).map((v) => BigInt(v) / USD).join(", ")}`);
  }
}
const gasOf = (names: string[]) => Object.values<any>(out.matters).flatMap((m) => Object.entries<any>(m.tx)).filter(([n]) => names.includes(n)).reduce((s, [, t]) => s + BigInt(t.gas), 0n).toString();
out.gas = { examiner: gasOf(["create"]), holder: gasOf(["accept", "grant", "register", "refuse", "seal"]) };
out.ranAt = new Date().toISOString(); out.result = ok ? (live ? "PASS" : "Rehearsal passed. The balance test and decryption were NOT tested.") : "FAIL"; save();
console.log(`\nGas: examiner ${out.gas.examiner}, holder ${out.gas.holder}\nThree matters: ${out.result}`);
process.exit(ok ? 0 : 1);
