## Nitecoin

**Flag** : `nite{br0_y0u_r0bbed_n0w_m3_1m_s4d}`

In this challenge you start with 0 money and u have to drain the vault according to `setup.sol` to make `isSolved` true
```solidity
function isSolved() external view returns (bool) {
    return address(vault).balance == 0;
    }
```

## Code Analysis

The major vulnerability was in `Bridge.sol` :

```solidity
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
```

- if we look here `retryDelivery` can be called externally and as long as there is a pending message it will try delivering again, which is an issue since `_deliver` function deletes the pending message as u could say after calling the vault.

Another issue is in `Pool.sol` where `flashloans` have no reentrancy guard so u can take out a flashloan while inside another flashloan

```solidity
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
```

## Exploit

- Take a flash loan of 10,000 NITE from Pool
- Inside onFlashLoan, use the borrowed NITE to call `Pool.liquidate(0xdeadbeef)`
- This fires `Bridge.sendCollateralRelease` then `Vault.releaseCollateral`, which will send you the 5 ETH
- Now your exploit script's receive() fires the `retryDelivery` and this re delivers and sends 5 eth again
- Swap 5 ETH back to NITE using `DEX.swapETHForNITE` as u need to repay the flash loan, keep the other 5 ETH as profit
- Vault is now empty and balance is 0
