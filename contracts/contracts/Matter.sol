// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;

import {FHE, euint32, euint64, ebool} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

interface IConfidentialBalance {
    function confidentialBalanceOf(address account) external view returns (euint64);
}

/// @title Matter - one agreed disclosure rule applied to encrypted transfers
/// @notice The examiner receives select(amount >= threshold, amount, 0), never the original amount.
///         The contract cannot read event logs. An off-chain checker must confirm that every handle
///         and direction registered here matches the token's ConfidentialTransfer logs.
/// @dev No owner, no upgrade path, and no function that exposes an original amount. Holders should only
///      grant access to a matter that MatterFactory.isMatter recognises: a grant is permanent, so a
///      look-alike contract could leak the originals.
contract Matter is ZamaBscConfig {
    enum Status { Proposed, Open, Sealed, Defaulted, Cancelled }
    enum Direction { In, Out, Self }
    struct Item { euint64 amount; Direction direction; }

    /// @notice Homomorphic work per transaction is capped by the protocol. 30 items pass on chain 97 and 35 do not.
    uint256 public constant MAX_BATCH = 20;

    address public immutable token;
    address public immutable holder;
    address public immutable examiner;
    uint64 public immutable threshold;
    uint64 public immutable fromBlock;
    uint64 public immutable deadline; // unix seconds
    bytes32 public immutable termsHash;

    Status public status;
    uint64 public sealedAtBlock;
    uint256 public registeredCount;
    mapping(bytes32 => bool) public registered;
    mapping(bytes32 => bool) public refused;
    mapping(bytes32 => euint64) public produced;

    euint64 public openingBalance; // uninitialised means the wallet started at zero
    euint64 private _in;
    euint64 private _out;
    euint32 public responsiveCount;
    ebool public reconciled;

    event Accepted(address indexed holder, bytes32 openingHandle);
    event Registered(bytes32 indexed handle, bytes32 indexed producedHandle, Direction direction);
    event Refused(bytes32 indexed handle, string reason);
    event SealedMatter(uint64 blockNumber, bytes32 closingHandle, bytes32 reconciledHandle, bytes32 countHandle);
    event DefaultedMatter(Status previousStatus, uint256 registeredCount);
    event CancelledMatter();

    error OnlyHolder();
    error OnlyExaminer();
    error WrongStatus();
    error BadTerms();
    error BadBatchSize();
    error DeadlineNotPassed();
    error AlreadyRecorded(bytes32 handle);
    error AccessNotGranted(bytes32 handle);

    modifier onlyHolder() { if (msg.sender != holder) revert OnlyHolder(); _; }
    modifier onlyExaminer() { if (msg.sender != examiner) revert OnlyExaminer(); _; }
    modifier inStatus(Status s) { if (status != s) revert WrongStatus(); _; }

    constructor(
        address token_,
        address holder_,
        address examiner_,
        uint64 threshold_,
        uint64 fromBlock_,
        uint64 deadline_,
        bytes32 termsHash_
    ) {
        if (token_.code.length == 0 || holder_ == address(0) || examiner_ == address(0) || holder_ == examiner_) revert BadTerms();
        if (threshold_ == 0 || termsHash_ == bytes32(0) || fromBlock_ > block.number || deadline_ <= block.timestamp) revert BadTerms();
        (token, holder, examiner) = (token_, holder_, examiner_);
        (threshold, fromBlock, deadline, termsHash) = (threshold_, fromBlock_, deadline_, termsHash_);
    }

    /// @param opening balance handle at the end of fromBlock - 1, or zero if the wallet had never held the token
    function accept(euint64 opening) external onlyHolder inStatus(Status.Proposed) {
        if (FHE.isInitialized(opening)) _requireAccess(opening);
        openingBalance = opening;
        status = Status.Open;
        emit Accepted(msg.sender, euint64.unwrap(opening));
    }

    function register(Item[] calldata items) external onlyHolder inStatus(Status.Open) {
        if (items.length == 0 || items.length > MAX_BATCH) revert BadBatchSize();
        euint64 zero = FHE.asEuint64(0);
        euint32 one32 = FHE.asEuint32(1);
        euint32 zero32 = FHE.asEuint32(0);
        for (uint256 i; i < items.length; ++i) {
            euint64 amount = items[i].amount;
            bytes32 h = euint64.unwrap(amount);
            if (registered[h] || refused[h]) revert AlreadyRecorded(h);
            _requireAccess(amount);
            registered[h] = true;

            ebool responsive = FHE.ge(amount, threshold);
            euint64 p = FHE.select(responsive, amount, zero);
            FHE.allowThis(p);
            FHE.allow(p, examiner);
            FHE.allow(p, holder);
            produced[h] = p;

            responsiveCount = FHE.add(responsiveCount, FHE.select(responsive, one32, zero32));
            Direction d = items[i].direction;
            if (d != Direction.Out) _in = FHE.add(_in, amount);
            if (d != Direction.In) _out = FHE.add(_out, amount);
            emit Registered(h, euint64.unwrap(p), d);
        }
        registeredCount += items.length;
        FHE.allowThis(responsiveCount);
        if (FHE.isInitialized(_in)) FHE.allowThis(_in);
        if (FHE.isInitialized(_out)) FHE.allowThis(_out);
    }

    /// @notice Records an open refusal, so it appears in the report instead of as a silent gap.
    function refuse(bytes32 handle, string calldata reason) external onlyHolder inStatus(Status.Open) {
        if (registered[handle] || refused[handle]) revert AlreadyRecorded(handle);
        refused[handle] = true;
        emit Refused(handle, reason);
    }

    /// @notice Reads the closing balance from the token itself, so the holder cannot choose the handle.
    ///         The holder must have granted this contract access to the current balance handle first.
    ///         A holder may still seal after the deadline, until the examiner marks the matter defaulted.
    function seal() external onlyHolder inStatus(Status.Open) {
        euint64 closing = IConfidentialBalance(token).confidentialBalanceOf(holder);
        if (FHE.isInitialized(closing)) _requireAccess(closing);
        reconciled = FHE.eq(FHE.add(openingBalance, _in), FHE.add(_out, closing));
        responsiveCount = FHE.add(responsiveCount, uint32(0));
        FHE.allowThis(reconciled);
        FHE.allowThis(responsiveCount);
        FHE.makePubliclyDecryptable(reconciled);
        FHE.makePubliclyDecryptable(responsiveCount);
        status = Status.Sealed;
        sealedAtBlock = uint64(block.number);
        emit SealedMatter(uint64(block.number), euint64.unwrap(closing), ebool.unwrap(reconciled), euint32.unwrap(responsiveCount));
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

    function _requireAccess(euint64 v) private view {
        if (!FHE.isAllowed(v, msg.sender) || !FHE.isAllowed(v, address(this))) revert AccessNotGranted(euint64.unwrap(v));
    }
}
