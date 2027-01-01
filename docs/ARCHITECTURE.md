# Architecture

```mermaid
flowchart LR
  E[Examiner] -- terms --> F[MatterFactory]
  F -- creates --> M[Matter]
  H[Holder] -- grants access to amounts --> A[Zama ACL]
  H -- registers handles, seals --> M
  M -- computes on ciphertext --> Z[Zama coprocessors]
  T[ERC-7984 token] -- public transfer logs --> C[Checker]
  M -- registrations --> C
  Z -- signed public result --> C
  C --> V[COMPLETE, INCOMPLETE or UNVERIFIED]
```

| Part | Where | Job |
|---|---|---|
| Contracts | [contracts/contracts](../contracts/contracts) | `MatterFactory` creates matters and records which are genuine. `Matter` asks one question about one wallet and token |
| Checker | [checker/src](../checker/src) | A TypeScript library and command line tool that compares the logs with the registrations |
| Web app | [web/src](../web/src) | A static site. The Verify page runs the same checker code in the browser |
| Evidence | [evidence](../evidence) | Testnet results, transaction hashes and scripts behind the numbers in these documents |

## A matter, step by step

| Step | Who | What happens on chain |
|---|---|---|
| Propose | Examiner | `createMatter` fixes the question, token, wallet, threshold, start block, deadline and terms hash. None can be changed later |
| Accept | Holder | `accept` records the encrypted opening balance, or zero for a new wallet |
| Grant | Holder | One ACL `multicall` gives the matter access to the chosen amounts and the closing balance |
| Register | Holder | `register` takes up to 15 transfers and adds each to encrypted running totals. When the examiner asked for amounts, it also computes `select(amount >= threshold, amount, 0)` |
| Refuse | Holder | Optional. `refuse` records a refusal and a salted hash of the reason |
| Seal | Holder | `seal` reads the closing balance from the token and tests `opening + in = out + closing` under encryption. That result becomes public. A yes or no question is answered here, for the examiner and holder only |
| Add up | Examiner | Optional. `totalSplits` totals the withheld payments to one recipient, and produces the total only if it reaches the threshold |
| Open | Examiner | Signs one permit and decrypts the produced amounts, the totals or the answer |
| Check | Anyone | Runs the checker, in the browser or from the command line |

An unanswered proposal can be cancelled by the examiner. A matter not sealed by its deadline can be marked defaulted.

A balance question has no transfers to register. The holder grants access to the current balance and seals.

## How the checker decides

It reads the token's `ConfidentialTransfer` logs from the start block to the exact log position of the seal, then runs these checks:

1. The factory recognises the matter. If not, nothing else it says is read.
2. The matter is sealed.
3. Every block in scope was read, and a second provider did not return different transfers. If the second provider is unavailable, the report says so.
4. No in-scope transfer is missing.
5. No transfer was refused.
6. Every registered amount matches a transfer in scope.
7. No amount covers two transfers.
8. Each registered direction matches the log.
9. Each registered counterparty matches the log.
10. The opening balance is the one the token held just before the start block.
11. The balances reconcile, with valid key-management signatures.

For a balance question, checks 3 to 11 do not apply. The contract read the balance from the token itself, so there is no list to compare.

A proven failure gives `INCOMPLETE`. Anything that could not be checked gives `UNVERIFIED`, never a pass. The same evidence always gives the same findings hash.

## Decisions

| Decision | Reason |
|---|---|
| The contract does not try to detect omissions by itself | Contracts cannot read event logs |
| The closing balance is read from the token, not supplied | The holder cannot choose a convenient one. A transfer that arrives before the seal blocks it until it is registered |
| No owner, no upgrades | The holder's grant is permanent, so the code it is granted to must not change |
| The factory keeps a list of genuine matters | A look-alike contract could leak whatever it is granted |
| 15 transfers in each `register` call | Zama limits encrypted work per transaction. On a fork, 18 payments to one recipient passed and 20 reverted ([evidence/phase5](../evidence/phase5/README.md)) |
| One question in each matter | The holder can weigh one thing at a time, and the contract stays small |
| Split totals wait until registration has closed | The change between two running totals would be one amount |
| The checker still reads version 1 matters | Their records are permanent, and their findings hashes must not change |
| A static site with no server | There is nowhere for decrypted amounts to be collected |
| Two independent log providers | One provider could drop a log |

## Tests

| Suite | What it covers |
|---|---|
| [contracts/test](../contracts/test) | Matter logic, questions, split totals, threshold edges, batching, deadlines and same-block ordering, on a local FHE simulator |
| [checker/test](../checker/test) | Omissions, refusals, wrong directions, dropped logs, RPC failures and tampered reports, on a simulated chain |
| [web/test](../web/test) | The order of the holder's steps, what could be worked out from several matters, and these documents |

The simulators do not replace the testnet runs in [evidence](../evidence).
