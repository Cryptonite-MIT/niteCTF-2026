// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./NITE.sol";
import "./Bridge.sol";

interface IFlashLoanReceiver {
    function onFlashLoan(uint256 amount) external;
}

contract LendingPool {
    NITE   public nite;
    Bridge public bridge;

    mapping(address => uint256) public debt;
    mapping(address => uint256) public collateralAmount;

    bool private _liquidating;

    constructor(NITE _nite, Bridge _bridge) {
        nite   = _nite;
        bridge = _bridge;
    }

    function seedLiquidity(uint256 amount) external {
        nite.transferFrom(msg.sender, address(this), amount);
    }

    function createPosition(address borrower, uint256 debtAmt, uint256 collateralEth) external {
        debt[borrower]             = debtAmt;
        collateralAmount[borrower] = collateralEth;
    }

    function liquidate(address borrower) external {
        require(!_liquidating, "pool: no reentrance");
        _liquidating = true;

        uint256 d = debt[borrower];
        uint256 c = collateralAmount[borrower];
        require(d > 0, "pool: no debt");

        nite.transferFrom(msg.sender, address(this), d);
        debt[borrower]             = 0;
        collateralAmount[borrower] = 0;

        bridge.sendCollateralRelease(msg.sender, borrower, c);

        _liquidating = false;
    }

    function flashLoan(uint256 amount) external {
        uint256 before = nite.balanceOf(address(this));
        require(before >= amount, "pool: insufficient liquidity");

        nite.transfer(msg.sender, amount);
        IFlashLoanReceiver(msg.sender).onFlashLoan(amount);

        require(
            nite.balanceOf(address(this)) >= before,
            "pool: flash loan not repaid"
        );
    }
}