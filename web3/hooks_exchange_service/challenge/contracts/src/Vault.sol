// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import "./ERC20.sol";

struct PoolKey {
    address token0;
    address token1;
    address hook;
    uint24 fee;
}

struct Pool {
    uint256 reserve0;
    uint256 reserve1;
    bool initialized;
}

interface IHook {
    function beforeSwap(PoolKey calldata key, bool zeroForOne, int256 amt) external returns (int256);
    function afterSwap(PoolKey calldata key, bool zeroForOne, int256 amt, int256 delta) external returns (int256);
}

interface IUnlockCallback {
    function unlockCallback(bytes calldata data) external returns (bytes memory);
}

contract Vault {
    mapping(bytes32 => Pool) public pools;
    mapping(address => mapping(address => int256)) public deltas;

    uint256 constant LOCK = 0x01;
    uint256 constant NZ_COUNT = 0x02;

    event PoolCreated(bytes32 indexed id, address token0, address token1, address hook);
    event Swap(bytes32 indexed id, address indexed sender, int256 amt0, int256 amt1);

    modifier locked() {
        bool ok;
        assembly { ok := tload(LOCK) }
        require(ok);
        _;
    }

    function toId(PoolKey calldata key) public pure returns (bytes32) {
        return keccak256(abi.encode(key.token0, key.token1, key.hook, key.fee));
    }

    function initialize(PoolKey calldata key, uint256 a0, uint256 a1) external {
        require(key.token0 < key.token1);
        bytes32 id = toId(key);
        require(!pools[id].initialized);

        pools[id] = Pool(a0, a1, true);

        if (a0 > 0) ERC20(key.token0).transferFrom(msg.sender, address(this), a0);
        if (a1 > 0) ERC20(key.token1).transferFrom(msg.sender, address(this), a1);

        emit PoolCreated(id, key.token0, key.token1, key.hook);
    }

    function unlock(bytes calldata data) external returns (bytes memory) {
        bool isLocked;
        assembly { isLocked := tload(LOCK) }
        require(!isLocked);

        assembly { tstore(LOCK, 1) }

        bytes memory result = IUnlockCallback(msg.sender).unlockCallback(data);

        uint256 n;
        assembly { n := tload(NZ_COUNT) }
        require(n == 0, "unsettled");

        assembly { tstore(LOCK, 0) }
        return result;
    }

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

        require(amtIn > 0);
        uint256 inp = uint256(amtIn);
        uint256 inpAfterFee = inp * (1e6 - key.fee) / 1e6;

        if (zeroForOne) {
            uint256 out = (r1 * inpAfterFee) / (r0 + inpAfterFee);
            p.reserve0 = r0 + inp;
            p.reserve1 = r1 - out;
            a0 = int256(inp);
            a1 = -int256(out);
        } else {
            uint256 out = (r0 * inpAfterFee) / (r1 + inpAfterFee);
            p.reserve1 = r1 + inp;
            p.reserve0 = r0 - out;
            a0 = -int256(out);
            a1 = int256(inp);
        }

        if (key.hook != address(0)) {
            int256 outDelta = zeroForOne ? a1 : a0;
            int256 hd = IHook(key.hook).afterSwap(key, zeroForOne, amtIn, outDelta);
            if (zeroForOne) a1 -= hd;
            else a0 -= hd;
        }

        _apply(key.token0, msg.sender, -a0);
        _apply(key.token1, msg.sender, -a1);
    }

    function settle(address token) external locked returns (uint256) {
        int256 d = deltas[token][msg.sender];
        require(d < 0);
        uint256 owed = uint256(-d);
        ERC20(token).transferFrom(msg.sender, address(this), owed);
        _apply(token, msg.sender, int256(owed));
        return owed;
    }

    function take(address token, uint256 amt) external locked {
        int256 d = deltas[token][msg.sender];
        require(d > 0 && uint256(d) >= amt);
        ERC20(token).transfer(msg.sender, amt);
        _apply(token, msg.sender, -int256(amt));
    }

    function _apply(address token, address who, int256 d) internal {
        int256 prev = deltas[token][who];
        int256 next = prev + d;
        deltas[token][who] = next;

        if (prev == 0 && next != 0) {
            assembly { let c := tload(NZ_COUNT) tstore(NZ_COUNT, add(c, 1)) }
        } else if (prev != 0 && next == 0) {
            assembly { let c := tload(NZ_COUNT) tstore(NZ_COUNT, sub(c, 1)) }
        }
    }

    function getReserves(PoolKey calldata key) external view returns (uint256, uint256) {
        Pool storage p = pools[toId(key)];
        return (p.reserve0, p.reserve1);
    }
}
