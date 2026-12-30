/** Compares a local build with the bytecode deployed on chain 97. Run `npm run compile` first. Needs no key. */
import { readFileSync } from "node:fs";
const read = (f) => JSON.parse(readFileSync(f, "utf8"));
const { factory } = read("deployments/97.json");
const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_getCode", params: [factory, "latest"] });
const r = await fetch(process.env.BSC_TESTNET_RPC ?? "https://bsc-testnet-rpc.publicnode.com", { method: "POST", headers: { "content-type": "application/json" }, body });
const same = (await r.json()).result === read("artifacts/contracts/MatterFactory.sol/MatterFactory.json").deployedBytecode;
console.log(`MatterFactory ${factory}: ${same ? "identical to this build" : "DIFFERENT from this build"}`);
process.exitCode = same ? 0 : 1;
