import { expect } from "chai";
import { network } from "hardhat";

const { ethers, fhevm } = await network.create();
const T = 10_000n;
const CAP = 15; // Matter.MAX_BATCH
const [IN, OUT, SELF] = [0, 1, 2];
const [AMOUNTS, PAID_OUT, PAID_TO, BALANCE] = [0, 1, 2, 3];
const HASH = ethers.id("terms");
const ACL_ABI = [
  "function allow(bytes32 handle, address account)",
  "function multicall(bytes[] data) returns (bytes[])",
  "function isAllowed(bytes32 handle, address account) view returns (bool)",
];
const CFG_SLOT_ABI = ["event Allowed(address indexed caller, address indexed account, bytes32 handle)"];

type Rec = { handle: string; counterparty: string; direction: number };
type Ask = { ask?: number; subject?: string; threshold?: bigint; fromBlock?: number; deadline?: number };

async function revertsWith(p: Promise<unknown>, c: any, name: string) {
  try { await p; } catch (e: any) {
    const data = e.data ?? e.info?.error?.data ?? e.error?.data ?? "";
    const parsed = typeof data === "string" && data.startsWith("0x") ? c.interface.parseError(data) : null;
    expect(parsed?.name ?? String(e.message)).to.contain(name); return;
  }
  expect.fail(`expected revert ${name}`);
}

const now = async () => (await ethers.provider.getBlock("latest"))!.timestamp;
const termsOf = async (token: string, holder: string, o: Ask = {}) => ({ token, holder, ask: o.ask ?? AMOUNTS, subject: o.subject ?? ethers.ZeroAddress, threshold: o.threshold ?? T, fromBlock: o.fromBlock ?? 0, deadline: o.deadline ?? (await now()) + 86_400, termsHash: HASH });
/** Creates a matter through the factory. The deadline is one day away unless given. */
async function propose(factory: any, token: string, holder: string, examiner: any, o: Ask = {}) {
  const rc = await (await factory.connect(examiner).createMatter(await termsOf(token, holder, o))).wait();
  const e = rc.logs.map((l: any) => factory.interface.parseLog(l)).find((x: any) => x?.name === "MatterCreated");
  return (await ethers.getContractAt("Matter", e.args.matter, examiner)) as any;
}
async function setup(payments: [string, bigint][] = [["a", 900n], ["b", 12_000n], ["a", 9_999n], ["b", 10_000n]], ask: (who: any) => Ask = () => ({})) {
  const [holder, examiner, a, b, stranger] = await ethers.getSigners();
  const token: any = await ethers.deployContract("TestToken");
  const mint = await (await token.mint(holder.address, 50_000n)).wait();
  // Find the ACL address from the Allowed event it emits, so nothing is hard-coded.
  const topic = new ethers.Interface(CFG_SLOT_ABI).getEvent("Allowed")!.topicHash;
  const aclAddress = mint.logs.find((l: any) => l.topics[0] === topic)!.address;
  const acl: any = new ethers.Contract(aclAddress, ACL_ABI, holder);
  const who: any = { a, b, self: holder };
  for (const [to, v] of payments) await (await token.connect(holder).send(who[to].address, v)).wait();
  const factory: any = await ethers.deployContract("MatterFactory");
  const matter = await propose(factory, await token.getAddress(), holder.address, examiner, ask({ a: a.address, b: b.address }));
  const ctx = { holder, examiner, a, b, stranger, token, acl, factory, matter, m: await matter.getAddress(), t: await token.getAddress() };
  return ctx;
}
type Ctx = Awaited<ReturnType<typeof setup>>;

async function logsFor(c: Ctx): Promise<Rec[]> {
  const logs = await c.token.queryFilter(c.token.filters.ConfidentialTransfer());
  return logs.map((l: any) => l.args).filter((x: any) => x[0] === c.holder.address || x[1] === c.holder.address)
    .map((x: any) => ({ handle: x[2], counterparty: x[1] === c.holder.address ? x[0] : x[1], direction: x[0] === x[1] ? SELF : x[1] === c.holder.address ? IN : OUT }));
}
const items = (recs: Rec[]) => recs.map((r) => ({ amount: r.handle, counterparty: r.counterparty, direction: r.direction }));
async function grant(c: Ctx, handles: string[]) {
  const data = handles.map((h) => c.acl.interface.encodeFunctionData("allow", [h, c.m]));
  return (await c.acl.multicall(data)).wait();
}
async function produce(c: Ctx, recs: Rec[]) {
  const mh = c.matter.connect(c.holder);
  await (await mh.accept(ethers.ZeroHash)).wait();
  await grant(c, [...recs.map((r) => r.handle), await c.token.confidentialBalanceOf(c.holder.address)]);
  const rc = await (await mh.register(items(recs))).wait();
  await (await mh.seal()).wait();
  return rc;
}
const seen = async (c: Ctx, h: string, user: any) =>
  fhevm.helpers.decryptUint64({ euint64: await c.matter.produced(h), contractAddress: c.m, userAddress: user.address });
const reconciled = async (c: Ctx) => fhevm.helpers.decryptPublicBool({ ebool: await c.matter.reconciled() });
const answer = async (c: Ctx, user: any) => fhevm.helpers.decryptBool({ ebool: await c.matter.answer(), contractAddress: c.m, userAddress: user.address });
const split = async (c: Ctx, to: string, user: any) => fhevm.helpers.decryptUint128({ euint128: await c.matter.splitTotal(to), contractAddress: c.m, userAddress: user.address });

export { CAP, ethers, fhevm, network, T, IN, OUT, SELF, HASH, revertsWith, setup, propose, now, logsFor, grant, produce, items, termsOf, seen, reconciled, answer, split, AMOUNTS, PAID_OUT, PAID_TO, BALANCE };
export type { Ctx, Rec };
