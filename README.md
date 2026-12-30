# Withheld

> Viewing keys show what someone chose to disclose. Withheld proves what they left out.

Confidential tokens hide payment amounts. When a holder has to disclose records to an opposing expert, auditor or liquidator, the recipient cannot tell whether something relevant was held back. Withheld closes that gap for one known wallet and one token.

**[Open the live app](https://fixbuilds0-creator.github.io/withheld/)**, or go straight to [a matter with a payment left out](https://fixbuilds0-creator.github.io/withheld/verify/0x0014D15b70865d9fAB3f3406896c2538eDc1A5c3). Neither needs a wallet.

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

1. The examiner proposes a matter: token, wallet, start block, threshold, deadline and a hash of the written terms.
2. The holder accepts, then grants the matter contract access to each encrypted transfer amount.
3. The contract computes `select(amount >= threshold, amount, 0)` on ciphertext. The examiner can decrypt that result, never the original.
4. The holder seals the matter. The contract reads the closing balance from the token and tests, under encryption, that `opening + in = out + closing`.
5. An independent checker compares every public transfer log with what was registered.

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
| MatterFactory | [`0xD32bb3fcC46D2ff0b8F3b6fD6AAC8e2EF91Ac917`](https://testnet.bscscan.com/address/0xD32bb3fcC46D2ff0b8F3b6fD6AAC8e2EF91Ac917) |
| Token used | [`0xbD875FBC6048461f703691793049Da082CeF9e78`](https://testnet.bscscan.com/address/0xbD875FBC6048461f703691793049Da082CeF9e78), Zama's cUSDCMock |

Source verification results are in [evidence/phase1](evidence/phase1/README.md).

## Web app

**Live:** https://fixbuilds0-creator.github.io/withheld/

[Check a matter with a payment left out](https://fixbuilds0-creator.github.io/withheld/verify/0x0014D15b70865d9fAB3f3406896c2538eDc1A5c3). No wallet needed.

To run it on your own computer:

```
cd web
npm ci
npm run dev
```

Open http://localhost:5178.

| Page | What it does | Wallet |
|---|---|---|
| Verify | Checks a matter live in the browser, with the same code as the command line tool | No |
| Holder | Shows what the examiner will learn, then guides the holder through access, registration, refusals and sealing | Yes |
| Examiner | Proposes a matter, follows its progress, and opens the produced amounts | Yes |
| Limits | Who sees what, and what this cannot do | No |
| Docs | The four documents above | No |

It is a static site with no server and no API key. The browser talks to public RPC providers and Zama's relayer. Decrypted amounts stay in the tab's memory. What has been tested is in [evidence/phase3](evidence/phase3/README.md).

## Check a matter from the command line

Needs no wallet and no key. It reads the public logs from two RPC providers and asks Zama's relayer for the public result.

```
cd checker
npm ci
npm run withheld -- verify <matter address> --out report
```

Three matters on testnet to try. They cover the same five synthetic transfers:

| Matter | Verdict |
|---|---|
| `0x12e220B01C808D94aD7d4dC4992d8E50D0fdB366` | `COMPLETE` |
| `0x0014D15b70865d9fAB3f3406896c2538eDc1A5c3` | `INCOMPLETE`: one payment was left out, and the checker names it |
| `0xBCD0D2314D22F8D0482F08aFF841C09D5c10ea50` | `INCOMPLETE`: the holder refused one payment |

Results and hashes are in [evidence/phase2](evidence/phase2/README.md).

| Verdict | Exit code | Meaning |
|---|---|---|
| `COMPLETE` | 0 | Every check passed |
| `INCOMPLETE` | 1 | At least one failure was proven, and each is listed |
| `UNVERIFIED` | 2 | Something could not be checked, and it says what |

It writes `report.json` and a printable `report.html`. The findings hash leaves out the run time and RPC sources, so two reviewers can compare it. `npm run withheld -- check report/report.json` shows whether a saved report was altered. An examiner can add their decrypted amounts with `--amounts`; they stay on their computer and out of the findings hash.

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
- Wrapping and unwrapping amounts are public.
- It relies on Zama's coprocessors and key-management network.
- It is not legal advice.

More detail is in [docs/LIMITATIONS.md](docs/LIMITATIONS.md).

## Licence

[MIT](LICENSE). Dependencies keep their own licences: Zama's `@fhevm/*` and `@zama-fhe/sdk` packages are BSD-3-Clause-Clear, and OpenZeppelin's contracts, Hardhat, ethers, viem, wagmi, React and marked are MIT. The Host Grotesk font is under the SIL Open Font License, copied in [web/public/font-licences.txt](web/public/font-licences.txt).
