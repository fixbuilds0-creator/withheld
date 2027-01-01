/** A short, plain message for anything a wallet, node, contract or relayer can throw. */
export function plain(e: unknown): string {
  const seen: any[] = []; for (let x: any = e; x && seen.length < 8 && !seen.includes(x); x = x.cause) seen.push(x);
  const names = seen.map((x) => `${x.name ?? ""} ${x.code ?? ""} ${x.data?.errorName ?? ""}`).join(" "); const text = `${names} ${seen.map((x) => x.shortMessage ?? x.message ?? "").join(" ")}`;
  const has = (r: RegExp) => r.test(text);
  if (has(/UserRejected|SigningRejected|\b4001\b|user (rejected|denied)/i)) return "You declined the request in your wallet. Nothing was sent.";
  if (has(/WalletAccountChanged|TransportKeyPairChanged/)) return "The wallet switched account part way through. Try again.";
  if (has(/ChainMismatch|chain mismatch|does not match the target chain/i)) return "Your wallet is on another network. Switch it to BNB Smart Chain testnet.";
  if (has(/insufficient funds|exceeds the balance|gas required exceeds allowance/i)) return "This wallet does not have enough testnet BNB to pay the network fee.";
  if (has(/AccessNotGranted/)) return "The matter does not have access to one of these amounts yet. A new transfer may have arrived. The list has been refreshed.";
  if (has(/AlreadyRecorded/)) return "One of these transfers is already recorded. The list has been refreshed.";
  if (has(/WrongStatus/)) return "The matter has moved to another stage. The page has been refreshed.";
  if (has(/OnlyHolder|OnlyExaminer/)) return "The connected wallet does not have this role in the matter.";
  if (has(/DeadlineNotPassed/)) return "The deadline has not passed yet.";
  if (has(/NothingToTotal/)) return "This total was already worked out, or there is nothing withheld to total. Refresh the page.";
  if (has(/BadTerms/)) return "The contract refused these terms. Check that the holder is not you, the address you ask about is not the holder, the start block has passed and the deadline is in the future.";
  if (has(/NotEntitled|not (allowed|authorized|entitled)/i)) return "This wallet has no right to open one of these amounts.";
  if (has(/SigningFailed/)) return "Your wallet could not sign the request. Check that it is unlocked and supports typed-data signatures, then try again.";
  if (has(/Relayer|relayer|Gateway|PermitCheckUnavailable|DecryptionFailed|NoCiphertext/)) return "Zama's decryption service did not answer. Wait a moment and try again.";
  if (has(/429|RpcRateLimit|too many requests/i)) return "The network provider is busy. Wait a moment and try again.";
  if (has(/reverted/i)) return "The contract refused this transaction. Refresh the page and try again.";
  return "Something went wrong. Nothing more was sent. Refresh the page and try again.";
}
