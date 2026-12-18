// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./NITE.sol";
import "./Bridge.sol";
import "./Vault.sol";
import "./Pool.sol";
import "./DEX.sol";

contract Setup {
    NITE public immutable nite;
    Bridge public immutable bridge;
    Vault public immutable vault;
    LendingPool public immutable pool;
    DEX public immutable dex;

    address public constant BORROWER = address(0xdeadbeef);
    uint256 public constant DEBT = 10_000e18;
    uint256 public constant COLLATERAL = 5 ether;
    uint256 public constant POOL_NITE = 50_000e18;
    uint256 public constant DEX_NITE = 20_000e18;
    uint256 public constant DEX_ETH = 10 ether;

    constructor() payable {
        require(msg.value == 20 ether, "setup: send 20 ETH");
        nite   = new NITE();
        bridge = new Bridge();
        vault  = new Vault{value: COLLATERAL}(address(bridge));
        pool   = new LendingPool(nite, bridge);
        dex    = new DEX{value: DEX_ETH}(nite);

        bridge.setEndpoints(address(vault), address(pool));

        nite.mint(address(this), POOL_NITE + DEX_NITE);

        nite.approve(address(pool), POOL_NITE);
        pool.seedLiquidity(POOL_NITE);

        nite.transfer(address(dex), DEX_NITE);

        vault.lockCollateral{value: COLLATERAL}(BORROWER);
        pool.createPosition(BORROWER, DEBT, COLLATERAL);
    }

    function isSolved() external view returns (bool) {
        return address(vault).balance == 0;
    }
}