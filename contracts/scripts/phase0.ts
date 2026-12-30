/**
 * Phase 0: the worked example from the README against the official cUSDCMock.
 *   --network bscTestnet  real transactions and real decryption
 *   --network bscFork     rehearsal on a local fork; no decryption is possible there
 * Progress is saved after every transaction is sent, so a rerun continues where it stopped.
 */
import { ethers as E } from "ethers";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { network } from "hardhat";
import { ACL, ACL_ABI, ERC20_ABI, KMS, KMS_ABI, TOKEN_ABI, USD, counterparty, fhevmClient, officialToken } from "./lib.ts";

const conn: any = await network.create();
const { ethers } = conn;
const live = conn.networkConfig.type === "http";
const mode = live ? "chain 97, real transactions" : "SIMULATED: local fork of chain 97";
const DIR = resolve(process.env.WITHHELD_EVIDENCE ?? "../evidence/phase0");
mkdirSync(DIR, { recursive: true });
const STATE = join(DIR, "state-testnet.json");
const state: { tx: Record<string, string>; matter?: string; enc?: { handles: string[]; proof: string } } =
  live && existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : { tx: {} };
const save = () => { if (live) writeFileSync(STATE, JSON.stringify(state, null, 2)); };

const provider = ethers.provider;
if (Number((await provider.getNetwork()).chainId) !== 97) throw new Error("Wrong network: this script only runs against chain 97.");
const [holder, examiner] = await ethers.getSigners();
if (holder.address === examiner.address) throw new Error("Holder and examiner must be two different wallets.");
console.log(`Mode: ${mode}\nHolder ${holder.address}\nExaminer ${examiner.address}`);
// Gas used by each wallet in evidence/phase0/rehearsal-fork.json, plus about half again. Not checked on a resumed run.
const gasPrice = (await provider.getFeeData()).gasPrice ?? 100_000_000n;
for (const [n, s, gas] of [["holder", holder, 7_500_000n], ["examiner", examiner, 2_000_000n]] as const) {
  const b = await provider.getBalance(s.address);
  console.log(`  ${n} balance ${E.formatEther(b)} tBNB`);
  if (!Object.keys(state.tx).length && b < gas * gasPrice) throw new Error(`The ${n} wallet needs at least ${E.formatEther(gas * gasPrice)} tBNB. Use a faucet, then rerun.`);
}

const steps: { step: string; hash: string; block: number; gas: string; seconds: number }[] = [];
async function step(name: string, send: () => Promise<any>) {
  const t = Date.now();
  if (!state.tx[name]) { state.tx[name] = (await send()).hash; save(); }
  const rc = await provider.waitForTransaction(state.tx[name], 1, 120_000);
  if (!rc || rc.status !== 1) throw new Error(`${name} failed: ${state.tx[name]}`);
  steps.push({ step: name, hash: rc.hash, block: rc.blockNumber, gas: rc.gasUsed.toString(), seconds: (Date.now() - t) / 1000 });
  console.log(`  ${name.padEnd(12)} gas ${String(rc.gasUsed).padStart(9)}  block ${rc.blockNumber}  ${rc.hash}`);
  return rc;
}

const T = 10_000n * USD;
const START = 50_000n * USD;
const OUT: [string, bigint][] = [["supplier-a", 900n], ["supplier-b", 12_000n], ["supplier-a", 9_999n], ["supplier-b", 10_000n]];

const tokenAddress = await officialToken(provider);
const token = new E.Contract(tokenAddress, TOKEN_ABI, holder);
const underlying = new E.Contract(await token.underlying(), ERC20_ABI, holder);
const acl = new E.Contract(ACL, ACL_ABI, holder);
const fhevm = fhevmClient(live ? provider : new E.JsonRpcProvider("https://bsc-testnet-rpc.publicnode.com", 97, { staticNetwork: true }));
console.log(`Token ${tokenAddress} (cUSDCMock, from the wrappers registry)`);
if (!state.tx.wrap && (await token.confidentialBalanceOf(holder.address)) !== E.ZeroHash)
  throw new Error("The holder wallet has held cUSDCMock before. This example needs a new wallet.");

await step("mint", () => underlying.mint(holder.address, START));
await step("approve", () => underlying.approve(tokenAddress, START));
const wrap = await step("wrap", () => token.wrap(holder.address, START));

const timing: Record<string, number> = {};
if (!state.enc) {
  const t = Date.now();
  const r = await fhevm.encryptValues({ values: OUT.map(([, v]) => ({ type: "uint64", value: v * USD })), contractAddress: tokenAddress, userAddress: holder.address });
  timing.encryptFourAmountsSeconds = (Date.now() - t) / 1000;
  state.enc = { handles: r.encryptedValues.map((x: any) => (typeof x === "string" ? x : x.bytes32Hex)), proof: r.inputProof };
  save();
}
let last = wrap;
for (const [i, [to]] of OUT.entries())
  last = await step(`transfer ${i + 1}`, () => token.confidentialTransfer(counterparty(to), state.enc!.handles[i], state.enc!.proof));

