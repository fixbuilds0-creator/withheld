/**
 * Makes five fresh synthetic transfers from the holder's wallet, so a matter can be shown from start to finish in the app.
 *   --network bscTestnet  real transactions
 *   --network bscFork     SIMULATED rehearsal on a local fork, no keys
 * It creates no matter. It prints the start block to enter on the Examiner page. If it stops part way, run it again and use the new start block.
 */
import { ethers as E } from "ethers";
import { readFileSync } from "node:fs";
import { network } from "hardhat";
import { ERC20_ABI, TOKEN_ABI, USD, counterparty, fhevmClient, officialToken } from "./lib.ts";

const conn: any = await network.create();
const { ethers } = conn; const { provider } = ethers;
const live = conn.networkConfig.type === "http";
if (Number((await provider.getNetwork()).chainId) !== 97) throw new Error("Wrong network: chain 97 only.");
let holder: any;
if (live) [holder] = await ethers.getSigners();
else {
  const { holder: address } = JSON.parse(readFileSync("../evidence/phase0/result-testnet.json", "utf8"));
  await conn.provider.request({ method: "hardhat_impersonateAccount", params: [address] }); holder = await ethers.getSigner(address);
}
console.log(`Mode: ${live ? "chain 97, real transactions" : "SIMULATED: local fork of chain 97"}\nHolder ${holder.address}`);

const START = 50_000n * USD;
const OUT: [string, bigint][] = [["supplier-a", 900n], ["supplier-b", 12_000n], ["supplier-a", 9_999n], ["supplier-b", 10_000n]];
const tokenAddress = await officialToken(provider);
const token = new E.Contract(tokenAddress, TOKEN_ABI, holder);
const underlying = new E.Contract(await token.underlying(), ERC20_ABI, holder);
const step = async (name: string, send: () => Promise<any>) => {
  const rc = await provider.waitForTransaction((await send()).hash, 1, 120_000);
  if (!rc || rc.status !== 1) throw new Error(`${name} failed.`);
  console.log(`  ${name.padEnd(12)} block ${rc.blockNumber}  ${rc.hash}`); return rc;
};

// Encrypt before anything is sent, so a network problem here costs nothing.
const fhevm = fhevmClient(live ? provider : new E.JsonRpcProvider("https://bsc-testnet-rpc.publicnode.com", 97, { staticNetwork: true }));
const enc = await fhevm.encryptValues({ values: OUT.map(([, v]) => ({ type: "uint64", value: v * USD })), contractAddress: tokenAddress, userAddress: holder.address });
const handles = enc.encryptedValues.map((x: any) => (typeof x === "string" ? x : x.bytes32Hex));

await step("mint", () => underlying.mint(holder.address, START));
await step("approve", () => underlying.approve(tokenAddress, START));
const wrap = await step("in 50,000", () => token.wrap(holder.address, START));
for (const [i, [to, amount]] of OUT.entries()) await step(`out ${amount.toLocaleString("en-US")}`, () => token.confidentialTransfer(counterparty(to), handles[i], enc.inputProof));
console.log(`\nHolder's wallet: ${holder.address}\nStart block:     ${wrap.blockNumber}`);
process.exit();
