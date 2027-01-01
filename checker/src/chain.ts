import { createPublicClient, http, parseAbi, type PublicClient, type Transport } from "viem";
import { bscTestnet } from "@fhevm/sdk/chains";
import { createFhevmBaseClient, hasFhevmRuntimeConfig, setFhevmRuntimeConfig } from "@fhevm/sdk/viem";
import type { Hex, PublicDecrypt, RawLog, Source } from "./types.ts";

/** Copied from contracts/deployments. A test keeps them in step. Version 1 matters can still be checked. */
export const DEPLOYMENTS: Record<number, { factory: Hex; factoryBlock: number; version1: Hex }> = {
  97: { factory: "0x614605F1b126AEaACd3892D7F282A6AE9c0C8d79", factoryBlock: 151854180, version1: "0xD32bb3fcC46D2ff0b8F3b6fD6AAC8e2EF91Ac917" },
};
export const DEFAULT_RPC = "https://bsc-testnet-rpc.publicnode.com";
export const SECOND_RPC = "https://bnb-testnet.api.onfinality.io/public";

export const ABI = parseAbi([
  "event ConfidentialTransfer(address indexed from, address indexed to, bytes32 indexed amount)",
  "event Accepted(address indexed holder, bytes32 openingHandle)",
  "event Registered(bytes32 indexed handle, bytes32 indexed producedHandle, uint8 direction)",
  "event Refused(bytes32 indexed handle, string reason)",
  "event SealedMatter(uint64 blockNumber, bytes32 closingHandle, bytes32 reconciledHandle, bytes32 countHandle)",
  "event DefaultedMatter(uint8 previousStatus, uint256 registeredCount)",
  "event CancelledMatter()",
  "function isMatter(address) view returns (bool)",
  "function token() view returns (address)",
  "function holder() view returns (address)",
  "function examiner() view returns (address)",
  "function threshold() view returns (uint64)",
  "function fromBlock() view returns (uint64)",
  "function deadline() view returns (uint64)",
  "function termsHash() view returns (bytes32)",
  "function status() view returns (uint8)",
  "function sealedAtBlock() view returns (uint64)",
  "function registeredCount() view returns (uint256)",
  "function openingBalance() view returns (bytes32)",
  "function reconciled() view returns (bytes32)",
  "function responsiveCount() view returns (bytes32)",
  "function ask() view returns (uint8)",
  "function subject() view returns (address)",
  "function answer() view returns (bytes32)",
  "function splitTotal(address) view returns (bytes32)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function confidentialBalanceOf(address) view returns (bytes32)",
]);
/** Version 2 matters record the other side of each transfer, and only a hash of a refusal reason. */
export const MATTER_EVENTS = parseAbi([
  "event Accepted(address indexed holder, bytes32 openingHandle)",
  "event Registered(bytes32 indexed handle, bytes32 indexed producedHandle, address indexed counterparty, uint8 direction)",
  "event Refused(bytes32 indexed handle, bytes32 reasonHash)",
  "event SealedMatter(uint64 blockNumber, bytes32 closingHandle, bytes32 reconciledHandle, bytes32 answerHandle)",
  "event SplitTotal(address indexed recipient, bytes32 totalHandle)",
  "event DefaultedMatter(uint8 previousStatus, uint256 registeredCount)",
  "event CancelledMatter()",
]);
const KMS_ABI = parseAbi(["function verifyDecryptionEIP712KMSSignatures(bytes32[] handlesList, bytes decryptedResult, bytes decryptionProof) returns (bool)"]);

/** Host only: an RPC URL may carry a private key in its path or query. */
export const hostOf = (url: string) => { try { return new URL(url).host; } catch { return "custom source"; } };

export function clientFor(url: string | Transport): PublicClient {
  return createPublicClient({ transport: typeof url === "string" ? http(url, { timeout: 20_000, retryCount: 3, retryDelay: 400 }) : url }) as PublicClient;
}
export function rpcSource(client: PublicClient, name: string): Source {
  const hex = (n: number) => `0x${n.toString(16)}` as const;
  return {
    name,
    chainId: () => client.getChainId(),
    blockNumber: async () => Number(await client.getBlockNumber({ cacheTime: 0 })),
    async getLogs(q) {
      const logs = (await client.request({ method: "eth_getLogs", params: [{ address: q.address, topics: q.topics, fromBlock: hex(q.fromBlock), toBlock: hex(q.toBlock) }] } as any)) as any[];
      if (!Array.isArray(logs)) throw new Error("The RPC did not return a list of logs.");
      return logs.filter((l) => !l.removed).map((l): RawLog => ({
        address: l.address, topics: l.topics, data: l.data, blockNumber: Number(l.blockNumber), logIndex: Number(l.logIndex), transactionHash: l.transactionHash,
      }));
    },
    read: (address, functionName, args = [], blockNumber) =>
      client.readContract({ address, abi: ABI, functionName, args, ...(blockNumber === undefined ? {} : { blockNumber: BigInt(blockNumber) }) } as any),
  };
}

/** Public decryption through Zama's relayer, with the signatures checked by the KMS verifier contract on chain. */
export function relayerDecrypt(client: PublicClient): PublicDecrypt {
  return async (reconciled, responsiveCount) => {
    if (!hasFhevmRuntimeConfig()) setFhevmRuntimeConfig({});
    const fhevm = createFhevmBaseClient({ publicClient: client, chain: bscTestnet });
    const { clearValues, checkSignaturesArgs: a } = await fhevm.decryptPublicValuesWithSignatures({ encryptedValues: responsiveCount ? [reconciled, responsiveCount] : [reconciled] });
    const { result } = await client.simulateContract({
      address: bscTestnet.fhevm.contracts.kmsVerifier.address, abi: KMS_ABI, functionName: "verifyDecryptionEIP712KMSSignatures",
      args: [a.handlesList, a.abiEncodedCleartexts, a.decryptionProof],
    });
    return { reconciled: clearValues[0]!.value === true, ...(responsiveCount ? { responsiveCount: Number(clearValues[1]!.value) } : {}), signaturesValid: result };
  };
}
