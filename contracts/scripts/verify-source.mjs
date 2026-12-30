/**
 * Source verification for the contracts in deployments/97.json and the Phase 2 matters. Needs no key and no wallet.
 *   node scripts/verify-source.mjs prepare  writes the standard JSON input that BscScan's upload form accepts
 *   node scripts/verify-source.mjs submit   also publishes the source to Sourcify and waits for the result
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";

const mode = process.argv[2] ?? "prepare";
const OUT = "../evidence/phase1";
const API = "https://sourcify.dev/server/v2";
function input(name) {
  const artifact = JSON.parse(readFileSync(`artifacts/contracts/${name}.sol/${name}.json`, "utf8"));
  const id = artifact.buildInfoId;
  if (!readdirSync("artifacts/build-info").includes(`${id}.json`)) throw new Error("Run npm run compile first.");
  const info = JSON.parse(readFileSync(`artifacts/build-info/${id}.json`, "utf8"));
  return { stdJsonInput: info.input, compilerVersion: info.solcLongVersion, contractIdentifier: `${artifact.inputSourceName}:${name}` };
}
mkdirSync(OUT, { recursive: true });
const d = existsSync("deployments/97.json") ? JSON.parse(readFileSync("deployments/97.json", "utf8")) : {};
const MATTERS = "../evidence/phase2/matters-testnet.json";
const matters = existsSync(MATTERS) ? Object.values(JSON.parse(readFileSync(MATTERS, "utf8")).matters) : [];
const results = [];
for (const [name, address, tx] of [["MatterFactory", d.factory, d.tx?.factory?.hash], ["Matter", d.checkMatter, d.tx?.propose?.hash], ...matters.map((m) => ["Matter", m.address, m.tx.create?.hash])]) {
  const body = input(name);
  writeFileSync(`${OUT}/${name}.standard-input.json`, JSON.stringify(body.stdJsonInput));
  console.log(`${name}: ${body.contractIdentifier}, solc ${body.compilerVersion}, ${Object.keys(body.stdJsonInput.sources).length} sources`);
  if (mode !== "submit") continue;
  if (!address) throw new Error("Nothing deployed yet.");
  const r = await (await fetch(`${API}/verify/97/${address}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, creationTransactionHash: tx }) })).json();
  let job = r;
  for (let i = 0; r.verificationId && i < 20 && !job.isJobCompleted; i++) {
    await new Promise((s) => setTimeout(s, 2_000));
    job = await (await fetch(`${API}/verify/${r.verificationId}`)).json();
  }
  const now = await (await fetch(`${API}/contract/97/${address}`)).json();
  results.push({ name, address, match: now.match, runtimeMatch: now.runtimeMatch, creationMatch: now.creationMatch, verifiedAt: now.verifiedAt, error: job.error?.message });
  console.log(" ", results.at(-1));
}
if (mode === "submit") writeFileSync(`${OUT}/sourcify.json`, JSON.stringify(results, null, 2) + "\n");
