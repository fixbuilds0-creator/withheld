// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;

import {Matter} from "./Matter.sol";

/// @title MatterFactory - deploys matters and records which ones are genuine
/// @notice The caller becomes the examiner. A holder must check isMatter before granting a contract access to
///         any encrypted amount, because the grant is permanent. The factory has no owner and holds no access.
///         Everything here is public, including which wallet examines which. See docs/CONFIDENTIALITY.md.
contract MatterFactory {
    mapping(address => bool) public isMatter;
    mapping(address => address[]) private _forHolder;
    mapping(address => address[]) private _byExaminer;

    event MatterCreated(address indexed matter, address indexed holder, address indexed examiner, Matter.Terms terms);

    function createMatter(Matter.Terms calldata terms) external returns (address matter) {
        matter = address(new Matter(terms, msg.sender));
        isMatter[matter] = true;
        _forHolder[terms.holder].push(matter);
        _byExaminer[msg.sender].push(matter);
        emit MatterCreated(matter, terms.holder, msg.sender, terms);
    }

    /// @notice Every matter naming this holder, so the app can work out what several answers reveal together.
    ///         Anyone can propose, so a listed matter may never have been accepted.
    function mattersForHolder(address holder) external view returns (address[] memory) { return _forHolder[holder]; }

    function mattersByExaminer(address examiner) external view returns (address[] memory) { return _byExaminer[examiner]; }
}
