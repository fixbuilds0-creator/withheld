#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { getAddress, isAddress } from "viem";
import { DEFAULT_RPC, DEPLOYMENTS, SECOND_RPC, clientFor, hostOf, relayerDecrypt, rpcSource } from "./chain.ts";
import { collect } from "./collect.ts";
import { evaluate, examinerView } from "./evaluate.ts";
import { askText, renderHtml, verdictText } from "./html.ts";
import { buildReport, checkReport, crossCheckText } from "./report.ts";
import type { Hex, Opened, Report } from "./types.ts";

const USAGE = `withheld verify <matter> [options]   Check a matter against the public transfer logs
  --rpc <url>        Log source. Default ${DEFAULT_RPC}
  --rpc2 <url|none>  Independent second source. Default ${SECOND_RPC}
  --amounts <file>   Examiner only: what you decrypted. It stays on this computer. Any of:
                     {"amounts": {"<handle>": "<base units>"}, "totals": {"<recipient>": "<base units>"},
                      "answer": true, "reasons": {"<handle>": {"text": "...", "salt": "0x..."}}}
  --out <dir>        Write report.json and report.html there
  --factory <addr>   Use another factory
withheld check <report.json>         Check that a saved report has not been altered

Exit codes: 0 COMPLETE, 1 INCOMPLETE, 2 UNVERIFIED, 64 wrong usage`;
const usage = (why?: string): never => { console.error(why ? `${why}\n\n${USAGE}` : USAGE); process.exit(64); };
function readOpened(text: string): Opened {
  const { amounts, totals, answer, reasons } = JSON.parse(text);
  if (!amounts && answer === undefined) throw new Error();
  for (const v of [...Object.values(amounts ?? {}), ...Object.values(totals ?? {})]) if (!/^\d+$/.test(String(v))) throw new Error();
  if (answer !== undefined && typeof answer !== "boolean") throw new Error();
  for (const r of Object.values<any>(reasons ?? {})) if (typeof r?.text !== "string" || !/^0x[0-9a-f]{64}$/i.test(r.salt)) throw new Error();
  return { amounts, totals, answer, reasons };
}
const EXIT = { COMPLETE: 0, INCOMPLETE: 1, UNVERIFIED: 2 } as const;

async function verify(matter: string | undefined, o: Record<string, string | undefined>) {
  if (!matter || !isAddress(matter)) return usage("Give the address of a matter.");
  if (o.factory && !isAddress(o.factory)) return usage("--factory is not an address.");
  const url = o.rpc ?? DEFAULT_RPC; const url2 = o.rpc2 ?? SECOND_RPC;
  let opened: Opened | undefined;
  if (o.amounts) { try { opened = readOpened(readFileSync(o.amounts, "utf8")); } catch { return usage(`Could not read amounts from ${o.amounts}.`); } }
  const client = clientFor(url); const source = rpcSource(client, hostOf(url));
  const chainId = await source.chainId();
  const factory = (o.factory ?? DEPLOYMENTS[chainId]?.factory) as Hex | undefined;
  if (!factory) return usage(`This RPC is for chain ${chainId}, where no Withheld factory is known. Use a BNB testnet RPC (chain 97).`);
  const second = url2 === "none" || hostOf(url2) === hostOf(url) ? undefined : rpcSource(clientFor(url2), hostOf(url2));
  console.error(`Checking ${getAddress(matter)} on chain ${chainId}...`);
  const ev = await collect({ matter: matter as Hex, factory, version1: o.factory ? undefined : DEPLOYMENTS[chainId]?.version1, source, second, decrypt: relayerDecrypt(client), onProgress: (t) => process.stderr.isTTY && process.stderr.write(`\r${t}   `) });
  if (process.stderr.isTTY) process.stderr.write("\n");
  const findings = evaluate(ev);
  const report = buildReport(findings, ev, source.name, opened ? examinerView(findings, opened) : undefined);
  const all = [...findings.checks, ...(report.examiner ? [report.examiner.check] : [])];
  console.log(`\n${report.verdict}: ${verdictText(report.verdict, findings)}\n`);
  if (findings.terms) console.log(`  ${askText(findings)}${report.examiner?.answer === undefined ? "" : ` ${report.examiner.answer ? "Yes" : "No"}.`}\n`);
  for (const t of findings.transfers) console.log(`  ${String(t.n).padStart(3)}  ${t.direction.padEnd(4)}  ${(report.examiner?.rows[t.n - 1]?.status ?? t.status).padEnd(10)}  block ${t.block}  log ${t.logIndex}  ${t.txHash}`);
  if (findings.transfers.length) console.log();
  for (const s of report.examiner?.splits ?? []) console.log(`  ${s.payments} withheld payments to ${s.recipient}: ${s.total === undefined ? "total not supplied" : s.total === "0" ? "below the threshold together" : `${s.total} base units together`}`);
  for (const c of all) console.log(`  [${{ pass: "pass", fail: "FAIL", unverified: " ?? " }[c.result]}] ${c.title}\n         ${c.detail}`);
  console.log(`\n  ${crossCheckText(report)}\n  Findings hash ${report.findingsHash}`);
  if (o.out) {
    mkdirSync(o.out, { recursive: true });
    writeFileSync(join(o.out, "report.json"), JSON.stringify(report, null, 2) + "\n"); writeFileSync(join(o.out, "report.html"), renderHtml(report));
    console.log(`  Saved report.json and report.html in ${o.out}`);
  }
  process.exitCode = EXIT[report.verdict];
}
function check(file: string | undefined) {
  if (!file) return usage("Give a report file.");
  const r = JSON.parse(readFileSync(file, "utf8")) as Report; const { findingsIntact, reportIntact } = checkReport(r);
  console.log(`Findings hash ${findingsIntact ? "matches" : "DOES NOT MATCH"}\nReport hash   ${reportIntact ? "matches" : "DOES NOT MATCH"}\nA matching hash shows the file is unchanged since it was written. To confirm the findings, run verify again and compare the findings hash.`);
  process.exitCode = findingsIntact && reportIntact ? 0 : 1;
}
try {
  const { values, positionals: [command, target, ...rest] } = parseArgs({ allowPositionals: true, options: { rpc: { type: "string" }, rpc2: { type: "string" }, amounts: { type: "string" }, out: { type: "string" }, factory: { type: "string" }, help: { type: "boolean", short: "h" } } });
  if (values.help) { console.log(USAGE); process.exit(0); }
  if (rest.length) usage("Too many arguments.");
  if (command === "verify") await verify(target, values as any); else if (command === "check") check(target); else usage();
} catch (e: any) {
  if (e?.code?.startsWith?.("ERR_PARSE_ARGS")) usage(e.message);
  console.error(`UNVERIFIED: the check could not be completed. ${String(e?.shortMessage ?? e?.message ?? e).split("\n")[0]!.replace(/https?:\/\/\S+/g, "[url]")}`);
  process.exitCode = 2;
}
