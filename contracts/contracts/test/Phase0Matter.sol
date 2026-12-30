// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;

import {FHE, euint32, euint64, ebool} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

interface IConfidentialBalance {
    function confidentialBalanceOf(address account) external view returns (euint64);
}

/// @title Phase0Matter - the reference contract, kept unchanged so the Phase 0 evidence can be reproduced
/// @notice The examiner receives select(amount >= threshold, amount, 0), never the original amount.
///         The contract cannot read event logs. An off-chain checker must confirm that every handle
///         and direction registered here matches the token's ConfidentialTransfer logs.
contract Phase0Matter is ZamaBscConfig {
    enum Status { Proposed, Open, Sealed }
    enum Direction { In, Out, Self }
    struct Item { euint64 amount; Direction direction; }

    address public immutable token;
    address public immutable holder;
    address public immutable examiner;
    uint64 public immutable threshold;
    uint64 public immutable fromBlock;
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

    error OnlyHolder();
    error WrongStatus();
    error BadTerms();
    error AlreadyRecorded(bytes32 handle);
    error AccessNotGranted(bytes32 handle);

    modifier onlyHolder() { if (msg.sender != holder) revert OnlyHolder(); _; }
    modifier inStatus(Status s) { if (status != s) revert WrongStatus(); _; }

    constructor(address token_, address holder_, uint64 threshold_, uint64 fromBlock_, bytes32 termsHash_) {
        if (token_.code.length == 0 || holder_ == address(0) || holder_ == msg.sender) revert BadTerms();
        if (threshold_ == 0 || termsHash_ == bytes32(0) || fromBlock_ > block.number) revert BadTerms();
        (token, holder, examiner) = (token_, holder_, msg.sender);
        (threshold, fromBlock, termsHash) = (threshold_, fromBlock_, termsHash_);
    }

    /// @param opening balance handle at the end of fromBlock - 1, or zero if the wallet had never held the token
    function accept(euint64 opening) external onlyHolder inStatus(Status.Proposed) {
        if (FHE.isInitialized(opening)) _requireAccess(opening);
        openingBalance = opening;
        status = Status.Open;
        emit Accepted(msg.sender, euint64.unwrap(opening));
    }

    /// @dev Keep batches small: homomorphic work per transaction is capped by the protocol.
    function register(Item[] calldata items) external onlyHolder inStatus(Status.Open) {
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

    function _requireAccess(euint64 v) private view {
        if (!FHE.isAllowed(v, msg.sender) || !FHE.isAllowed(v, address(this))) revert AccessNotGranted(euint64.unwrap(v));
    }
}
