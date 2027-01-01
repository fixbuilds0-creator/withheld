# Phase 1 evidence

> This is the record for version 1 of the contracts. Version 2 is in [phase5](../phase5/README.md). The version 1 source and the scripts used here (`contracts/scripts/deploy.ts` and `matters.ts`) are in the repository at commit `8771254`.

Status on 30 December 2026: **deployed on chain 97. The factory is source-verified on BscScan and Sourcify.**

| Item | Result |
|---|---|
| MatterFactory | `0xD32bb3fcC46D2ff0b8F3b6fD6AAC8e2EF91Ac917`, block 151482821, 1,912,489 gas |
| Check matter | `0xcD1F44A8B7928fF3eec837731a15Cc16FBaE6b69`, created through the factory (1,489,423 gas), then cancelled (44,337 gas) |
| Transaction hashes | `contracts/deployments/97-v1.json` |
| Bytecode | A build from a clean clone is identical to the factory's code on chain (`npm run check:build` at commit `8771254`) |
| Sourcify | Exact match for both contracts and for the three Phase 2 matters, `sourcify.json` |
| BscScan | [Exact match for the factory](https://testnet.bscscan.com/address/0xD32bb3fcC46D2ff0b8F3b6fD6AAC8e2EF91Ac917#code). Its verified source includes `Matter.sol`. The Phase 2 [complete matter](https://testnet.bscscan.com/address/0x12e220B01C808D94aD7d4dC4992d8E50D0fdB366#code) is also an exact match. BscScan shows the source for the omission matter as a "similar match" |
| Tests | 23 pass on the local FHE simulator |

`*.standard-input.json` is the compiler input for BscScan's "Standard-Json-Input" upload, solc 0.8.27+commit.40a35a09.
