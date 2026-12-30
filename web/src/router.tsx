import { useSyncExternalStore, type AnchorHTMLAttributes } from "react";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((f) => f());
addEventListener("popstate", notify);
export function go(to: string) { history.pushState(null, "", BASE + to); notify(); scrollTo(0, 0); }
export const useRoute = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => location.pathname.slice(BASE.length).replace(/\/+$/, "") || "/");
export const absolute = (to: string) => `${location.origin}${BASE}${to}`;
export function Link({ to, ...rest }: { to: string } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <a {...rest} href={BASE + to} onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); go(to); }} />;
}
