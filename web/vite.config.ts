import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { DOCS, render } from "./docs.ts";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
/** The checker lives outside this folder. Its libraries resolve from here, so a web-only install is enough.
 *  Only the checker is redirected: Zama's React SDK pins its own version of @fhevm/sdk and breaks on any other. */
const checkerImports: Plugin = {
  name: "checker-imports", enforce: "pre",
  resolveId(source, importer, options) {
    if (importer?.replaceAll("\\", "/").includes("/checker/src/") && /^(viem|@fhevm\/sdk)(\/|$)/.test(source)) return this.resolve(source, here("src/main.tsx"), { ...options, skipSelf: true });
  },
};
/** GitHub Pages serves 404.html for any other address, but with a 404 status. Copies give the main pages a normal one. */
const MATTERS = ["phase2", "phase5"].flatMap((p) => readdirSync(here(`../evidence/${p}`)).map((m) => here(`../evidence/${p}/${m}/report.json`))).filter((f) => existsSync(f)).map((f) => JSON.parse(readFileSync(f, "utf8")).findings.matter as string);
const staticPages: Plugin = {
  name: "static-pages", apply: "build",
  closeBundle() {
    for (const page of ["404", "features", "why", "verify", "holder", "examiner", "limits", "docs", ...DOCS.map((d) => `docs/${d}`), ...MATTERS.map((m) => `verify/${m}`)]) { const to = here(`dist/${page}.html`); mkdirSync(dirname(to), { recursive: true }); copyFileSync(here("dist/index.html"), to); }
  },
};
let base = "/";
const documents: Plugin = {
  name: "documents", enforce: "pre",
  configResolved(config) { base = config.base; },
  load(id) { if (id.replaceAll("\\", "/").includes("/docs/") && id.endsWith(".md")) { this.addWatchFile(id); return { code: `export default ${JSON.stringify(render(readFileSync(id, "utf8"), base))};`, moduleType: "js" }; } },
};
export default defineConfig(({ mode }) => ({
  // Set BASE_PATH when hosting under a sub-folder, for example /withheld/ on GitHub Pages.
  base: process.env.BASE_PATH ?? "/",
  plugins: [checkerImports, documents, react(), staticPages],
  // The page and the CLI share one checker.
  resolve: { alias: { "@checker": here("../checker/src/index.ts") }, dedupe: ["viem"] },
  server: { port: 5178, strictPort: true, fs: { allow: [here("..")] } },
  build: { target: "es2023" },
  // npm run dev:fork rehearses against a local fork. The banner then says SIMULATED.
  define: mode === "fork" ? { "import.meta.env.VITE_FORK_RPC": JSON.stringify("http://127.0.0.1:8545") } : {},
}));
