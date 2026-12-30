# Phase 3: web app

Checked on 30 December 2026. All amounts are synthetic.

## On testnet, with no wallet

| Check | Result |
|---|---|
| Verify page on the omission matter | `INCOMPLETE` in about 7 seconds, with the same findings hash as the command line |
| Second log provider | Agreed, about 9 seconds later |
| Wallet code | Not loaded on this page |

## Simulated, on a local fork

A stand-in wallet used the two demo addresses on a local copy of the chain. No real key was used, and **nothing here is on testnet**. The page shows a SIMULATED banner in this mode.

| Step | Result |
|---|---|
| Propose, with one request declined first | Declining is explained, then the matter was created |
| Open the holder link as the examiner | The page names the wallet it needs |
| Accept with an opening balance above zero | Access to the balance is requested first, then acceptance |
| Leave one transfer out, refuse one, register one | Sealing is blocked until the holder confirms the omission |
| A payment arrives just before sealing | Sealing is stopped and the new transfer is listed |
| Verify the sealed matter | `INCOMPLETE`, naming the missing and refused transfers. The examiner page shows the same findings hash |

A fork cannot decrypt, so the balance result was "not verified" there.

## Decryption in the browser, on testnet

| Check | Result |
|---|---|
| Public result of the complete matter, through Zama's React SDK | Balanced, three transfers met the rule |
| Permit signed by a throwaway key with no rights | Signed, then refused with "This wallet has no right to open one of these amounts" |

## Not tested yet

- A full matter in the browser with two real wallets.
- Opening a private amount in the browser. The command line run in Phase 2 did this in Node.

## Repeat the rehearsal

```
cd contracts
npx hardhat --config hardhat.bsc.config.ts --network bscFork node --port 8545

cd web
npm run dev:fork
```
