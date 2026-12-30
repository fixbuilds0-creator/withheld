# Phase 1 evidence

Status on 30 December 2026: **deployed on chain 97. The factory is source-verified on BscScan and Sourcify.**

| Item | Result |
|---|---|
| MatterFactory | `0xD32bb3fcC46D2ff0b8F3b6fD6AAC8e2EF91Ac917`, block 151482821, 1,912,489 gas |
| Check matter | `0xcD1F44A8B7928fF3eec837731a15Cc16FBaE6b69`, created through the factory (1,489,423 gas), then cancelled (44,337 gas) |
| Transaction hashes | `contracts/deployments/97.json` |
| Bytecode | A build from a clean clone is identical to the factory's code on chain (`npm run check:build`) |
| Sourcify | Exact match for both contracts and for the three Phase 2 matters, `sourcify.json` |
| BscScan | [Exact match for the factory](https://testnet.bscscan.com/address/0xD32bb3fcC46D2ff0b8F3b6fD6AAC8e2EF91Ac917#code). Its verified source includes `Matter.sol`. BscScan does not mark matters created by the factory as verified automatically, and none has been submitted there yet |
| Tests | 23 pass on the local FHE simulator |

`*.standard-input.json` is the compiler input for BscScan's "Standard-Json-Input" upload, solc 0.8.27+commit.40a35a09.
