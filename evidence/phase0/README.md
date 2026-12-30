# Phase 0 evidence

Status on 30 December 2026: **gate passed on chain 97.**

## The worked example on chain 97

Real transactions, synthetic amounts. Full record with every transaction hash: `result-testnet.json`.

| Item | Result |
|---|---|
| Matter | `0xaD0b54dE75bA09e44598D7bD8529C6D1b949963a` (the reference contract, before the factory existed) |
| Token | The official cUSDCMock |
| Examiner decrypted | 50,000, 0, 12,000, 0, 10,000 |
| Public result | `reconciled` true, `responsiveCount` 3, signatures accepted by the on-chain KMS verifier |
| Examiner access to the originals | None of the five |
| Gas | 6,152,758 in total. `register` used 1,466,658 for five transfers, about 293,000 each |
| Decryption time | 11.7 s public, 5.3 s examiner (one run) |
| Encrypting four amounts | 33.6 s, including the key download (one run) |

Rechecked separately from chain data: 12 of 12 receipts succeeded, the token has 5 transfers for this wallet between the start block and the seal, all 5 are registered, and a second public decryption gave the same values.

## Read from chain 97, or done against Zama's testnet services

| Item | Result |
|---|---|
| Official test token | cUSDCMock `0xbD875FBC6048461f703691793049Da082CeF9e78`, listed as valid by the wrappers registry |
| Underlying | USDCMock `0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC`, six decimals. `mint(address,uint256)` is public: 1,000,000 per call simulates, 10,000,000 reverts |
| Deployed source | Implementation `0xc2200ccdb8900a7678f0223528536332c2496795` is an exact Sourcify match. `ERC7984Upgradeable.sol` and `ConfidentialWrapper.sol` are identical to `zama-ai/protocol-apps` commit `6226ea3` |
| ACL `multicall` | Works on the deployed ACL (`ACL v0.5.0`), simulated by `eth_call` |
| RPC with logs and archive state | `https://bsc-testnet-rpc.publicnode.com`, no key: 10,000 blocks per `eth_getLogs`, state readable 5,000,000 blocks back |
| Second log source | `https://97.rpc.thirdweb.com`, no key: 1,000 blocks per call, rate-limited |
| Public decryption | 7.3 s for one existing public value. The on-chain KMS verifier accepted the signatures (13 signers, threshold 7) |
| Encrypted input | 21 s, including the first key download |
| Private decryption | A wallet with no access was refused |

These were one-off runs, not benchmarks.

## Simulated on a local fork of chain 97

Run before the testnet run. The fork uses Zama's deployed contracts but cannot decrypt. These scripts use `Phase0Matter`, an unchanged copy of the reference contract.

| Item | Result | File |
|---|---|---|
| Worked example, all 12 transactions | Succeeded, 6,152,602 gas in total | `rehearsal-fork.json` |
| `register`, 5 transfers | 1,466,634 gas, about 293,000 each | `rehearsal-fork.json` |
| `register`, 20 and 30 items | Succeeded, about 247,000 and 243,000 gas each | `limits-fork-20.json`, `limits-fork-30.json` |
| `register`, 35 and 40 items | Reverted with `HCUTransactionDepthLimitExceeded` (`0xfc344870`) | `limits-fork-35.json`, `limits-fork-40.json` |
