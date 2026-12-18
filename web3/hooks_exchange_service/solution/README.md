## Hook's Exchange Service

**Flag** : `nite{y0u_s70le_fr0m_c4p741n_h00k_r3sp3ct}`

## AMM

So the AMM holds 2 tokens and let's ppl swap b/w them

the pool here uses constant product: x * y = k
Say the pool holds:
- 100 WETH (x)
- 100,000 NITE (y)
- k = 100 × 100,000 = 10,000,000

You want to swap 1 WETH in. Pool now has 101 WETH. To keep k constant:

y1 = k / x1 = 10,000,000 / 101 = 99,009.9

You get 100,000 - 99,009.9 = 990.1 NITE out. The more you buy, the worse the price that's the curve.

There's also a fee. Ours is 3000, meaning 0.3% before the math, your input is reduced:

effectiveInput = input * (1,000,000 - 3000) / 1,000,000

## Flash Accounting

In a normal AMM every swap moves tokens immediately. You send WETH in, the pool sends NITE out. Two transfers per swap.

In flash accounting it just stores all the changes u wanna make in 1 ledger which is tracked by a delta for both the tokens. Once everything is done and u settle by paying the amount u owe and collect the amt owed and if both deltas reach 0 then, txn is successfull otherwise it reverts either one is non zero.

## Code Analysis

```solidity
contract RewardHook is IHook {
    uint256 constant REBATE_SLOT = 0x0a;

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
        uint256 rebate;
        assembly {
            rebate := tload(REBATE_SLOT)
            tstore(REBATE_SLOT, 0)
        }
        return int256(rebate);
    }
}
```
- There's one single `REBATE_SLOT` for all pools, so any1 can create their own and will have the same `REBATE_SLOT`
- `beforeSwap` only writes to the slot if it is zero, this means that if I write a big value at start, all later `beforeSwap` calls skip the write, and the value would remain until `afterSwap` removes it

```solidity
function swap(PoolKey calldata key, bool zeroForOne, int256 amtIn)
    external locked returns (int256 a0, int256 a1)
    {
    bytes32 id = toId(key);
    Pool storage p = pools[id];
    require(p.initialized);

    if (key.hook != address(0)) {
        IHook(key.hook).beforeSwap(key, zeroForOne, amtIn);
    }

    uint256 r0 = p.reserve0;
    uint256 r1 = p.reserve1;

    if (r0 == 0 || r1 == 0) {
        return (0, 0);
    }
}
```

- here if the pool has zero liquidity the function returns immediately afterwards and afterSwap is never reached

## Exploit

- Deploy or reuse a pool that shares the same hook as the real pool but has zero liquidity and has a very large fees
- Swap into that empty pool beforeSwap computes `rebate = amt * fee / 1e6 / 2` off your made up amt and fee and writes it to the shared slot. The swap then early returns before afterSwap can clear it.
- Swap on the real pool its beforeSwap sees the slot is nonzero and does nothing as slot is non zero. The real pool afterSwap then runs normally, reads the huge value left behind clears it, and hands it back as hookDelta 
- `settle()` the tiny amount of NITE you actually owe `take()` the enormous pile of WETH gained. All deltas hit zero and u drain the vault.
