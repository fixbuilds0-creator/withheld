# Path to mainnet

Withheld runs on BNB Smart Chain testnet (chain 97) and has never been deployed to mainnet (chain 56). This is what would have to happen first.

Gas is from the version 2 testnet run on 1 January 2027, in [evidence/phase5](../evidence/phase5/README.md). Other measurements are from 30 December 2026, in [evidence/phase4](../evidence/phase4/README.md).

## Summary

| Item | Status | What is left |
|---|---|---|
| Zama on BNB Smart Chain mainnet | Not launched | Zama [plans it for Q1 2027](https://www.zama.org/post/zama-is-now-multichain-bringing-confidentiality-to-the-bnb-chain-ecosystem) |
| Contracts | Chain 56 is already covered by the Zama config they use | Audit, then deploy |
| Checker and web app | Fixed to chain 97 | Add chain 56 addresses and a chain setting |
| Transfer logs | Free testnet providers are enough | **A paid archive provider, and a way to keep its key out of the browser** |
| Gas | Small | Nothing |
| Zama protocol fees | Not measured | Confirm the rates and who pays |

## Zama

`ZamaBscConfig` in `@fhevm/solidity` 0.14.9 already lists chain 56, and there is code at all three addresses it names. Zama has not announced a launch, so Withheld would wait for that and for a confidential token in Zama's mainnet registry.

## Audit

The contracts are unaudited. An audit should come before any real data, because a holder's grant is permanent and a mistake could not be undone. The scope is small: two contracts, with no owner and no upgrade path. It should look hardest at:

- any route by which an original amount or running total could reach someone other than the holder
- arithmetic on encrypted totals, including the change from 64 to 128 bits
- the timing of the grant, the seal and transfers in the same block
- what several matters over one wallet reveal together

The checker needs a review too, because the verdict depends on it.

## Gas

From the six-transfer `split` matter on testnet, priced at the 0.05 gwei that chain 56 reported:

| | Gas | BNB |
|---|---|---|
| Whole matter, six transfers | 4,620,593 | 0.000231 |
| Paid by the examiner (create, add up split payments) | 2,102,286 | 0.000105 |
| Paid by the holder (accept, grant, register, seal) | 2,518,307 | 0.000126 |
| **Each extra transfer** (grant and register) | 310,590 | 0.000016 |
| Whole matter, question about one address | 3,304,519 | 0.000165 |
| Whole matter, balance question | 2,170,046 | 0.000109 |

The figure for an extra transfer is the difference between the `split` matter (six transfers) and the `omission` matter (five). `register` alone averaged about 318,000 gas for each of the six, because that average includes the fixed cost of the call. These are testnet gas figures. Mainnet gas use should be close, but has not been measured.

A wallet with 1,000 transfers in scope would need at least 67 `register` calls. The app works through them in order, but nobody has run a matter that large.

## Zama fees

Zama [charges for](https://docs.zama.org/protocol/zama-protocol-litepaper) checking new encrypted inputs and for decryption, not for computing on ciphertext. Withheld creates no new encrypted inputs. It uses amounts already on chain. That leaves decryption:

- one for each registered transfer, when the examiner opens the results, or one for the answer to a yes or no question
- one for each split total the examiner opens
- one for the public result, each time someone checks a matter

The litepaper lists $0.001 to $0.10 per decryption. At those rates, opening five transfers and one public check would cost $0.006 to $0.60. The rates may differ on BNB Smart Chain, so confirm them before launch. The signed public result could be stored so that repeat checks do not ask for it again.

## RPC and logs

This is the largest engineering gap.

- The checker needs every log in scope, plus the state of the token just before the start block.
- On chain 56, the free provider used on testnet refused logs one day old and asked for a personal token.
- Chain 56 produced a block every 0.45 seconds, or about 5.8 million blocks in 30 days. At 10,000 blocks per request, that is 576 requests for each of three log filters.

What to build:

1. Use two archive providers from different companies.
2. Put a small read-only proxy in front of them, so no key ships in the web page. Limit it to the calls the checker makes.
3. Keep the option for reviewers to use their own provider. The command line tool already has it.
4. Use an indexer for speed if needed, but still compare it with raw logs. An index should not be the source of a verdict.

## Before real matters

- Audit fixed and published.
- A trial with synthetic data on mainnet, with volumes close to a real case.
- Legal review of the written terms and the report wording in each jurisdiction where it is used.
- Written guidance for holders on repeated matters and permanent grants.
