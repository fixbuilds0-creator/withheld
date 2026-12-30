/**
 * Deploys MatterFactory, then proposes and cancels one matter to prove both calls on the target network.
 *   --network bscTestnet  real transactions; writes deployments/97.json
 *   --network bscFork     rehearsal on a local fork; writes nothing
 * The factory has no owner, so it does not matter which wallet deploys it.
 */
import { ethers as E } from "ethers";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { network } from "hardhat";
import { USD, officialToken } from "./lib.ts";

const conn: any = await network.create();
const { ethers } = conn;
const live = conn.networkConfig.type === "http";
if (Number((await ethers.provider.getNetwork()).chainId) !== 97) throw new Error("Wrong network: chain 97 only.");
console.log(live ? "Mode: chain 97, real transactions" : "Mode: SIMULATED, local fork of chain 97");
const FILE = "deployments/97.json";
const saved: any = live && existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : { chainId: 97, tx: {} };
const save = () => { if (live) { mkdirSync("deployments", { recursive: true }); writeFileSync(FILE, JSON.stringify(saved, null, 2) + "\n"); } };
const [holder, examiner] = await ethers.getSigners();
console.log(`Deployer and examiner ${examiner.address}, ${E.formatEther(await ethers.provider.getBalance(examiner.address))} tBNB`);

async function step(name: string, send: () => Promise<any>) {
  if (!saved.tx[name]) { const t = await send(); saved.tx[name] = { hash: t.hash }; save(); }
  const rc = await ethers.provider.waitForTransaction(saved.tx[name].hash, 1, 120_000);
  if (!rc || rc.status !== 1) throw new Error(`${name} failed: ${saved.tx[name].hash}`);
  saved.tx[name] = { hash: rc.hash, block: rc.blockNumber, gas: rc.gasUsed.toString() }; save();
  console.log(`  ${name.padEnd(8)} gas ${String(rc.gasUsed).padStart(8)}  ${rc.hash}`);
  return rc;
}
const Factory = await ethers.getContractFactory("MatterFactory", examiner);
const rc = await step("factory", async () => (await Factory.deploy()).deploymentTransaction());
saved.factory = rc.contractAddress; saved.factoryBlock = rc.blockNumber; save();
const factory: any = Factory.attach(rc.contractAddress);

const token = await officialToken(ethers.provider);
const latest = await ethers.provider.getBlock("latest");
const created = await step("propose", () => factory.createMatter(token, holder.address, 10_000n * USD, rc.blockNumber, latest!.timestamp + 86_400, E.id("Synthetic terms: deployment check, cancelled immediately")));
const event = created.logs.map((l: any) => factory.interface.parseLog(l)).find((e: any) => e?.name === "MatterCreated");
saved.checkMatter = event.args.matter; save();
const matter: any = await ethers.getContractAt("Matter", event.args.matter, examiner);
await step("cancel", () => matter.cancel());
if (!(await factory.isMatter(event.args.matter)) || (await matter.status()) !== 4n) throw new Error("Post-deployment check failed.");
console.log(`Factory ${saved.factory}\nCheck matter ${saved.checkMatter} (cancelled)\nDeployment check: PASS`);
process.exit();
