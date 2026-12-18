// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

contract Vault {
    address public bridge;
    mapping(address => uint256) public locked;

    constructor(address _bridge) payable {
        bridge = _bridge;
    }

    function lockCollateral(address borrower) external payable {
        locked[borrower] += msg.value;
    }

    function releaseCollateral(address liquidator, address borrower, uint256 amount) external {
        require(msg.sender == bridge, "vault: not bridge");
        require(locked[borrower] >= amount, "vault: insufficient locked");

        (bool ok,) = liquidator.call{value: amount}("");
        require(ok, "vault: send failed");

        unchecked {
            locked[borrower] -= amount;
        }
    }
}