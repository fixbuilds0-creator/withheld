import type { Report } from "@checker";
import complete from "../../evidence/phase2/complete/report.json";
import omission from "../../evidence/phase2/omission/report.json";
import refusal from "../../evidence/phase2/refusal/report.json";

/** Real testnet matters with synthetic amounts, and the reports the CLI wrote for them. */
export const SAMPLES = [
  { report: complete as unknown as Report, title: "Complete", text: "All five transfers were registered." },
  { report: omission as unknown as Report, title: "Omission", text: "One payment was left out, and nothing was said about it." },
  { report: refusal as unknown as Report, title: "Refusal", text: "The holder refused one payment and gave a reason." },
];
export const recorded = (matter: string) => SAMPLES.find((s) => s.report.findings.matter.toLowerCase() === matter.toLowerCase())?.report;
