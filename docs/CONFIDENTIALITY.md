# What stays encrypted, and who can decrypt it

## Who sees what

| Information | Public | Examiner | Holder |
|---|---|---|---|
| Addresses, times and number of transfers | Yes | Yes | Yes |
| Threshold and scope | Yes | Yes | Yes |
| Which transfers were registered, refused or left out | Yes | Yes | Yes |
| Produced amounts (at or above the threshold) | No | Yes | Yes |
| Withheld amounts (below the threshold) | No | No. Only that each is below the threshold | Yes |
| Number of transfers meeting the rule | Yes | Yes | Yes |
| Whether the balances reconcile | Yes | Yes | Yes |
| Wallet balance | No | No | Yes |

The public can see that a transfer was registered. It cannot see whether that transfer was produced or withheld.

## How it is enforced

Every amount is a ciphertext on chain, referred to by a handle. Zama's access control list (ACL) decides which address may decrypt or compute on each handle.

| Value | Who gets access | Where |
|---|---|---|
| Original transfer amount | The holder already has it. The holder grants it to the matter contract, never to the examiner | `register` checks both |
| Produced value, `select(amount >= threshold, amount, 0)` | Matter contract, examiner, holder | `register` |
| Opening and closing balance | The holder grants it to the matter contract | `accept`, `seal` |
| Running totals in and out | Matter contract | `register` |
| `reconciled` and `responsiveCount` | Everyone, but only once the matter is sealed | `seal` |

- `Matter` has no owner and no upgrade path. No function passes on an original amount.
- The test "the examiner has no access to an original amount" is in [contracts/test/Matter.ts](../contracts/test/Matter.ts). On testnet, the examiner had access to none of the five originals ([evidence/phase0](../evidence/phase0/README.md)).
- The web app has no server. Decrypted amounts stay in the tab's memory and are gone when it closes.
- Written terms stay off chain. Only their hash is recorded.

## Why encryption is needed here

The rule has to be applied to amounts the examiner must not see, and the result has to be something the holder cannot fake. With plaintext amounts there would be nothing to withhold. If the holder computed the result privately, the examiner would have to trust it. Computing on the ciphertext the token itself recorded removes that choice: the holder picks which transfers to register, but not what the rule says about them.

## Compared with a viewing permission

Zama's [viewing permissions](https://www.zama.org/post/selective-disclosure-with-the-zama-protocol) let a chosen address read a holder's balances and transfer amounts for one token until the permission expires or is revoked.

| | Viewing permission | Withheld |
|---|---|---|
| What the reader sees | Every amount for that token | Amounts that meet the agreed rule |
| Use it when | The reader may see everything | Some amounts are outside what was agreed, privileged or commercially sensitive |
| Can access be withdrawn | Yes | No |
| Can other people check the result | Not without access of their own | Yes, with no wallet |

If the reader is entitled to everything, use a viewing permission. It is simpler.

## What can still leak

- **The count.** The number of transfers meeting the rule is public. In a matter with one transfer, or where all or none met the rule, that tells the public which side of the threshold each one fell.
- **Several matters.** Matters with different thresholds narrow an amount from both sides, including where examiners share results. Matters that differ by one transfer reveal which side of the threshold it fell, through the public count. The app warns the holder when earlier matters exist on the same token.
- **Wrapping and unwrapping.** Those amounts are public. A wrap followed by one transfer can give the transfer away.
- **Token observers.** The owner of a confidential token can appoint an observer who can read every holder's amounts, whatever Withheld does.
- **Refusal reasons.** They are public and permanent. The app says so before the holder writes one.
- **Lookups.** The RPC providers and Zama's relayer can see a visitor's network address and the matter they look up.

## Trust

Withheld relies on Zama's coprocessors to compute correctly and on its key-management network to decrypt only what the ACL allows. The checker verifies the key-management signatures on the public result against the contract on chain. See [LIMITATIONS.md](LIMITATIONS.md).
