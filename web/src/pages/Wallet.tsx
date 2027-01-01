import { ZamaProvider } from "@zama-fhe/react-sdk";
import { getAddress, isAddress } from "viem";
import { WagmiProvider } from "wagmi";
import { ConnectBar, Mine } from "../wallet/shared.tsx";
import { wagmi, zama } from "../wallet/setup.ts";
import { ExaminerMatter, Propose } from "./Examiner.tsx";
import { HolderMatter } from "./Holder.tsx";
import { Finder } from "./Verify.tsx";

export default function Wallet({ role, matter }: { role: "holder" | "examiner"; matter?: string }) {
  const m = matter && isAddress(matter) ? getAddress(matter) : undefined;
  return <WagmiProvider config={wagmi}><ZamaProvider config={zama}>
    <ConnectBar slim={!!m} tone={role === "holder" ? "yellow" : "pink"} head={<><h1>{role === "holder" ? "Holder" : "Examiner"}</h1>{!m && <p className="measure">{role === "holder" ? "Respond to a matter about your wallet. You choose what to register or answer, and you see what the examiner will learn before you agree." : "Ask one question about a wallet, follow its progress, and open the result."}</p>}</>}>{(account) => m ? (role === "holder" ? <HolderMatter key={m + account} matter={m} account={account} /> : <ExaminerMatter key={m + account} matter={m} account={account} />)
      : <><Mine role={role} account={account} />{role === "examiner" ? <Propose account={account} /> : <Finder to="/holder" button="Open" />}</>}</ConnectBar>
  </ZamaProvider></WagmiProvider>;
}
