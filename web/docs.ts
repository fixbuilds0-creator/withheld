/** Turns the Markdown in /docs into HTML when the site is built, so the site and the repository share one copy. */
import { Marked, type Tokens } from "marked";

export const REPO = "https://github.com/fixbuilds0-creator/withheld";
export const DOCS = ["confidentiality", "limitations", "architecture", "mainnet"] as const;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** Links between documents stay on the site. Links to code and evidence go to the repository. */
export function target(href: string, base: string) {
  const doc = /^([A-Z]+)\.md$/.exec(href)?.[1]?.toLowerCase();
  if (doc) { if (!(DOCS as readonly string[]).includes(doc)) throw new Error(`docs: no page for ${href}`); return `${base}docs/${doc}`; }
  if (href.startsWith("../")) return `${REPO}/${/\.\w+$/.test(href) ? "blob" : "tree"}/main/${href.slice(3)}`;
  if (href.startsWith("https://")) return href;
  throw new Error(`docs: unexpected link ${href}`);
}
/** The diagram's arrows as a plain list, which reads well on a phone and to a screen reader. */
export function arrows(source: string) {
  const names = new Map([...source.matchAll(/\b([A-Z])\[([^\]]+)\]/g)].map((m) => [m[1]!, m[2]!]));
  const rows = source.split("\n").slice(1).filter((l) => l.trim()).map((l) => { const m = /^\s*([A-Z])(?:\[[^\]]+\])? --(?: (.+?) --)?> ([A-Z])/.exec(l); if (!m || !names.has(m[1]!) || !names.has(m[3]!)) throw new Error(`docs: cannot read the diagram line "${l}"`); return [names.get(m[1]!)!, m[2] ?? "gives", names.get(m[3]!)!]; });
  return `<ul class="arrows">${rows.map(([a, what, b]) => `<li><strong>${esc(a!)}</strong> <span>${esc(what!)}</span> <strong>${esc(b!)}</strong></li>`).join("")}</ul>`;
}
export function render(markdown: string, base: string) {
  const [, title, body] = /^# (.+)\r?\n([\s\S]*)$/.exec(markdown) ?? []; if (!title) throw new Error("docs: the first line must be a # title");
  const md = new Marked({ renderer: {
    link({ href, tokens }: Tokens.Link) { const to = target(href, base); return `<a href="${esc(to)}"${to.startsWith("https://") ? ' target="_blank" rel="noreferrer"' : ""}>${this.parser.parseInline(tokens)}</a>`; },
    code({ text, lang }: Tokens.Code) { return lang === "mermaid" ? arrows(text) : `<pre tabindex="0"><code>${esc(text)}</code></pre>`; },
    table(t: Tokens.Table) {
      const cells = (row: Tokens.TableCell[], head: boolean) => `<tr>${row.map((c, i) => { const tag = head || i === 0 ? "th" : "td"; return `<${tag}${tag === "th" ? ` scope="${head ? "col" : "row"}"` : ""}>${this.parser.parseInline(c.tokens)}</${tag}>`; }).join("")}</tr>`;
      return `<div class="scroll" tabindex="0" role="region" aria-label="Table"><table class="ledger"><thead>${cells(t.header, true)}</thead><tbody>${t.rows.map((r) => cells(r, false)).join("")}</tbody></table></div>`;
    },
  } });
  return { title, html: md.parse(body!, { async: false }) };
}
