# What Withheld cannot do

## Scope

- **One known wallet and one token.** It cannot reveal a wallet the holder never mentioned. `COMPLETE` means complete for that wallet, that token and those blocks.
- **From the start block to the seal.** Anything outside that range is not checked.
- **It proves amounts and completeness, not meaning.** It does not say who controls a counterparty address or what a payment was for.
- **Not for shielded pools.** The method depends on a public list of transfers. Where the list itself is hidden, it does not carry over directly.

## Questions and split payments

- **Payments split between several recipients can still pass.** Withheld payments are added up for each recipient address. Someone who pays one person through several addresses can stay below the threshold at each.
- **A balance question covers one moment.** Money can be moved in just before the seal and out again after. The examiner sees the yes or no, and the public logs show that transfers took place.
- **The answer is only as good as the record.** If a payment was left out, "no" may be wrong. The checker tells the examiner not to rely on the answer unless every check passed.
- **The contract trusts the recipient the holder names.** It cannot read the logs. The checker compares each named recipient with the log and fails the matter if they differ.

## The balance check is not enough by itself

The contract cannot read event logs. If a holder leaves out one payment in and one payment out of the same size, the balances still reconcile and the contract is satisfied.

The checker catches this because it compares the token's public logs with what was registered. This test, from [contracts/test/Matter.ts](../contracts/test/Matter.ts), shows both halves:

```ts
it("omissions that cancel out DO reconcile, but the log comparison still names them", async () => {
  const c = await setup([["a", 5_000n]]); await (await c.token.connect(c.a).send(c.holder.address, 5_000n)).wait();
  const recs = await logsFor(c); await produce(c, recs.slice(0, 1));
  expect(await reconciled(c)).to.equal(true);
  let missing = 0; for (const r of recs) if (!(await c.matter.registered(r.handle))) missing++;
  expect(missing).to.equal(2);
});
```

[checker/test/checker.test.ts](../checker/test/checker.test.ts) has the matching test for the checker: "an omitted transfer is named, even when the balances still reconcile". So read the checker's verdict, not the contract's `reconciled` value alone.

## Confidentiality

- A holder's grant to a matter is permanent, even if the matter is never sealed. Only grant access to a matter that `MatterFactory.isMatter` recognises. The app checks this first.
- Repeated matters over the same wallet can narrow a withheld amount, including where examiners collude. The app shows the holder what could be worked out, counting earlier matters, before they accept.
- Anyone can see which wallet was examined and which wallet asked.
- Reasons for a refusal travel in a link from the holder. If it is lost, only the hash remains.
- Wrapping and unwrapping amounts are public, which can help someone infer other amounts.
- Observers appointed by the token's owner may be able to decrypt amounts independently of Withheld.

[CONFIDENTIALITY.md](CONFIDENTIALITY.md) lists what can still leak in more detail.

## Trust and availability

- It relies on Zama's coprocessors and key-management network for correct computation and decryption. If Zama's relayer is down, the public result cannot be read and the verdict is `UNVERIFIED`.
- It relies on RPC providers for the transfer logs. A provider could leave one out. The checker compares two, and reports `UNVERIFIED` if they disagree or the main one has a gap. If the second is unavailable, the report says so but the verdict stands on the main one. If both left out the same unregistered transfer, it would not be named, although the balance check would normally fail.
- The holder can stop responding. The examiner can then record a default after the deadline, but nothing forces the holder to produce.

## Status

- Unaudited. Testnet only. Do not use it with real client data or real funds.
- Not legal advice, and no claim about admissibility in any court.
