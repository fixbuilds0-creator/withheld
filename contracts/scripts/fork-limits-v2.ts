/**
 * SIMULATED on a local fork: how many transfers fit in one `register` call under
 * chain 97's deployed compute-limit contracts? Worst case for each question: every transfer is a payment to one address.
 * The items are encrypted test values, not token transfers. Sizes above Matter.MAX_BATCH only run if that cap is raised
 * for the measurement: the limits recorded in evidence/phase5 were found with it set to 40, then set back.
 *   SIZES=15,16 FORK_BLOCK=<recent block> npm run limits:fork   a pinned block lets later runs reuse what was fetched
 */
import { ethers as E } from "ethers";
import { mkdirSync, writeFileSync } from "node:fs";
import { network } from "hardhat";
import { counterparty, officialToken } from "./lib.ts";

const conn: any = await network.create();
if (conn.networkConfig.type === "http") throw new Error("Fork only.");
const { ethers } = conn; const { provider } = ethers; const [holder, examiner] = await ethers.getSigners();
const sizes = (process.env.SIZES ?? "15").split(",").map(Number); const forkBlock = await provider.getBlockNumber(); const done = async (p: Promise<any>) => (await p).wait();
const token = await officialToken(provider); const to = counterparty("limits"); const gasLimit = 16_000_000; const rows: any[] = [];
const factory: any = await ethers.deployContract("MatterFactory", [], examiner); const maker: any = await ethers.deployContract("HandleMaker", [], examiner);
async function attempt(row: object, send: () => Promise<any>) {
  try { const rc = await done(send()); rows.push({ ...row, ok: true, gas: rc.gasUsed.toString() }); } catch (e: any) { rows.push({ ...row, ok: false, data: String(e.data ?? "").slice(0, 10), error: String(e.message).slice(0, 160) }); }
  console.log(JSON.stringify(rows.at(-1))); return rows.at(-1).ok as boolean;
}
for (const size of sizes) for (const [name, ask] of [["Amounts", 0], ["PaidTo", 2]] as const) {
  const rc = await done(factory.createMatter({ token, holder: holder.address, ask, subject: ask ? to : E.ZeroAddress, threshold: 1_000_000n, fromBlock: forkBlock, deadline: 4_000_000_000, termsHash: E.id("limits") }));
  const m = rc.logs.map((l: any) => factory.interface.parseLog(l)).find((e: any) => e?.name === "MatterCreated").args.matter; const matter: any = await ethers.getContractAt("Matter", m, holder);
  await done(matter.accept(E.ZeroHash)); const handles: string[] = [];
  for (let i = 0; i < size; i += 10) for (const l of (await done(maker.make(i + 1, Math.min(10, size - i), holder.address, m, { gasLimit: 8_000_000 }))).logs) { const e = maker.interface.parseLog(l); if (e?.name === "Made") handles.push(e.args.handle); }
  await attempt({ ask: name, call: "register", size }, () => matter.register(handles.map((amount) => ({ amount, counterparty: to, direction: 1 })), { gasLimit }));
}
mkdirSync("../evidence/phase5", { recursive: true });
writeFileSync(`../evidence/phase5/limits-fork-${sizes.join("-")}.json`, JSON.stringify({ mode: "SIMULATED: local fork of chain 97", forkBlock, ranAt: new Date().toISOString(), worstCase: "every transfer is a payment to the same address", rows }, null, 2) + "\n");
process.exit();
