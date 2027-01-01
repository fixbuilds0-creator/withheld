/**
 * Version 2 from start to finish: deploys MatterFactory, makes six synthetic transfers, runs six matters over them,
 * checks each one with the checker and opens the examiner's results.
 *   npm run v2:testnet  real transactions and decryption; saves after every transaction, so a rerun resumes
 *   npm run v2:fork     SIMULATED rehearsal on a local fork: no keys, no decryption, nothing deployed
 * The factory has no owner, so it does not matter which wallet deploys it.
 */
import { ethers as E } from "ethers";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { custom } from "viem";
import { network } from "hardhat";
import { DEFAULT_RPC, SECOND_RPC, buildReport, clientFor, collect, evaluate, examinerView, hostOf, reasonHash, relayerDecrypt, renderHtml, rpcSource, splitRecipients, type Findings, type Hex, type Opened } from "../../checker/src/index.ts";
import { ACL, ACL_ABI, ERC20_ABI, TOKEN_ABI, USD, counterparty, fhevmClient, officialToken } from "./lib.ts";

const conn: any = await network.create();
const { ethers } = conn; const { provider } = ethers; const live = conn.networkConfig.type === "http";
if (Number((await provider.getNetwork()).chainId) !== 97) throw new Error("Wrong network: chain 97 only.");
const mode = live ? "chain 97, real transactions" : "SIMULATED: local fork of chain 97"; const DIR = "../evidence/phase5";
const read = (f: string, fresh: any) => (live && existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : fresh); const write = (f: string, v: unknown) => writeFileSync(f, JSON.stringify(v, null, 2) + "\n");
const DEPLOYMENT = "deployments/97.json"; const FILE = `${DIR}/${live ? "matters-testnet" : "rehearsal-fork"}.json`; mkdirSync(DIR, { recursive: true });
let deployed: any = read(DEPLOYMENT, {}); if (deployed.version !== 2) deployed = { chainId: 97, version: 2, tx: {} };
const out: any = read(FILE, { mode, chainId: 97, tx: {}, matters: {} });
const save = () => { write(FILE, out); if (live) write(DEPLOYMENT, deployed); };
const [holder, examiner] = await ethers.getSigners();
console.log(`Mode: ${mode}\nHolder ${holder.address}\nExaminer ${examiner.address}`);
// Gas each wallet used in rehearsal-fork.json, plus about half again.
const gasPrice = (await provider.getFeeData()).gasPrice ?? 100_000_000n;
for (const [n, s, gas] of [["holder", holder, 21_000_000n], ["examiner", examiner, 18_000_000n]] as const) {
  const b = await provider.getBalance(s.address); console.log(`  ${n} balance ${E.formatEther(b)} tBNB`);
  if (live && !Object.keys(out.matters).length && b < gas * gasPrice) throw new Error(`The ${n} wallet needs at least ${E.formatEther(gas * gasPrice)} tBNB. Use a faucet, then run this again.`);
}
async function step(tx: Record<string, any>, name: string, send: () => Promise<any>) {
  if (!tx[name]) { tx[name] = { hash: (await send()).hash }; save(); }
  const rc = await provider.waitForTransaction(tx[name].hash, 1, 120_000);
  if (!rc || rc.status !== 1) throw new Error(`${name} failed: ${tx[name].hash}`);
  tx[name] = { hash: rc.hash, block: rc.blockNumber, gas: rc.gasUsed.toString() }; save();
  console.log(`  ${name.padEnd(10)} gas ${String(rc.gasUsed).padStart(8)}  ${rc.hash}`); return rc;
}

console.log("\nFactory");
const Factory = await ethers.getContractFactory("MatterFactory", examiner);
const made = await step(deployed.tx, "factory", async () => (await Factory.deploy()).deploymentTransaction());
deployed.factory = made.contractAddress; deployed.factoryBlock = made.blockNumber; out.factory = made.contractAddress; save();
const factory: any = Factory.attach(deployed.factory);

