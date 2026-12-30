// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;

import {Matter} from "./Matter.sol";

/// @title MatterFactory - deploys matters and records which ones are genuine
/// @notice The caller becomes the examiner. A holder must check isMatter before granting a contract access to
///         any encrypted amount, because the grant is permanent. The factory has no owner and holds no access.
contract MatterFactory {
    mapping(address => bool) public isMatter;
    mapping(address => address[]) private _forHolder;
    mapping(address => address[]) private _byExaminer;

    event MatterCreated(
        address indexed matter,
        address indexed holder,
        address indexed examiner,
        address token,
        uint64 threshold,
        uint64 fromBlock,
        uint64 deadline,
        bytes32 termsHash
    );

    function createMatter(address token, address holder, uint64 threshold, uint64 fromBlock, uint64 deadline, bytes32 termsHash)
        external
        returns (address matter)
    {
        matter = address(new Matter(token, holder, msg.sender, threshold, fromBlock, deadline, termsHash));
        isMatter[matter] = true;
        _forHolder[holder].push(matter);
        _byExaminer[msg.sender].push(matter);
        emit MatterCreated(matter, holder, msg.sender, token, threshold, fromBlock, deadline, termsHash);
    }

    /// @notice Every matter naming this holder, so the app can warn when an earlier rule could narrow a hidden amount.
    ///         Anyone can propose, so a listed matter may never have been accepted.
    function mattersForHolder(address holder) external view returns (address[] memory) { return _forHolder[holder]; }

    function mattersByExaminer(address examiner) external view returns (address[] memory) { return _byExaminer[examiner]; }
}
