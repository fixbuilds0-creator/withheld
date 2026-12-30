# Phase 4 evidence

## Mainnet readiness

Measured on 30 December 2026 with [mainnet-readiness.mjs](mainnet-readiness.mjs). It only reads public data: no key, no transaction, and nothing was deployed to chain 56. Full output: [mainnet-readiness.json](mainnet-readiness.json).

| Item | Result |
|---|---|
| Gas price reported by chain 56 | 0.05 gwei |
| Seconds per block on chain 56 | 0.45, over the last 100 blocks |
| Code at Zama's chain 56 addresses, from `@fhevm/solidity` 0.14.9 | Present at all three |
| Free provider on chain 56, logs for the last 1,000 blocks | Accepted |
| Same provider, 1,000 blocks of logs from one day and one month ago | Refused: "Archive requests require a personal token" |
| Gas for the complete five-transfer matter (from phase 2) | 3,507,529 |
| Gas for one more transfer | 265,894 |

Gas for one more transfer is the difference between the complete matter (five transfers) and the omission matter (four), for the grant and register steps.

```
node evidence/phase4/mainnet-readiness.mjs
```
