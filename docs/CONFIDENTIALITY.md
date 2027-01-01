# What stays encrypted, and who can decrypt it

## Who sees what

| Information | Public | Examiner | Holder |
|---|---|---|---|
| Addresses, times and number of transfers | Yes | Yes | Yes |
| The question, threshold and scope | Yes | Yes | Yes |
| Which wallet is examined, and which wallet asked | Yes | Yes | Yes |
| Which transfers were registered, refused or left out | Yes | Yes | Yes |
| Produced amounts (at or above the threshold) | No | Yes | Yes |
| Withheld amounts (below the threshold) | No | No. Only that each is below the threshold | Yes |
| Withheld payments to one recipient, added up | No | Only if the total reaches the threshold | Yes |
| Number of transfers meeting the rule | No | Yes | Yes |
| The answer to a yes or no question | No | Yes | Yes |
| Reasons for a refusal | No. Only a salted hash | Yes, from the holder | Yes |
| Whether the balances reconcile | Yes | Yes | Yes |
| Wallet balance | No | No | Yes |

The public can see that a transfer was registered. It cannot see whether that transfer was produced or withheld.

## Asking for less

Each matter asks one thing. Three of the four questions show the examiner no amount at all:

| Question | What the examiner learns |
|---|---|
| Show me the large payments | Each amount at or above the threshold, and totals for split payments |
| Did everything paid out reach a figure? | Yes or no |
| Did payments to one address reach a figure? | Yes or no |
| Does the wallet hold a figure? | Yes or no, at the moment of the seal |

The address named in the third question is public, like the rest of the terms.

## How it is enforced

Every amount is a ciphertext on chain, referred to by a handle. Zama's access control list (ACL) decides which address may decrypt or compute on each handle.

| Value | Who gets access | Where |
|---|---|---|
| Original transfer amount | The holder already has it. The holder grants it to the matter contract, never to the examiner | `register` checks both |
| Produced value, `select(amount >= threshold, amount, 0)` | Matter contract, examiner, holder | `register` |
| Opening and closing balance | The holder grants it to the matter contract | `accept`, `seal` |
| Running totals in, out, paid and withheld | Matter contract only | `register` |
| `answer` to a yes or no question | Matter contract, examiner, holder | `seal` |
| `splitTotal`, withheld payments to one recipient, or zero if they stay below the threshold | Matter contract, examiner, holder | `totalSplits` |
| `reconciled` | Everyone, but only once the matter is sealed | `seal` |

- `Matter` has no owner and no upgrade path. No function passes on an original amount.
- The test "the examiner has no access to an original amount" is in [contracts/test/Matter.ts](../contracts/test/Matter.ts). On testnet, the examiner had access to none of the five originals ([evidence/phase0](../evidence/phase0/README.md)).
- The web app has no server. Decrypted amounts stay in the tab's memory and are gone when it closes.
- A split total is worked out once for each recipient, and only after registration has closed. If it could be read while transfers were being added, the change between two readings would be one amount.
- A single withheld payment is always below the threshold, so a split total never stands for one payment.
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

- **Who examines whom.** Both addresses are public, whatever the result. The app suggests a new examiner wallet for each matter. Funding it from a known wallet links them again.
- **Several matters.** Matters with different thresholds or questions narrow an amount from both sides, including where examiners share results. Before accepting, the holder can see how closely each of their amounts could be worked out, counting earlier matters. The sum is done in their browser. It shows the least that could be deduced, because an examiner may know more from elsewhere.
- **Split totals.** A total tells the examiner more about the payments in it. With two payments, each must be more than the total less the threshold.
- **Wrapping and unwrapping.** Those amounts are public. A wrap followed by one transfer can give the transfer away.
- **Token observers.** The owner of a confidential token can appoint an observer who can read every holder's amounts, whatever Withheld does.
- **Refusal reasons.** The refusal is public, and the reason is not. The chain holds a hash of the reason and a random salt, so a short reason cannot be guessed from it. The holder sends the reason to the examiner in a link. Anyone who gets that link can read it.
- **Version 1 matters.** The first version published the number of transfers meeting the rule, and refusal reasons in full. Those records are permanent.
- **Lookups.** The RPC providers and Zama's relayer can see a visitor's network address and the matter they look up.

## Trust

Withheld relies on Zama's coprocessors to compute correctly and on its key-management network to decrypt only what the ACL allows. The checker verifies the key-management signatures on the public result against the contract on chain. See [LIMITATIONS.md](LIMITATIONS.md).
