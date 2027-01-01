import "@fontsource-variable/host-grotesk/wght.css";
import "./styles.css";
import { Component, StrictMode, Suspense, lazy, useEffect, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { FORK } from "./check.ts";
import { Features } from "./pages/Features.tsx";
import { Home } from "./pages/Home.tsx";
import { Limits } from "./pages/Limits.tsx";
import { Verify } from "./pages/Verify.tsx";
import { Why } from "./pages/Why.tsx";
import { Logo } from "./brand.tsx";
import { Link, useRoute } from "./router.tsx";
import { Notice } from "./ui.tsx";

const Docs = lazy(() => import("./pages/Docs.tsx"));
// Wallet and decryption code loads only on the two pages that need it.
const WalletPages = lazy(() => import("./pages/Wallet.tsx"));
const queries = new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 30_000 } } });

class Guard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <main><Notice kind="warn" title="This page stopped working">Reload to try again. Nothing on chain has changed.</Notice></main> : this.props.children; }
}
const NAV = [["/features", "Features"], ["/why", "Why us"], ["/verify", "Verify"], ["/holder", "Holder"], ["/examiner", "Examiner"], ["/limits", "Limits"], ["/docs", "Docs"]] as const;
function App() {
  const route = useRoute(); const [, page = "", matter] = route.split("/");
  useEffect(() => { document.title = { "": "Withheld", features: "Features | Withheld", why: "Why use Withheld? | Withheld", verify: "Verify a matter | Withheld", holder: "Holder | Withheld", examiner: "Examiner | Withheld", limits: "Limits | Withheld", docs: "Documents | Withheld" }[page] ?? "Withheld"; }, [page]);
  return <>
    <a className="skip" href="#content">Skip to content</a>
    <p className="testnet">{FORK ? "SIMULATED: local fork. Nothing here is on testnet." : "BNB Smart Chain testnet. Test tokens only. Unaudited."}</p>
    <header><Link to="/" className="mark" aria-label="Withheld, home"><Logo /></Link>
      <nav aria-label="Main">{NAV.map(([to, label]) => <Link key={to} to={to} className={`n-${label.replace(" ", "-")}`} aria-current={`/${page}` === to ? "page" : undefined}>{label}</Link>)}</nav></header>
    <main id="content" tabIndex={-1} key={page + (matter ?? "")}>
      {page === "" ? <Home /> : page === "features" ? <Features /> : page === "why" ? <Why /> : page === "verify" ? <Verify matter={matter} /> : page === "limits" ? <Limits /> : page === "docs" ? <Suspense fallback={<p className="wait">Loading</p>}><Docs id={matter} /></Suspense>
        : page === "holder" || page === "examiner" ? <Suspense fallback={<p className="wait">Loading wallet tools</p>}><WalletPages role={page} matter={matter} /></Suspense>
        : <><h1>Page not found</h1><p><Link to="/">Go to the start page</Link></p></>}
    </main>
    <footer><p>Not legal advice. <Link to="/limits">Who sees what, and what this cannot do</Link></p><p><a href="https://github.com/fixbuilds0-creator/withheld" target="_blank" rel="noreferrer">Source code</a> <Link to="/docs">Documents</Link></p></footer>
  </>;
}
createRoot(document.getElementById("root")!).render(<StrictMode><Guard><QueryClientProvider client={queries}><App /></QueryClientProvider></Guard></StrictMode>);
