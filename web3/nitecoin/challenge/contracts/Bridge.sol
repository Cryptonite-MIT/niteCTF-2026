// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

contract Bridge {
    address public Vault;
    address public Pool;

    address public pendingLiquidator;
    address public pendingBorrower;
    uint256 public pendingAmount;

    function setEndpoints(address _Vault, address _Pool) external {
        Vault = _Vault;
        Pool = _Pool;
    }

    function sendCollateralRelease(address liquidator,address borrower,uint256 amount) external {
        require(msg.sender == Pool, "bridge: not pool");
        pendingLiquidator = liquidator;
        pendingBorrower = borrower;
        pendingAmount = amount;
        _deliver();
    }

    function retryDelivery() external {
        require(pendingLiquidator != address(0), "bridge: nothing pending");
        _deliver();
    }

    function _deliver() internal {
        (bool ok,) = Vault.call(
            abi.encodeWithSignature(
                "releaseCollateral(address,address,uint256)",
                pendingLiquidator,
                pendingBorrower,
                pendingAmount
            )
        );
        if (ok) {
            delete pendingLiquidator;
            delete pendingBorrower;
            delete pendingAmount;
        }
    }
}