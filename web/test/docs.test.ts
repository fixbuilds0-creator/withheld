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
