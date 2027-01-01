import { createConfig as zamaConfig } from "@zama-fhe/react-sdk/wagmi";
import { memoryStorage } from "@zama-fhe/sdk";
import { bscTestnet as fhe } from "@zama-fhe/sdk/chains";
import { web } from "@zama-fhe/sdk/web";
import { RPC } from "../check.ts";
import { parseAbi } from "viem";
import { bscTestnet } from "viem/chains";
import { createConfig, http, injected } from "wagmi";

export const wagmi = createConfig({ chains: [bscTestnet], connectors: [injected()], transports: { [bscTestnet.id]: http(RPC) } });
/** Keys, permits and decrypted amounts stay in memory, so closing the tab removes them. No usage labels are sent. */
export const zama = zamaConfig({ chains: [{ ...fhe, network: RPC }], wagmiConfig: wagmi, relayers: { [fhe.id]: web() }, storage: memoryStorage, permitTTL: 1, telemetry: "off" });
export const ACL = fhe.aclContractAddress; export const REGISTRY = fhe.registryAddress;

const ERRORS = ["error OnlyHolder()", "error OnlyExaminer()", "error WrongStatus()", "error BadTerms()", "error BadBatchSize()", "error DeadlineNotPassed()", "error AlreadyRecorded(bytes32 handle)", "error AccessNotGranted(bytes32 handle)", "error WrongAsk()", "error NothingToTotal(address recipient)"] as const;
export const MATTER_ABI = parseAbi(["struct Item { bytes32 amount; address counterparty; uint8 direction; }", "function accept(bytes32 opening)", "function register(Item[] items)", "function refuse(bytes32 handle, bytes32 reasonHash)", "function totalSplits(address[] recipients)", "function seal()", "function markDefaulted()", "function cancel()", "function status() view returns (uint8)", "function token() view returns (address)", ...ERRORS]);
export const FACTORY_ABI = parseAbi(["struct Terms { address token; address holder; uint8 ask; address subject; uint64 threshold; uint64 fromBlock; uint64 deadline; bytes32 termsHash; }", "function createMatter(Terms terms) returns (address)", "function mattersForHolder(address) view returns (address[])", "function mattersByExaminer(address) view returns (address[])", "event MatterCreated(address indexed matter, address indexed holder, address indexed examiner, Terms terms)", ...ERRORS]);
export const ACL_ABI = parseAbi(["function allow(bytes32 handle, address account)", "function multicall(bytes[] data) returns (bytes[])", "function persistAllowed(bytes32 handle, address account) view returns (bool)"]);
export const REGISTRY_ABI = parseAbi(["struct Pair { address tokenAddress; address confidentialTokenAddress; bool isValid; }", "function getTokenConfidentialTokenPairs() view returns (Pair[])"]);
