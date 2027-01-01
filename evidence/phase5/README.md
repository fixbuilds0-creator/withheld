# Phase 5 evidence: version 2

Status on 1 January 2027: **deployed on chain 97. Six matters completed, and the checker gave the expected verdict for each.** All amounts are synthetic.

Version 2 adds yes or no questions and totals for split payments. It also stops publishing the number of transfers meeting the rule and the text of refusal reasons.

## Testnet

| Item | Result |
|---|---|
| MatterFactory | [`0x614605F1b126AEaACd3892D7F282A6AE9c0C8d79`](https://testnet.bscscan.com/address/0x614605F1b126AEaACd3892D7F282A6AE9c0C8d79), block 151854180, 2,469,781 gas |
| Bytecode | The local build is identical to the code on chain (`npm run check:build`) |
| Sourcify | Exact match for the factory and all six matters, `sourcify.json` |
| Transfers | 60,000 in, then 12,000, 9,000, 9,500, 9,900 and 900 out. The 9,000, 9,500 and 9,900 went to one recipient |
| Gas | 14,251,171 from the examiner, which includes the factory, and 13,535,713 from the holder |

| Matter | Question | What the holder did | What the examiner opened | Verdict |
|---|---|---|---|---|
| [`0x2C85...2a9D`](https://testnet.bscscan.com/address/0x2C85023a96dC086ba8298c4Cf5761E2b43272a9D) [split](split/report.json) | Show transfers of 10,000 or more | Registered all six transfers | 60,000 and 12,000. Three smaller payments to one recipient total 28,400 | `COMPLETE` |
| [`0x62b6...aD3e`](https://testnet.bscscan.com/address/0x62b6171a21C8bE8Ffe9e1D0f025CD1412CdDaD3e) [omission](omission/report.json) | The same | Left out one of those three payments | 60,000 and 12,000. The other two total 18,900 | `INCOMPLETE` |
| [`0x0D51...F1CF`](https://testnet.bscscan.com/address/0x0D51594B89e8De872a382f07607c15cA5FD9F1CF) [refusal](refusal/report.json) | The same | Refused the 12,000 payment | 60,000, the total of 28,400 and the reason | `INCOMPLETE` |
| [`0x9D00...d905`](https://testnet.bscscan.com/address/0x9D008BD6637563Df089e4Cd2314a1A363772d905) [paid-to](paid-to/report.json) | Did payments to one address reach 25,000? | Registered all six | Yes | `COMPLETE` |
| [`0x089b...A38c`](https://testnet.bscscan.com/address/0x089b8aA6776f43dDc3738A5917E076dEf82dA38c) [paid-out](paid-out/report.json) | Did everything paid out reach 50,000? | Registered all six | No | `COMPLETE` |
| [`0xB3c4...601c`](https://testnet.bscscan.com/address/0xB3c496ECE121D1BB67c34a264fcF2DE18eEc601c) [balance](balance/report.json) | Does the wallet hold 10,000? | Granted access to the balance | Yes | `COMPLETE` |

| Matter | Findings hash (SHA-256) |
|---|---|
| split | `0xac2c1e206a0153dfb51ecad6cff8eb72d5a8469e267b4271f6d3896926fadc0b` |
| omission | `0xad51c0ec7ec7b4999e1c1b8c383884e98f47758e2b59771c2e239773f45690fc` |
| refusal | `0x0e6e86631e28c5c8436b29c99d27be4d621323797f8650d18679f2e3ead0700e` |
| paid-to | `0x0f70ed65c0b49c0c00b905f6cacd2353b57b6b92961596f76f0f9a205840541e` |
| paid-out | `0x5767099b7ba9b3d38477320b30cf627ac12a995727a5b77b76d4f2f93f9ae258` |
| balance | `0x7c404374995424830d3b61aebaaaa545ee949762bd1dbd378f62a7fd8053fca2` |

Each hash came out the same twice: once from `contracts/scripts/v2.ts` and once from the command line. The three version 1 matters, rechecked with the version 2 checker, still give the hashes published in [phase2](../phase2/README.md).

To check one yourself, with no wallet or key:

```
cd checker
npm ci
npm run withheld -- verify 0x62b6171a21C8bE8Ffe9e1D0f025CD1412CdDaD3e
```

## In the browser

On a **simulated** local fork, a stand-in wallet took all four question types through the Examiner and Holder pages, including a refusal, a split total and the holder's estimate. Decryption was replaced by a stand-in, because a fork cannot decrypt. The amounts and answers opened on testnet, in the table above, came from the script. Nobody has yet taken a version 2 matter through the browser on testnet with real wallets.

## Tests

Run on 1 January 2027. The contract tests use a local FHE simulator and the checker tests use a simulated chain.

| Suite | Result |
|---|---|
| Contracts | 44 pass |
| Checker | 40 pass |
| Web | 28 pass. Type check and production build succeed |

One contract run, started alongside several other jobs, had five failures. Its errors were not saved and the cause is not known. Every later run passed, including 18 repeat runs of the three affected files.

## Transfers in each `register` call

Measured on a **simulated** local fork of chain 97 at block 151850596. This is the worst case, where every transfer is a payment to the same address.

| Transfers | Asking for amounts | Asking about one address |
|---|---|---|
| 15 | Passed, 4,381,917 gas | Passed, 1,581,310 gas |
| 16 | Passed, 4,661,415 gas | Passed, 1,672,391 gas |
| 17 | Passed, 4,940,937 gas | Passed, 1,763,449 gas |
| 18 | Passed, 5,220,436 gas | Passed, 1,854,543 gas |
| 20 | Reverted | Reverted |

19 was not measured. The contract allows 15, which leaves a margin. Version 1 allowed 20, and the 128-bit totals in version 2 use more of Zama's limit.

These runs used a copy of the contract with its own cap raised to 40, so that Zama's limit was the one being reached. To repeat them, raise `MAX_BATCH` in `Matter.sol`, run `npm run limits:fork` in `contracts`, and put it back to 15.

## Rehearsal

`rehearsal-fork.json` is a **simulated** run of all six matters on a local fork. Encrypted results cannot be decrypted on a fork, so the balance test shows as not verified there. The testnet run above is the real one.

## Files

| File | Contents |
|---|---|
| `matters-testnet.json` | Transaction hashes, blocks and gas for every testnet transaction |
| `*/report.json`, `*/report.html` | Public reports |
| `*/opened.json` | What the examiner decrypted. Published only because the data is synthetic |
| `sourcify.json` | Source verification results |
| `*.standard-input.json` | Compiler input, solc 0.8.27+commit.40a35a09 |
| `limits-fork-*.json` | The measurements above |
| `rehearsal-fork.json` | The simulated rehearsal |
