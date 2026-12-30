import { bscTestnet, sepolia } from "@fhevm/sdk/chains";
import { createFhevmClient, setFhevmRuntimeConfig } from "@fhevm/sdk/ethers";
import { bscTestnet as zamaBscTestnet } from "@zama-fhe/sdk/chains";
import { ethers as E } from "ethers";

export const ACL = bscTestnet.fhevm.contracts.acl.address;
export const KMS = bscTestnet.fhevm.contracts.kmsVerifier.address;
export const REGISTRY = (zamaBscTestnet as any).registryAddress as string;
export const USD = 1_000_000n; // the mock token has six decimals

export const TOKEN_ABI = [
  "event ConfidentialTransfer(address indexed from, address indexed to, bytes32 indexed amount)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function underlying() view returns (address)",
  "function confidentialBalanceOf(address) view returns (bytes32)",
  "function confidentialTransfer(address to, bytes32 encryptedAmount, bytes inputProof) returns (bytes32)",
  "function wrap(address to, uint256 amount) returns (bytes32)",
];
export const ERC20_ABI = [
  "function mint(address to, uint256 amount)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function balanceOf(address) view returns (uint256)",
];
export const ACL_ABI = [
  "function allow(bytes32 handle, address account)",
  "function multicall(bytes[] data) returns (bytes[])",
  "function persistAllowed(bytes32 handle, address account) view returns (bool)",
];
export const REGISTRY_ABI = [
  "function getTokenConfidentialTokenPairs() view returns (tuple(address tokenAddress, address confidentialTokenAddress, bool isValid)[])",
];
export const KMS_ABI = ["function verifyDecryptionEIP712KMSSignatures(bytes32[] handlesList, bytes decryptedResult, bytes decryptionProof) returns (bool)"];

/** Chain 97 has no KMSGeneration contract, so the SDK checks Zama's public key against Sepolia. */
export function fhevmClient(provider: any) {
  setFhevmRuntimeConfig({});
  const eth = new E.JsonRpcProvider(process.env.SEPOLIA_RPC ?? "https://ethereum-sepolia-rpc.publicnode.com", 11155111, { staticNetwork: true });
  return createFhevmClient({ provider, chain: bscTestnet, options: { keyVerification: { chain: sepolia, client: eth } } });
}

/** An address nobody holds a key for. Synthetic counterparties only. */
export const counterparty = (label: string) => E.getAddress("0x" + E.id(`withheld:synthetic:${label}`).slice(-40));

export async function officialToken(runner: any): Promise<string> {
  const reg = new E.Contract(REGISTRY, REGISTRY_ABI, runner);
  const pairs = (await reg.getTokenConfidentialTokenPairs()) as any[];
  for (const p of pairs) {
    if (!p.isValid) continue;
    if ((await new E.Contract(p.confidentialTokenAddress, TOKEN_ABI, runner).symbol()) === "cUSDCMock") return p.confidentialTokenAddress;
  }
  throw new Error("The wrappers registry lists no valid cUSDCMock. Stop: see the Phase 0 gate.");
}