const termsHash = E.keccak256(E.toUtf8Bytes(readFileSync(resolve("../evidence/phase0/terms.txt"), "utf8").replace(/\r/g, "")));
const factory = await ethers.getContractFactory("Phase0Matter", examiner);
const deployed = await step("deploy", async () => (await factory.deploy(tokenAddress, holder.address, T, wrap.blockNumber, termsHash)).deploymentTransaction());
const address = deployed.contractAddress!;
state.matter = address; save();
const matter = factory.attach(address).connect(holder) as any;
await step("accept", () => matter.accept(E.ZeroHash));

const raw: any[] = [];
for (let from = wrap.blockNumber; from <= last.blockNumber; from += 5_000)
  raw.push(...(await provider.getLogs({ address: tokenAddress, topics: [E.id("ConfidentialTransfer(address,address,bytes32)")], fromBlock: from, toBlock: Math.min(from + 4_999, last.blockNumber) })));
const transfers = raw.map((l) => ({ l, a: token.interface.parseLog(l)!.args })).filter(({ a }) => a.from === holder.address || a.to === holder.address)
  .map(({ l, a }) => ({ handle: a.amount as string, direction: a.from === a.to ? 2 : a.to === holder.address ? 0 : 1, hash: l.transactionHash, logIndex: l.index }));
if (transfers.length !== 5) throw new Error(`Expected 5 transfers in the logs, found ${transfers.length}.`);

const closing = await token.confidentialBalanceOf(holder.address);
await step("grant", () => acl.multicall([...transfers.map((t) => t.handle), closing].map((h) => acl.interface.encodeFunctionData("allow", [h, address]))));
await step("register", () => matter.register(transfers.map((t) => ({ amount: t.handle, direction: t.direction }))));
await step("seal", () => matter.seal());

const result: any = {
  mode, chainId: 97, ranAt: new Date().toISOString(), token: tokenAddress, matter: address, holder: holder.address, examiner: examiner.address,
  threshold: T.toString(), fromBlock: wrap.blockNumber, termsHash, transfers, steps, timing,
  totalGas: steps.reduce((s, x) => s + BigInt(x.gas), 0n).toString(),
};

if (live) {
  const count = await matter.responsiveCount();
  const reconciled = await matter.reconciled();
  let t = Date.now();
  const pub = await fhevm.decryptPublicValuesWithSignatures({ encryptedValues: [reconciled, count] });
  timing.publicDecryptionSeconds = (Date.now() - t) / 1000;
  const args = pub.checkSignaturesArgs;
  const kms = new E.Contract(KMS, KMS_ABI, provider);
  const signaturesValid = await kms.verifyDecryptionEIP712KMSSignatures.staticCall(args.handlesList, args.abiEncodedCleartexts, args.decryptionProof);

  const transportKeyPair = await fhevm.generateTransportKeyPair();
  const signedPermit = await fhevm.signDecryptionPermit({
    contractAddresses: [address], startTimestamp: Math.floor(Date.now() / 1000) - 60, durationSeconds: 86_400,
    signerAddress: examiner.address, signer: examiner, transportKeyPair,
  });
  const producedHandles: string[] = [];
  for (const x of transfers) producedHandles.push(await matter.produced(x.handle));
  t = Date.now();
  const seen = (await fhevm.decryptValues({ encryptedValues: producedHandles, contractAddress: address, transportKeyPair, signedPermit })).map((v: any) => BigInt(v.value));
  timing.examinerDecryptionSeconds = (Date.now() - t) / 1000;
  const examinerHasOriginal: boolean[] = [];
  for (const x of transfers) examinerHasOriginal.push(await acl.persistAllowed(x.handle, examiner.address));

  result.publicResult = { reconciled: pub.clearValues[0].value, responsiveCount: String(pub.clearValues[1].value), signaturesValid };
  result.examinerSees = seen.map((v) => (v / USD).toString());
  result.examinerHasOriginal = examinerHasOriginal;
  const ok = signaturesValid && pub.clearValues[0].value === true && Number(pub.clearValues[1].value) === 3 &&
    result.examinerSees.join() === "50000,0,12000,0,10000" && !examinerHasOriginal.includes(true);
  result.gate = ok ? "PASS" : "FAIL";
  console.log(result.publicResult, "\nExaminer sees", result.examinerSees.join(", "), "\nPhase 0 gate:", result.gate);
  if (!ok) process.exitCode = 1;
} else {
  result.gate = "NOT TESTED: decryption needs real testnet transactions";
  console.log(result.gate);
}
writeFileSync(join(DIR, live ? "result-testnet.json" : "rehearsal-fork.json"), JSON.stringify(result, null, 2) + "\n");
console.log(`Total gas ${result.totalGas}. Saved to ${DIR}`);
process.exit();