console.log("\nSix synthetic transfers");
const START = 60_000n * USD; const SPLIT = counterparty("supplier-c");
const PAY: [string, string, bigint][] = [["out1", counterparty("supplier-b"), 12_000n], ["out2", SPLIT, 9_000n], ["out3", SPLIT, 9_500n], ["out4", SPLIT, 9_900n], ["out5", counterparty("supplier-a"), 900n]];
const tokenAddress = await officialToken(provider); const token = new E.Contract(tokenAddress, TOKEN_ABI, holder); const underlying = new E.Contract(await token.underlying(), ERC20_ABI, holder); const acl = new E.Contract(ACL, ACL_ABI, holder);
const todo = PAY.filter(([name]) => !out.tx[name]); let enc: any; // encrypted before anything is sent, so a network problem here costs nothing
if (todo.length) enc = await fhevmClient(live ? provider : new E.JsonRpcProvider(DEFAULT_RPC, 97, { staticNetwork: true })).encryptValues({ values: todo.map(([, , v]) => ({ type: "uint64", value: v * USD })), contractAddress: tokenAddress, userAddress: holder.address } as any);
await step(out.tx, "mint", () => underlying.mint(holder.address, START)); await step(out.tx, "approve", () => underlying.approve(tokenAddress, START));
const receipts = [await step(out.tx, "in", () => token.wrap(holder.address, START))];
for (const [name, to] of PAY) receipts.push(await step(out.tx, name, () => { const x = enc.encryptedValues[todo.findIndex(([n]) => n === name)]; return token.confidentialTransfer(to, typeof x === "string" ? x : x.bytes32Hex, enc.inputProof); }));
const fromBlock = receipts[0].blockNumber; const me = holder.address;
const items = receipts.map((rc: any) => { const { from, to, amount } = rc.logs.filter((l: any) => l.address === tokenAddress).map((l: any) => token.interface.parseLog(l)).find((e: any) => e?.name === "ConfidentialTransfer" && (e.args.from === me || e.args.to === me)).args; return { amount, counterparty: to === me ? from : to, direction: to === me ? 0 : 1 }; });
const opening = await token.confidentialBalanceOf(me, { blockTag: fromBlock - 1 }); const closing = await token.confidentialBalanceOf(me);

const terms = (ask: string) => `SYNTHETIC TERMS - TEST DATA ONLY\n${ask}\n`;
const REASON = { text: "Synthetic example: claimed as privileged", salt: E.id("withheld:synthetic:salt") as Hex }; // public only because the data is synthetic
type Kind = { ask: number; threshold: bigint; subject?: string; skip?: number; refuse?: number; expected: string; fails: string; opened: string; terms: string };
const ON = "Transfers of 10,000 or more are produced. Smaller payments to one recipient are totalled, and the total is produced if it reaches 10,000.";
const KINDS: Record<string, Kind> = {
  split: { ask: 0, threshold: 10_000n, expected: "COMPLETE", fails: "", opened: "60000,12000,0,0,0,0; split 28400", terms: ON },
  omission: { ask: 0, threshold: 10_000n, skip: 3, expected: "INCOMPLETE", fails: "missing:fail,reconciled:fail", opened: "60000,12000,0,0,0; split 18900", terms: ON },
  refusal: { ask: 0, threshold: 10_000n, skip: 1, refuse: 1, expected: "INCOMPLETE", fails: "refusals:fail,reconciled:fail", opened: "60000,0,0,0,0; split 28400", terms: ON },
  "paid-to": { ask: 2, threshold: 25_000n, subject: SPLIT, expected: "COMPLETE", fails: "", opened: "yes", terms: "Did payments to supplier C add up to 25,000 or more? Yes or no." },
  "paid-out": { ask: 1, threshold: 50_000n, expected: "COMPLETE", fails: "", opened: "no", terms: "Did everything paid out add up to 50,000 or more? Yes or no." },
  balance: { ask: 3, threshold: 10_000n, expected: "COMPLETE", fails: "", opened: "yes", terms: "Does the wallet hold 10,000 or more when this is sealed? Yes or no." },
};
for (const [name, k] of Object.entries(KINDS)) {
  const m = (out.matters[name] ??= { expected: k.expected, terms: terms(k.terms), tx: {} }); console.log(`\n${name}`);
  const deadline = (await provider.getBlock("latest"))!.timestamp + 14 * 86_400;
  const rc = await step(m.tx, "create", () => factory.createMatter({ token: tokenAddress, holder: me, ask: k.ask, subject: k.subject ?? E.ZeroAddress, threshold: k.threshold * USD, fromBlock, deadline, termsHash: E.id(m.terms) }));
  m.address = rc.logs.map((l: any) => factory.interface.parseLog(l)).find((e: any) => e?.name === "MatterCreated").args.matter; save();
  const matter: any = await ethers.getContractAt("Matter", m.address, holder); const chosen = k.ask === 3 ? [] : items.filter((_: any, i: number) => i !== k.skip); const open = k.ask === 3 ? E.ZeroHash : opening;
  const need = [...new Set([...chosen.map((x: any) => x.amount), closing, ...(open === E.ZeroHash ? [] : [open])])];
  await step(m.tx, "grant", () => acl.multicall(need.map((h) => acl.interface.encodeFunctionData("allow", [h, m.address]))));
  await step(m.tx, "accept", () => matter.accept(open)); if (chosen.length) await step(m.tx, "register", () => matter.register(chosen));
  if (k.refuse !== undefined) await step(m.tx, "refuse", () => matter.refuse(items[k.refuse!].amount, reasonHash(REASON)));
  await step(m.tx, "seal", () => matter.seal()); if (k.ask === 0) await step(m.tx, "total", () => matter.connect(examiner).totalSplits([SPLIT]));
}

