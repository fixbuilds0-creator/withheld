import fhevmPlugin from "@fhevm/hardhat-plugin-v3";
import hardhatEthers from "@nomicfoundation/hardhat-ethers";
import hardhatMocha from "@nomicfoundation/hardhat-mocha";
import { defineConfig } from "hardhat/config";

export default defineConfig({
  plugins: [hardhatEthers, hardhatMocha, fhevmPlugin],
  solidity: {
    version: "0.8.27",
    // One compiler job per contract, so a clean build gives exactly the deployed bytecode, metadata included.
    isolated: true,
    settings: { evmVersion: "cancun", optimizer: { enabled: true, runs: 800 } },
  },
});
