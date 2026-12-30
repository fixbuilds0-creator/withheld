// Chain 97 and a local fork of it. The FHE mock plugin is deliberately absent: it would replace
// Zama's deployed contracts with local mocks.
import hardhatEthers from "@nomicfoundation/hardhat-ethers";
import hardhatKeystore from "@nomicfoundation/hardhat-keystore";
import { configVariable, defineConfig } from "hardhat/config";

const RPC = process.env.BSC_TESTNET_RPC ?? "https://bsc-testnet-rpc.publicnode.com";

export default defineConfig({
  plugins: [hardhatEthers, hardhatKeystore],
  solidity: {
    version: "0.8.27",
    // One compiler job per contract, so a clean build gives exactly the deployed bytecode, metadata included.
    isolated: true,
    settings: { evmVersion: "cancun", optimizer: { enabled: true, runs: 800 } },
  },
  chainDescriptors: { 97: { name: "BNB Smart Chain Testnet", hardforkHistory: { cancun: { blockNumber: 0 } } } },
  networks: {
    bscTestnet: {
      type: "http",
      chainId: 97,
      url: RPC,
      accounts: [configVariable("WITHHELD_HOLDER_KEY"), configVariable("WITHHELD_EXAMINER_KEY")],
    },
    // Simulated. Public test mnemonic on an unusual path, so the accounts have no history on chain 97.
    bscFork: {
      type: "edr-simulated",
      chainId: 97,
      hardfork: "prague",
      // A pinned block lets Hardhat cache remote state between runs.
      forking: { url: RPC, ...(process.env.FORK_BLOCK ? { blockNumber: Number(process.env.FORK_BLOCK) } : {}) },
      accounts: { mnemonic: "test test test test test test test test test test test junk", path: "m/44'/60'/97'/7", count: 2 },
    },
  },
});
