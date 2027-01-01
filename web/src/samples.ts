import type { Report } from "@checker";
import complete from "../../evidence/phase2/complete/report.json";
import omission from "../../evidence/phase2/omission/report.json";
import refusal from "../../evidence/phase2/refusal/report.json";

/** Version 2 matters, in the order shown. The list stays empty until their reports are recorded. */
const V2 = import.meta.glob<Report>("../../evidence/phase5/*/report.json", { eager: true, import: "default" });
const TEXT: [string, string, string][] = [
  ["split", "Split payments", "Every transfer was registered. Three smaller payments went to one recipient, and the examiner can open their total."],
  ["omission", "Omission", "One of those payments was left out, and nothing was said about it."], ["refusal", "Refusal", "The holder refused one payment. The reason went to the examiner only."],
  ["paid-to", "Paid to one address", "A yes or no question. Only the examiner sees the answer."], ["paid-out", "Paid out in total", "A yes or no question about everything paid out."], ["balance", "Balance", "A yes or no question about the balance. No transfer list is needed."]];
const current = TEXT.flatMap(([id, title, text]) => { const report = V2[`../../evidence/phase5/${id}/report.json`]; return report ? [{ report, title, text }] : []; });

/** From version 1, which anyone can still check. */
const EARLIER = [
  { report: complete as unknown as Report, title: "Complete", text: "All five transfers were registered." },
  { report: omission as unknown as Report, title: "Omission", text: "One payment was left out, and nothing was said about it." },
  { report: refusal as unknown as Report, title: "Refusal", text: "The holder refused one payment and gave a reason." },
];
/** Real testnet matters with synthetic amounts, and the reports the checker wrote for them. */
export const SAMPLES = current.length ? current : EARLIER;
export const MISSING = SAMPLES.find((s) => s.title === "Omission")!;
export const matterOf = (id: string) => V2[`../../evidence/phase5/${id}/report.json`]?.findings.matter;
export const recorded = (matter: string) => [...current, ...EARLIER].find((s) => s.report.findings.matter.toLowerCase() === matter.toLowerCase())?.report;
