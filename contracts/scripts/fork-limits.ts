/**
 * SIMULATED on a local fork: does `register` with BATCH items pass chain 97's deployed compute-limit contracts?
 * The limit depends only on work inside the transaction, so the items are encrypted test values, not token transfers.
 *   PowerShell: $env:BATCH=30; npm run phase0:limits   (default 20)
 */
import { ethers as E } from "ethers";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { network } from "hardhat";
import { USD, officialToken } from "./lib.ts";

const conn: any = await network.create();
if (conn.networkConfig.type === "http") throw new Error("Fork only.");
const { ethers } = conn;
const batch = Number(process.env.BATCH ?? 20);
const [holder, examiner] = await ethers.getSigners();
const forkBlock = await ethers.provider.getBlockNumber();
const done = async (p: Promise<any>) => (await p).wait();

const matter: any = await ethers.deployContract("Phase0Matter", [await officialToken(ethers.provider), holder.address, 10n * USD, forkBlock, E.id("terms")], examiner);
const maker: any = await ethers.deployContract("HandleMaker", [], examiner);
await done(matter.connect(holder).accept(E.ZeroHash));
const items: any[] = [];
for (let i = 0; i < batch; i += 10) {
  const rc = await done(maker.make(i + 1, Math.min(10, batch - i), holder.address, await matter.getAddress(), { gasLimit: 8_000_000 }));
  for (const l of rc.logs) { const e = maker.interface.parseLog(l); if (e?.name === "Made") items.push({ amount: e.args.handle, direction: 0 }); }
}
if (items.length !== batch) throw new Error(`made ${items.length} of ${batch}`);
let row: any;
try {
  const rc = await done(matter.connect(holder).register(items, { gasLimit: 16_000_000 }));
  row = { batch, ok: true, gas: rc.gasUsed.toString(), gasPerItem: Math.round(Number(rc.gasUsed) / batch) };
} catch (e: any) { row = { batch, ok: false, error: String(e.message).slice(0, 300), data: String(e.data ?? "").slice(0, 10) }; }
console.log(JSON.stringify(row));
const dir = resolve(process.env.WITHHELD_EVIDENCE ?? "../evidence/phase0");
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, `limits-fork-${batch}.json`), JSON.stringify({ mode: "SIMULATED: local fork of chain 97", forkBlock, ranAt: new Date().toISOString(), ...row }, null, 2) + "\n");
process.exit();
