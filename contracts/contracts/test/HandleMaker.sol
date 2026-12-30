// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;
import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @dev Fork measurements only. Creates encrypted amounts that a holder and a matter may use.
contract HandleMaker is ZamaBscConfig {
    event Made(euint64 handle);
    function make(uint64 from, uint64 n, address holder, address matter) external {
        for (uint64 i = from; i < from + n; ++i) {
            euint64 h = FHE.asEuint64(i);
            FHE.allow(h, holder);
            FHE.allow(h, matter);
            emit Made(h);
        }
    }
}
