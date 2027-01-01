import type { ReactNode } from "react";
import { Panel, Stack, type Row } from "../brand.tsx";
import { Link } from "../router.tsx";
import { matterOf } from "../samples.ts";

// The figures are the synthetic payments behind the testnet matters: 60,000 in, then 12,000, 9,000, 9,500, 9,900 and 900 out.
const glass: Row = { state: "glass" }; const shown = (amount: string): Row => ({ state: "shown", amount });
type Feature = { title: string; text: string; show: ReactNode; link?: [string, string] };
const Ask = ({ q, a }: { q: string; a: string }) => <div className="ask"><p>{q}</p><strong>{a}</strong></div>;
const FEATURES: [string, Feature[]][] = [
  ["For the person asking", [
    { title: "See what was agreed, and nothing more", text: "Both sides agree a threshold. Payments at or above it are opened to the examiner. For the rest, the examiner learns only that each one was below the line.", show: <Stack rows={[shown("60,000"), shown("12,000"), glass, glass]} />, link: ["split", "See it on testnet"] },
    { title: "A payment left out is named", text: "The checker compares every public transfer with what the holder registered. If one is missing, the verdict is incomplete and the report points to the exact transaction.", show: <Stack rows={[shown("12,000"), glass, { state: "missing" }, glass]} />, link: ["omission", "Open a matter with one missing"] },
    { title: "Ask a question, get yes or no", text: "Did everything paid out reach a figure? Did payments to one address reach a figure? Does the wallet hold a figure? The examiner sees the answer and no amounts.", show: <><Ask q="Did payments to this address add up to 25,000 or more?" a="Yes" /><Ask q="Did everything paid out add up to 50,000 or more?" a="No" /></>, link: ["paid-to", "See a question on testnet"] },
    { title: "Splitting a payment does not hide it", text: "Smaller payments to the same recipient are added up while they stay encrypted. The examiner sees the total only if it reaches the threshold. Payments split between several recipients can still pass.", show: <><Stack rows={[glass, glass, glass]} /><Ask q="Three payments to one recipient, each below 10,000" a="28,400" /></>, link: ["split", "See it on testnet"] }]],
  ["For the person answering", [
    { title: "Know the cost before you agree", text: "Before you accept, the app works out how closely each of your amounts could be pinned down, counting earlier matters. The sum is done in your browser.", show: <><Ask q="One of your payments" a="9,500" /><Ask q="What the examiner could work out from this matter" a="8,400 to 10,000" /></> },
    { title: "Refuse openly, explain privately", text: "You can refuse a payment instead of hiding it. The refusal is public. Your reason goes to the examiner in a link, and only a hash of it is kept on chain.", show: <Stack rows={[shown("60,000"), glass, { state: "refused" }]} />, link: ["refusal", "See a refusal on testnet"] },
    { title: "No server holds your amounts", text: "The app is a static site with no accounts. Amounts you open stay in the tab and are gone when you close it. The contract has no owner and cannot pass on an original amount.", show: <><Ask q="Accounts to create" a="None" /><Ask q="Functions that show an original amount" a="None" /></> }]],
  ["For everyone else", [
    { title: "Anyone can check the result", text: "The check runs in a browser or from the command line, with no wallet. The same record always gives the same findings hash, so two reviewers can compare one line.", show: <Stack rows={[glass, glass, glass, glass]} />, link: ["split", "Run the check yourself"] }]]];

export const Features = () => <>
  <Panel tone="sky"><h1>What Withheld does</h1><p className="measure">It checks disclosures of confidential token payments. One side sees what was agreed, the other keeps the rest private, and a missing payment shows.</p></Panel>
  {FEATURES.map(([who, list]) => <section key={who}><h2>{who}</h2><ul className="features">{list.map(({ title, text, show, link }) => { const to = link && matterOf(link[0]); return <li key={title}>
    <div><h3>{title}</h3><p>{text}</p>{to && <p><Link to={`/verify/${to}`}>{link[1]}</Link></p>}</div><div className="specimen">{show}</div></li>; })}</ul></section>)}
  <p className="fine after">The figures on this page are synthetic. They match the payments in the testnet matters linked above.</p>
  <section><h2>What it does not do</h2><p className="measure">It covers one known wallet and one token at a time, and cannot find a wallet nobody mentioned. It is unaudited and runs on testnet only. <Link to="/limits">Read all the limits</Link></p>
    <p className="actions"><Link className="button" to="/why">Why use Withheld?</Link></p></section></>;
