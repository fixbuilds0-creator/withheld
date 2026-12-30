import { copyFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
/** The checker lives outside this folder. Its libraries resolve from here, so a web-only install is enough.
 *  Only the checker is redirected: Zama's React SDK pins its own version of @fhevm/sdk and breaks on any other. */
const checkerImports: Plugin = {
  name: "checker-imports", enforce: "pre",
  resolveId(source, importer, options) {
    if (importer?.replaceAll("\\", "/").includes("/checker/src/") && /^(viem|@fhevm\/sdk)(\/|$)/.test(source)) return this.resolve(source, here("src/main.tsx"), { ...options, skipSelf: true });
  },
};
export default defineConfig(({ mode }) => ({
  // Set BASE_PATH when hosting under a sub-folder, for example /withheld/ on GitHub Pages.
  base: process.env.BASE_PATH ?? "/",
  plugins: [checkerImports, react(), { name: "spa-fallback", closeBundle: () => copyFileSync(here("dist/index.html"), here("dist/404.html")) }],
  // The page and the CLI share one checker.
  resolve: { alias: { "@checker": here("../checker/src/index.ts") }, dedupe: ["viem"] },
  server: { port: 5178, strictPort: true, fs: { allow: [here("..")] } },
  build: { target: "es2023" },
  // npm run dev:fork rehearses against a local fork. The banner then says SIMULATED.
  define: mode === "fork" ? { "import.meta.env.VITE_FORK_RPC": JSON.stringify("http://127.0.0.1:8545") } : {},
}));
