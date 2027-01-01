# Withheld

> Viewing keys show what someone chose to disclose. Withheld proves what they left out.

Confidential tokens hide payment amounts. When a holder has to disclose records to an opposing expert, auditor or liquidator, the recipient cannot tell whether something relevant was held back. Withheld closes that gap for one known wallet and one token.

**[Open the live app](https://fixbuilds0-creator.github.io/withheld/)**, or go straight to [a matter with a payment left out](https://fixbuilds0-creator.github.io/withheld/verify/0x62b6171a21C8bE8Ffe9e1D0f025CD1412CdDaD3e). Neither needs a wallet.

**Status:** working on BNB Smart Chain testnet, from proposing a matter to checking it. Unaudited, and not for real data.

| Document | What it covers |
|---|---|
| [Confidentiality](docs/CONFIDENTIALITY.md) | What stays encrypted, who can decrypt it, and what can still leak |
| [Limitations](docs/LIMITATIONS.md) | What Withheld cannot do, with the test that shows why the log comparison is needed |
| [Architecture](docs/ARCHITECTURE.md) | The parts, a matter step by step, and how the verdict is reached |
| [Path to mainnet](docs/MAINNET.md) | Audit, RPC, gas per transfer, fees and Zama's timetable |

It is meant for opposing experts, auditors and liquidators who receive records, and for the companies and people who have to hand them over.

**Why not a viewing permission?** Zama's viewing permissions show the reader every amount for a token. That is the simpler choice when the reader is entitled to everything. Withheld is for when they are not: it shows what was agreed, and proves nothing in scope was skipped. [More on the difference](docs/CONFIDENTIALITY.md#compared-with-a-viewing-permission).

## How it works

1. The examiner proposes a matter: one question, token, wallet, start block, threshold, deadline and a hash of the written terms.
2. The holder accepts, then grants the matter contract access to each encrypted transfer amount.
3. The contract computes `select(amount >= threshold, amount, 0)` on ciphertext. The examiner can decrypt that result, never the original. For a yes or no question, only the answer is produced.
4. The holder seals the matter. The contract reads the closing balance from the token and tests, under encryption, that `opening + in = out + closing`.
5. An independent checker compares every public transfer log with what was registered.

**The examiner can ask for an answer instead of amounts:** did everything paid out reach a figure, did payments to one address reach a figure, or does the wallet hold a figure. They learn yes or no.

**Splitting a payment does not hide it.** Withheld payments to one recipient are added up under encryption. The examiner sees the total only if it reaches the threshold.

**The holder sees the cost before agreeing.** The app works out, in their browser, how closely each of their amounts could be pinned down by this matter and any earlier ones.

Worked example with a threshold of 10,000, run on testnet with synthetic amounts:

| Transfer | Real amount | Examiner sees |
|---|---|---|
| In | 50,000 | 50,000 |
| Out 1 | 900 | 0 |
| Out 2 | 12,000 | 12,000 |
| Out 3 | 9,999 | 0 |
| Out 4 | 10,000 | 10,000 |

The transaction hashes and results are in [evidence/phase0](evidence/phase0/README.md).

## Deployment (chain 97)

| Contract | Address |
|---|---|
| MatterFactory | [`0x614605F1b126AEaACd3892D7F282A6AE9c0C8d79`](https://testnet.bscscan.com/address/0x614605F1b126AEaACd3892D7F282A6AE9c0C8d79) |
| MatterFactory, version 1 | [`0xD32bb3fcC46D2ff0b8F3b6fD6AAC8e2EF91Ac917`](https://testnet.bscscan.com/address/0xD32bb3fcC46D2ff0b8F3b6fD6AAC8e2EF91Ac917). Its matters can still be checked |
| Token used | [`0xbD875FBC6048461f703691793049Da082CeF9e78`](https://testnet.bscscan.com/address/0xbD875FBC6048461f703691793049Da082CeF9e78), Zama's cUSDCMock |

`npm run check:build` confirms that this source is what is deployed. Transactions, gas and results are in [evidence/phase5](evidence/phase5/README.md), and version 1 is in [evidence/phase1](evidence/phase1/README.md).

## Web app

**Live:** https://fixbuilds0-creator.github.io/withheld/

[Check a matter with a payment left out](https://fixbuilds0-creator.github.io/withheld/verify/0x62b6171a21C8bE8Ffe9e1D0f025CD1412CdDaD3e). No wallet needed.

To run it on your own computer:

```
cd web
npm ci
npm run dev
```

Open http://localhost:5178.

| Page | What it does | Wallet |
|---|---|---|
| Features | What Withheld does, with a testnet example for most features | No |
| Why us | How it compares with viewing permissions, viewing keys and other projects | No |
| Verify | Checks a matter live in the browser, with the same code as the command line tool | No |
| Holder | Shows what the examiner will learn, then guides the holder through access, registration, refusals and sealing | Yes |
| Examiner | Asks one question, follows its progress, and opens the amounts, totals or answer | Yes |
| Limits | Who sees what, and what this cannot do | No |
| Docs | The four documents above | No |

It is a static site with no server and no API key. The browser talks to public RPC providers and Zama's relayer. Decrypted amounts stay in the tab's memory. What has been tested is in [evidence/phase3](evidence/phase3/README.md) for version 1 and [evidence/phase5](evidence/phase5/README.md) for version 2.

## Check a matter from the command line

Needs no wallet and no key. It reads the public logs from two RPC providers and asks Zama's relayer for the public result.

```
cd checker
npm ci
npm run withheld -- verify <matter address> --out report
```

Six matters on testnet to try. They cover the same six synthetic transfers:

| Matter | Verdict |
|---|---|
| `0x2C85023a96dC086ba8298c4Cf5761E2b43272a9D` | `COMPLETE`: includes one payment split into three |
| `0x62b6171a21C8bE8Ffe9e1D0f025CD1412CdDaD3e` | `INCOMPLETE`: one payment was left out, and the checker names it |
| `0x0D51594B89e8De872a382f07607c15cA5FD9F1CF` | `INCOMPLETE`: the holder refused one payment |
| `0x9D008BD6637563Df089e4Cd2314a1A363772d905` | `COMPLETE`: a yes or no question about payments to one address |
| `0x089b8aA6776f43dDc3738A5917E076dEf82dA38c` | `COMPLETE`: a yes or no question about everything paid out |
| `0xB3c496ECE121D1BB67c34a264fcF2DE18eEc601c` | `COMPLETE`: a yes or no question about the balance |

Results and hashes are in [evidence/phase5](evidence/phase5/README.md).

| Verdict | Exit code | Meaning |
|---|---|---|
| `COMPLETE` | 0 | Every check passed |
| `INCOMPLETE` | 1 | At least one failure was proven, and each is listed |
| `UNVERIFIED` | 2 | Something could not be checked, and it says what |

It writes `report.json` and a printable `report.html`. The findings hash leaves out the run time and RPC sources, so two reviewers can compare it. `npm run withheld -- check report/report.json` shows whether a saved report was altered. An examiner can add their decrypted results with `--amounts`; they stay on their computer and out of the findings hash.

## Run the tests

Needs Node 22.23.4 or later. The contract tests use a local FHE simulator and the checker tests a simulated chain, so they need no wallet, key or network.

```
cd contracts
npm ci
npm test

cd ../checker
npm ci
npm test

cd ../web
npm ci
npm test
```

To confirm that this source is what is deployed (reads one public RPC, no key needed):

```
npm run compile
npm run check:build
```

## Limits

- It covers one known wallet and one token. It cannot reveal an undisclosed wallet.
- The contract cannot read event logs, so omissions that cancel out pass the balance check. Comparing the token's public logs with the registered transfers catches them.
- A holder's grant is permanent. Only grant access to a matter that `MatterFactory.isMatter` recognises.
- Repeated matters over the same wallet can narrow down a withheld amount.
- Payments split between several recipients can still stay below the threshold.
- Anyone can see which wallet was examined and which wallet asked.
- Wrapping and unwrapping amounts are public.
- It relies on Zama's coprocessors and key-management network.
- It is not legal advice.

More detail is in [docs/LIMITATIONS.md](docs/LIMITATIONS.md).

## Licence

[MIT](LICENSE). Dependencies keep their own licences: Zama's `@fhevm/*` and `@zama-fhe/sdk` packages are BSD-3-Clause-Clear, and OpenZeppelin's contracts, Hardhat, ethers, viem, wagmi, React and marked are MIT. The Host Grotesk font is under the SIL Open Font License, copied in [web/public/font-licences.txt](web/public/font-licences.txt).
