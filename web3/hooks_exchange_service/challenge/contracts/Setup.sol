// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import "./src/Vault.sol";
import "./src/WETH.sol";
import "./src/ERC20.sol";
import "./src/RewardHook.sol";

contract TOKEN is ERC20 {
    constructor() ERC20("Nite Coin", "NITE") {
        _mint(msg.sender, 1_000_000 ether);
    }
}

contract Setup {
    Vault public vault;
    WETH public weth;
    TOKEN public nite;
    RewardHook public hook;
    PoolKey public poolKey;

    constructor() payable {
        vault = new Vault();
        weth = new WETH();
        nite = new TOKEN();
        hook = new RewardHook(address(vault));

        weth.deposit{value: 100 ether}();

        address t0;
        address t1;
        if (address(weth) < address(nite)) {
            t0 = address(weth);
            t1 = address(nite);
        } else {
            t0 = address(nite);
            t1 = address(weth);
        }

        poolKey = PoolKey(t0, t1, address(hook), 3000);

        ERC20(t0).approve(address(vault), type(uint256).max);
        ERC20(t1).approve(address(vault), type(uint256).max);

        if (t0 == address(weth)) {
            vault.initialize(poolKey, 100 ether, 100_000 ether);
        } else {
            vault.initialize(poolKey, 100_000 ether, 100 ether);
        }
    }

    function isSolved() external view returns (bool) {
        return weth.balanceOf(address(vault)) < 1 ether;
    }
}
