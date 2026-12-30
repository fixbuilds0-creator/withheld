// Read-only. No key, no transaction. Run: node evidence/phase4/mainnet-readiness.mjs
import { readFileSync } from "node:fs";
const MAIN = "https://bsc-rpc.publicnode.com", TEST = "https://bsc-testnet-rpc.publicnode.com";
const rpc = async (url, method, params = []) => {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(15000) });
  const j = await r.json(); return j.error ? { error: j.error.message } : j.result;
};
const hex = (n) => "0x" + n.toString(16), size = (c) => (typeof c === "string" ? (c.length - 2) / 2 : c);
// Addresses as listed for chain 56 in @fhevm/solidity 0.14.9, config/ZamaConfig.sol
const zama56 = { acl: "0xf54F39596A0CADd7b6f3611053e710CC334f5bc9", coprocessor: "0x2bD8708Aab9DE5D65f52E351893878e4D6a0db25", kmsVerifier: "0x38956e8Cf7Fd93C1EC70740b14Ba81CB75cFa06F" };
const out = { ranAt: new Date().toISOString(), chain56: { chainId: Number(await rpc(MAIN, "eth_chainId")) }, chain97: { chainId: Number(await rpc(TEST, "eth_chainId")) } };
const gas56 = BigInt(await rpc(MAIN, "eth_gasPrice")), gas97 = BigInt(await rpc(TEST, "eth_gasPrice"));
out.chain56.gasPriceWei = String(gas56); out.chain97.gasPriceWei = String(gas97);
out.chain56.zamaCodeBytes = {};
for (const [k, a] of Object.entries(zama56)) out.chain56.zamaCodeBytes[k] = size(await rpc(MAIN, "eth_getCode", [a, "latest"]));
const head = Number(await rpc(MAIN, "eth_blockNumber")), who = "0x000000000000000000000000000000000000dEaD";
const at = async (n) => Number((await rpc(MAIN, "eth_getBlockByNumber", [hex(n), false])).timestamp);
out.chain56.secondsPerBlock = Math.round((await at(head) - await at(head - 100)) * 10) / 1000;
const logs = async (a, b) => { const r = await rpc(MAIN, "eth_getLogs", [{ address: who, fromBlock: hex(a), toBlock: hex(b) }]); return r.error ?? "accepted"; };
out.chain56.publicRpc = { host: new URL(MAIN).host, head, logsLast1000: await logs(head - 1000, head), logs1000BlocksOneDayBack: await logs(head - 193000, head - 192000), logs1000BlocksOneMonthBack: await logs(head - 5761000, head - 5760000) };
const m = JSON.parse(readFileSync(new URL("../phase2/matters-testnet.json", import.meta.url))).matters;
const sum = (tx) => Object.values(tx).reduce((s, t) => s + Number(t.gas), 0), bnb = (g) => (Number(gas56) * g / 1e18).toFixed(8);
const total = sum(m.complete.tx), marginal = (m.complete.tx.register.gas - m.omission.tx.register.gas) + (m.complete.tx.grant.gas - m.omission.tx.grant.gas);
out.gas = { completeMatterFiveTransfers: total, bnbAtChain56Price: bnb(total), examiner: Number(m.complete.tx.create.gas), holder: total - m.complete.tx.create.gas, oneMoreTransfer: marginal, oneMoreTransferBnb: bnb(marginal) };
console.log(JSON.stringify(out, null, 2));
