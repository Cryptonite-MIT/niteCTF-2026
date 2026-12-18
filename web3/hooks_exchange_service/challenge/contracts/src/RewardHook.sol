// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import "./Vault.sol";

contract RewardHook is IHook {
    Vault public immutable vault;
    mapping(bytes32 => uint256) public points;

    uint256 constant REBATE_SLOT = 0x0a;

    modifier onlyVault() {
        require(msg.sender == address(vault));
        _;
    }

    constructor(address _vault) {
        vault = Vault(_vault);
    }

    function beforeSwap(
        PoolKey calldata key, bool, int256 amt
    ) external onlyVault returns (int256) {
        if (amt > 0) {
            uint256 rebate = uint256(amt) * key.fee / 1e6 / 2;
            uint256 cur;
            assembly { cur := tload(REBATE_SLOT) }
            if (cur == 0) {
                assembly { tstore(REBATE_SLOT, rebate) }
            }
        }
        return 0;
    }

    function afterSwap(
        PoolKey calldata key, bool, int256, int256 delta
    ) external onlyVault returns (int256) {
        bytes32 pid = keccak256(abi.encode(key.token0, key.token1, key.hook, key.fee));
        if (delta < 0) {
            points[pid] += uint256(-delta) / 1e15;
        }

        uint256 rebate;
        assembly {
            rebate := tload(REBATE_SLOT)
            tstore(REBATE_SLOT, 0)
        }
        return int256(rebate);
    }
}
