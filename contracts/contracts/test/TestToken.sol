// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;
import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";

/// @dev Local tests only. Anyone can mint.
contract TestToken is ZamaBscConfig, ERC7984 {
    constructor() ERC7984("Confidential Test USD", "cTEST", "") {}
    function mint(address to, uint64 v) external { _mint(to, FHE.asEuint64(v)); }
    function send(address to, uint64 v) external { _transfer(msg.sender, to, FHE.asEuint64(v)); }
}
