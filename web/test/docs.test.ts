import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { DOCS, arrows, render, target } from "../docs.ts";

const read = (d: string) => readFileSync(`../docs/${d.toUpperCase()}.md`, "utf8");
test("every document in the repository has a page", () => { assert.deepEqual(readdirSync("../docs").sort(), DOCS.map((d) => `${d.toUpperCase()}.md`).sort()); });
test("every link in the documents leads somewhere", () => {
  for (const d of DOCS) for (const [, href] of read(d).matchAll(/\]\(([^)]+)\)/g)) { target(href!, "/"); if (!href!.startsWith("https://")) assert.ok(existsSync(`../docs/${href}`), `${d}: ${href}`); }
});
test("each document becomes a page, with links and tables converted", () => {
  for (const d of DOCS) { const { title, html } = render(read(d), "/withheld/"); assert.ok(title); assert.doesNotMatch(html, /href="[^"]*\.\.\/|mermaid|\|---/); }
  assert.match(render(read("confidentiality"), "/withheld/").html, /href="\/withheld\/docs\/limitations"/);
});
test("the diagram keeps every arrow", () => { const html = arrows(/```mermaid\r?\n([\s\S]*?)```/.exec(read("architecture"))![1]!); assert.equal(html.match(/<li>/g)!.length, 9); assert.match(html, /Checker<\/strong> <span>gives<\/span> <strong>COMPLETE/); });
test("code in a document cannot become markup", () => { assert.match(render("# T\n\n```ts\n<img src=x>\n```\n", "/").html, /&lt;img src=x&gt;/); });
test("published tables and the Features page match the recorded testnet matters", () => {
  const at = "../evidence/phase5"; const json = (f: string) => JSON.parse(readFileSync(`${at}/${f}`, "utf8")); const table = readFileSync(`${at}/README.md`, "utf8"); const readme = readFileSync("../README.md", "utf8"); const page = readFileSync("src/pages/Features.tsx", "utf8");
  const whole = (v: string) => (BigInt(v) / 1_000_000n).toLocaleString("en-US");
  for (const id of ["split", "omission", "refusal", "paid-to", "paid-out", "balance"]) {
    const r = json(`${id}/report.json`), { matter, terms } = r.findings; const row = table.split("\n").find((l) => l.includes(`](${id}/report.json)`))!;
    assert.ok(row.includes(matter) && row.includes(`\`${r.verdict}\``), id); assert.ok(table.includes(`| ${id} | \`${r.findingsHash}\` |`), id); assert.ok(readme.includes(`| \`${matter}\` | \`${r.verdict}\``), id);
    if (!["omission", "refusal"].includes(id)) assert.ok(row.includes(whole(terms.threshold)), id);
    const { answer } = json(`${id}/opened.json`); if (answer !== undefined) assert.match(row, answer ? /\| Yes \|/ : /\| No \|/);
  }
  const q = (id: string) => new RegExp(`${whole(json(`${id}/report.json`).findings.terms.threshold)} or more\\?" a="${json(`${id}/opened.json`).answer ? "Yes" : "No"}"`);
  assert.match(page, q("paid-to")); assert.match(page, q("paid-out")); assert.ok(page.includes(`a="${whole(Object.values<string>(json("split/opened.json").totals)[0]!)}"`));
});