console.log("\nChecking");
const main = clientFor(live ? DEFAULT_RPC : (custom(conn.provider) as any)); const source = rpcSource(main, live ? hostOf(DEFAULT_RPC) : "local fork"); const second = live ? rpcSource(clientFor(SECOND_RPC), hostOf(SECOND_RPC)) : undefined;
const decrypt = live ? relayerDecrypt(main) : async () => { throw new Error("Decryption is not possible on a fork."); };
const failing = (f: Findings) => f.checks.filter((c) => c.result !== "pass").map((c) => `${c.id}:${c.result}`).join();
const fhevm: any = live ? fhevmClient(provider) : undefined; const keys = live ? { transportKeyPair: await fhevm.generateTransportKeyPair() } : undefined;
const signedPermit = live ? await fhevm.signDecryptionPermit({ contractAddresses: Object.values<any>(out.matters).map((m) => m.address), startTimestamp: Math.floor(Date.now() / 1000) - 60, durationSeconds: 86_400, signerAddress: examiner.address, signer: examiner, ...keys }) : undefined;
let ok = true;
for (const [name, k] of Object.entries(KINDS)) {
  const m = out.matters[name]; let ev!: Awaited<ReturnType<typeof collect>>, f!: Findings; const want = live || k.ask === 3 ? k.fails : k.fails.replace(/,?reconciled:fail/, "") + (k.fails ? "," : "") + "reconciled:unverified";
  for (let i = 0; i < (live ? 4 : 1); i++) { // a node or the relayer may lag a few seconds behind the seal
    if (i) await new Promise((r) => setTimeout(r, 8_000));
    ev = await collect({ matter: m.address, factory: deployed.factory, source, second, decrypt }); f = evaluate(ev); if (failing(f) === want) break;
  }
  let good = failing(f) === want && (!live || f.verdict === k.expected); const report = buildReport(f, ev, source.name);
  Object.assign(m, { verdict: f.verdict, notPassed: failing(f), findingsHash: report.findingsHash });
  if (live) {
    const matter: any = await ethers.getContractAt("Matter", m.address, provider); const open = async (handles: string[]) => ((await fhevm.decryptValues({ encryptedValues: handles, contractAddress: m.address, signedPermit, ...keys })) as any[]).map((x) => x.value);
    const opened: Opened = {}; let text: string;
    if (k.ask === 0) {
      const values = await open(ev.registrations.map((r) => r.producedHandle)); opened.amounts = Object.fromEntries(ev.registrations.map((r, i) => [r.handle, String(values[i])]));
      const to = splitRecipients(f).map((s) => s.recipient); const totals = await open(await Promise.all(to.map((a) => matter.splitTotal(a)))); opened.totals = Object.fromEntries(to.map((a, i) => [a, String(totals[i])]));
      if (k.refuse !== undefined) opened.reasons = { [items[k.refuse].amount]: REASON }; text = `${values.map((v) => BigInt(v) / USD).join()}; split ${totals.map((v) => BigInt(v) / USD).join()}`;
    } else { opened.answer = (await open([await matter.answer()]))[0] === true; text = opened.answer ? "yes" : "no"; }
    good &&= text === k.opened && examinerView(f, opened).check.result === "pass"; m.examinerSees = text;
    mkdirSync(`${DIR}/${name}`, { recursive: true }); write(`${DIR}/${name}/report.json`, report); writeFileSync(`${DIR}/${name}/report.html`, renderHtml(report));
    write(`${DIR}/${name}/opened.json`, { note: "Synthetic data. What a real examiner opens is for the examiner only.", matter: m.address, ...opened });
  }
  ok &&= good; save(); console.log(`  ${name.padEnd(9)} ${m.address}  ${f.verdict}  ${failing(f) || "every check passed"}${m.examinerSees ? `  examiner sees ${m.examinerSees}` : ""}  ${good ? "as expected" : "NOT AS EXPECTED"}`);
}
const gasOf = (names: string[]) => [deployed.tx, out.tx, ...Object.values<any>(out.matters).map((m) => m.tx)].flatMap((t) => Object.entries<any>(t)).filter(([n]) => names.includes(n)).reduce((s, [, t]) => s + BigInt(t.gas), 0n).toString();
out.gas = { examiner: gasOf(["factory", "create", "total"]), holder: gasOf(["mint", "approve", "in", ...PAY.map(([n]) => n), "grant", "accept", "register", "refuse", "seal"]) };
out.ranAt = new Date().toISOString(); out.result = ok ? (live ? "PASS" : "Rehearsal passed. The balance test and decryption were NOT tested.") : "FAIL"; save();
console.log(`\nGas: examiner ${out.gas.examiner}, holder ${out.gas.holder}\nSix matters: ${out.result}`);
process.exit(ok ? 0 : 1);
