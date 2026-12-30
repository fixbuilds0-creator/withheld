import type { MouseEvent } from "react";
import architecture from "../../../docs/ARCHITECTURE.md";
import confidentiality from "../../../docs/CONFIDENTIALITY.md";
import limitations from "../../../docs/LIMITATIONS.md";
import mainnet from "../../../docs/MAINNET.md";
import { Panel } from "../brand.tsx";
import { Link, go } from "../router.tsx";

const PAGES = [
  { id: "confidentiality", label: "Confidentiality", doc: confidentiality, text: "What stays encrypted, who can decrypt it, and what can still leak." },
  { id: "limitations", label: "Limitations", doc: limitations, text: "What Withheld cannot do, with the test that shows why the log comparison is needed." },
  { id: "architecture", label: "Architecture", doc: architecture, text: "The parts, a matter step by step, and how the verdict is reached." },
  { id: "mainnet", label: "Mainnet", doc: mainnet, text: "Audit, log access, gas per transfer, fees and Zama's timetable." },
];
const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
/** Links inside a document are plain HTML, so moves within the site are caught here. */
const follow = (e: MouseEvent) => { const a = (e.target as Element).closest("a"); if (!a || a.target || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); go(a.pathname.slice(BASE.length)); };

export default function Docs({ id }: { id?: string }) {
  const page = PAGES.find((p) => p.id === id);
  const tabs = <nav className="docs" aria-label="Documents">{PAGES.map((p) => <Link key={p.id} to={`/docs/${p.id}`} aria-current={p === page ? "page" : undefined}>{p.label}</Link>)}</nav>;
  if (!page) return <><Panel tone="cream"><h1>Documents</h1><p className="measure">{id ? "There is no document at this address. These are the four." : "How Withheld works, who can see what, and where it stops."}</p></Panel>
    <ol className="steps">{PAGES.map((p) => <li key={p.id}><strong><Link to={`/docs/${p.id}`}>{p.label}</Link></strong><p>{p.text}</p></li>)}</ol></>;
  return <><Panel tone="cream"><h1>{page.doc.title}</h1>{tabs}</Panel>
    <article className="doc" onClick={follow} dangerouslySetInnerHTML={{ __html: page.doc.html }} />
    <p className="fine doc-end"><a href={`https://github.com/fixbuilds0-creator/withheld/blob/main/docs/${page.id.toUpperCase()}.md`} target="_blank" rel="noreferrer">See this document on GitHub</a></p></>;
}
