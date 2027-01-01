// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;

import {FHE, euint64, euint128, ebool} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

interface IConfidentialBalance {
    function confidentialBalanceOf(address account) external view returns (euint64);
}

/// @title Matter - one agreed question, answered from encrypted transfers
/// @notice A matter asks exactly one thing, fixed when it is created:
///           Amounts  which transfers are at or above the threshold. The examiner receives
///                    select(amount >= threshold, amount, 0), never the original amount.
///           PaidOut  whether everything paid out adds up to the threshold or more. Yes or no.
///           PaidTo   the same, for payments to one address. Yes or no.
///           Balance  whether the wallet holds the threshold or more when it is sealed. Yes or no.
///         The contract cannot read event logs. An off-chain checker must confirm that every handle, direction
///         and counterparty registered here matches the token's ConfidentialTransfer logs.
/// @dev No owner, no upgrade path, and no function that exposes an original amount. Holders should only
///      grant access to a matter that MatterFactory.isMatter recognises: a grant is permanent, so a
///      look-alike contract could leak the originals.
contract Matter is ZamaBscConfig {
    enum Status { Proposed, Open, Sealed, Defaulted, Cancelled }
    enum Direction { In, Out, Self }
    enum Ask { Amounts, PaidOut, PaidTo, Balance }
    /// @param subject the address asked about when ask is PaidTo, otherwise zero
    struct Terms { address token; address holder; Ask ask; address subject; uint64 threshold; uint64 fromBlock; uint64 deadline; bytes32 termsHash; }
    /// @param counterparty the other side of the transfer, or the holder for a transfer to self
    struct Item { euint64 amount; address counterparty; Direction direction; }

    /// @notice Homomorphic work per transaction is capped by the protocol. See evidence/phase5 for the measured limits.
    uint256 public constant MAX_BATCH = 15;

    address public immutable token;
    address public immutable holder;
    address public immutable examiner;
    Ask public immutable ask;
    address public immutable subject;
    uint64 public immutable threshold;
    uint64 public immutable fromBlock;
    uint64 public immutable deadline; // unix seconds
    bytes32 public immutable termsHash;

    Status public status;
    uint64 public sealedAtBlock;
    uint256 public registeredCount;
    mapping(bytes32 => bool) public registered;
    mapping(bytes32 => bool) public refused;
    mapping(bytes32 => euint64) public produced; // Amounts only
    /// @notice Amounts only. What was withheld from the examiner on payments to one recipient, if it adds up to the threshold.
    mapping(address => euint128) public splitTotal;

    euint64 public openingBalance; // uninitialised means the wallet started at zero
    ebool public reconciled; // public once sealed
    ebool public answer; // examiner and holder only, once sealed
    euint64 private _in;
    euint64 private _out;
    // 128 bits, so a holder cannot make these wrap by moving the same money round in circles.
    euint128 private _paid;
    mapping(address => euint128) private _withheldTo;

    event Accepted(address indexed holder, bytes32 openingHandle);
    event Registered(bytes32 indexed handle, bytes32 indexed producedHandle, address indexed counterparty, Direction direction);
    event Refused(bytes32 indexed handle, bytes32 reasonHash);
    event SealedMatter(uint64 blockNumber, bytes32 closingHandle, bytes32 reconciledHandle, bytes32 answerHandle);
    event SplitTotal(address indexed recipient, bytes32 totalHandle);
    event DefaultedMatter(Status previousStatus, uint256 registeredCount);
    event CancelledMatter();

    error OnlyHolder();
    error OnlyExaminer();
    error WrongStatus();
    error WrongAsk();
    error BadTerms();
    error BadBatchSize();
    error DeadlineNotPassed();
    error AlreadyRecorded(bytes32 handle);
    error AccessNotGranted(bytes32 handle);
    error NothingToTotal(address recipient);

    modifier onlyHolder() { if (msg.sender != holder) revert OnlyHolder(); _; }
    modifier onlyExaminer() { if (msg.sender != examiner) revert OnlyExaminer(); _; }
    modifier inStatus(Status s) { if (status != s) revert WrongStatus(); _; }

    constructor(Terms memory t, address examiner_) {
        if (t.token.code.length == 0 || t.holder == address(0) || examiner_ == address(0) || t.holder == examiner_) revert BadTerms();
        if (t.threshold == 0 || t.termsHash == bytes32(0) || t.fromBlock > block.number || t.deadline <= block.timestamp) revert BadTerms();
        if ((t.ask == Ask.PaidTo) != (t.subject != address(0)) || t.subject == t.holder) revert BadTerms();
        (token, holder, examiner, ask, subject) = (t.token, t.holder, examiner_, t.ask, t.subject);
        (threshold, fromBlock, deadline, termsHash) = (t.threshold, t.fromBlock, t.deadline, t.termsHash);
    }

    /// @param opening balance handle at the end of fromBlock - 1, or zero if the wallet had never held the token.
    ///        Zero for a Balance matter, which does not use it.
    function accept(euint64 opening) external onlyHolder inStatus(Status.Proposed) {
        if (FHE.isInitialized(opening)) _requireAccess(opening);
        openingBalance = opening;
        status = Status.Open;
        emit Accepted(msg.sender, euint64.unwrap(opening));
    }

    function register(Item[] calldata items) external onlyHolder inStatus(Status.Open) {
        if (ask == Ask.Balance) revert WrongAsk();
        if (items.length == 0 || items.length > MAX_BATCH) revert BadBatchSize();
        euint64 zero = FHE.asEuint64(0);
        for (uint256 i; i < items.length; ++i) {
            (euint64 amount, address who, Direction d) = (items[i].amount, items[i].counterparty, items[i].direction);
            bytes32 h = euint64.unwrap(amount);
            if (registered[h] || refused[h]) revert AlreadyRecorded(h);
            _requireAccess(amount);
            registered[h] = true;

            euint64 p; // stays empty when the answer is only yes or no
            if (ask == Ask.Amounts) {
                ebool shown = FHE.ge(amount, threshold);
                p = FHE.select(shown, amount, zero);
                produced[h] = p;
                _share(p);
                if (d == Direction.Out) {
                    // Never shared while registration is open: the change between two running totals would be one amount.
                    _withheldTo[who] = FHE.add(_withheldTo[who], FHE.asEuint128(FHE.select(shown, zero, amount)));
                    FHE.allowThis(_withheldTo[who]);
                }
            } else if (d == Direction.Out && (ask == Ask.PaidOut || who == subject)) {
                _paid = FHE.add(_paid, FHE.asEuint128(amount));
            }
            if (d != Direction.Out) _in = FHE.add(_in, amount);
            if (d != Direction.In) _out = FHE.add(_out, amount);
            emit Registered(h, euint64.unwrap(p), who, d);
        }
        registeredCount += items.length;
        if (FHE.isInitialized(_in)) FHE.allowThis(_in);
        if (FHE.isInitialized(_out)) FHE.allowThis(_out);
        if (FHE.isInitialized(_paid)) FHE.allowThis(_paid);
    }

    /// @notice Records an open refusal, so it appears in the report instead of as a silent gap.
    /// @param reasonHash keccak256 of a random 32-byte salt followed by the reason. Both go to the examiner off chain.
    function refuse(bytes32 handle, bytes32 reasonHash) external onlyHolder inStatus(Status.Open) {
        if (ask == Ask.Balance) revert WrongAsk();
        if (registered[handle] || refused[handle]) revert AlreadyRecorded(handle);
        refused[handle] = true;
        emit Refused(handle, reasonHash);
    }

    /// @notice Reads the closing balance from the token itself, so the holder cannot choose the handle.
    ///         The holder must have granted this contract access to the current balance handle first.
    ///         A holder may still seal after the deadline, until the examiner marks the matter defaulted.
    function seal() external onlyHolder inStatus(Status.Open) {
        euint64 closing = IConfidentialBalance(token).confidentialBalanceOf(holder);
        if (FHE.isInitialized(closing)) _requireAccess(closing);
        if (ask == Ask.Balance) {
            answer = FHE.ge(closing, threshold);
        } else {
            reconciled = FHE.eq(FHE.add(openingBalance, _in), FHE.add(_out, closing));
            FHE.allowThis(reconciled);
            FHE.makePubliclyDecryptable(reconciled);
            if (ask != Ask.Amounts) answer = FHE.ge(_paid, uint128(threshold));
        }
        if (ask != Ask.Amounts) _share(answer);
        status = Status.Sealed;
        sealedAtBlock = uint64(block.number);
        emit SealedMatter(uint64(block.number), euint64.unwrap(closing), ebool.unwrap(reconciled), ebool.unwrap(answer));
    }

    /// @notice Shows the examiner what was withheld on payments to each recipient, but only where it adds up to the
    ///         threshold. One withheld payment is always below it, so a total never stands for a single payment.
    /// @dev Only after registration has closed, and once per recipient, so each total is final. The holder is not needed.
    function totalSplits(address[] calldata recipients) external onlyExaminer {
        if (status != Status.Sealed && status != Status.Defaulted) revert WrongStatus();
        if (recipients.length == 0 || recipients.length > MAX_BATCH) revert BadBatchSize();
        euint128 zero = FHE.asEuint128(0);
        for (uint256 i; i < recipients.length; ++i) {
            address r = recipients[i];
            euint128 withheld = _withheldTo[r];
            if (!FHE.isInitialized(withheld) || FHE.isInitialized(splitTotal[r])) revert NothingToTotal(r);
            euint128 t = FHE.select(FHE.ge(withheld, uint128(threshold)), withheld, zero);
            splitTotal[r] = t;
            _share(t);
            emit SplitTotal(r, euint128.unwrap(t));
        }
    }

    /// @notice Records that the holder did not seal by the deadline, whether or not they had accepted.
    function markDefaulted() external onlyExaminer {
        Status s = status;
        if (s != Status.Proposed && s != Status.Open) revert WrongStatus();
        if (block.timestamp <= deadline) revert DeadlineNotPassed();
        status = Status.Defaulted;
        emit DefaultedMatter(s, registeredCount);
    }

    /// @notice Withdraws a proposal the holder has not accepted.
    function cancel() external onlyExaminer inStatus(Status.Proposed) {
        status = Status.Cancelled;
        emit CancelledMatter();
    }

    // For results only, never for an original amount or a running total.
    function _share(euint64 r) private { FHE.allowThis(r); FHE.allow(r, examiner); FHE.allow(r, holder); }
    function _share(euint128 r) private { FHE.allowThis(r); FHE.allow(r, examiner); FHE.allow(r, holder); }
    function _share(ebool r) private { FHE.allowThis(r); FHE.allow(r, examiner); FHE.allow(r, holder); }

    function _requireAccess(euint64 v) private view {
        if (!FHE.isAllowed(v, msg.sender) || !FHE.isAllowed(v, address(this))) revert AccessNotGranted(euint64.unwrap(v));
    }
}
