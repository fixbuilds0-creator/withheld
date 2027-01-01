# Phase 2 evidence

> This is the record for version 1 of the contracts. Version 2 is in [phase5](../phase5/README.md). The version 1 source and the scripts used here (`contracts/scripts/deploy.ts` and `matters.ts`) are in the repository at commit `8771254`.

Status on 30 December 2026: **three matters completed on chain 97. The checker gave the expected verdict for each, and repeat runs gave the same findings hash.** All amounts are synthetic.

The three matters cover the same five transfers, from the Phase 0 worked example. Only the holder's production differs.

| Matter | What the holder did | Verdict | Checks that failed | Report |
|---|---|---|---|---|
| [`0x12e2...B366`](https://testnet.bscscan.com/address/0x12e220B01C808D94aD7d4dC4992d8E50D0fdB366) | Registered all five transfers | `COMPLETE` | None | [complete](complete/report.json) |
| [`0x0014...A5c3`](https://testnet.bscscan.com/address/0x0014D15b70865d9fAB3f3406896c2538eDc1A5c3) | Left out one payment and said nothing | `INCOMPLETE` | One transfer missing; balances do not reconcile | [omission](omission/report.json) |
| [`0xBCD0...ea50`](https://testnet.bscscan.com/address/0xBCD0D2314D22F8D0482F08aFF841C09D5c10ea50) | Refused that payment and gave a reason | `INCOMPLETE` | One transfer refused; balances do not reconcile | [refusal](refusal/report.json) |

The omitted payment is named by its transaction, `0xccb18122f26c1e8dda70afa52d45226ceff811de70c735780d6d919620255604`.

| Matter | Findings hash (SHA-256) |
|---|---|
| Complete | `0x9756ad8ee303448c42188bff64e81c16d7f2cc9b27964b58b058ded787fcb3c6` |
| Omission | `0xd588e0f6aef04c3b78de63a391879e2f3d80ce1bc386b8719e0d82985b383b87` |
| Refusal | `0xb1cf216d226659b68d4740b60f938a4ca09bda4d770e070318756105f637d9ab` |

Each hash came out the same in three runs: once from `contracts/scripts/matters.ts` and twice from the CLI. Both log sources returned the same transfers.

## Reproduce

No wallet or key is needed.

```
cd checker
npm ci
npm run withheld -- verify 0x0014D15b70865d9fAB3f3406896c2538eDc1A5c3
```

Compare the findings hash with the table. The exit code is 1, because the verdict is `INCOMPLETE`.

## Files

| File | Contents |
|---|---|
| `matters-testnet.json` | Transaction hashes, blocks and gas for all 16 transactions (4,365,669 gas from the examiner, 5,677,271 from the holder) |
| `*/report.json`, `*/report.html` | Public reports written by the CLI |
| `*/amounts.json` | What the examiner decrypted. Published only because the data is synthetic |
| `rehearsal-fork.json` | A **simulated** rehearsal on a local fork, where decryption is not possible |

All three matters are source-verified on Sourcify with an exact match: `../phase1/sourcify.json`. Checker tests: 27 pass on a simulated chain.
