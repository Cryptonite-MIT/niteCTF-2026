// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./NITE.sol";

contract DEX {
    NITE public nite;
    uint256 public constant RATE = 2000e18;

    constructor(NITE _nite) payable {
        nite = _nite;
    }

    function swapETHForNITE() external payable returns (uint256 out) {
        out = msg.value * RATE / 1e18;
        require(nite.balanceOf(address(this)) >= out, "dex: insufficient nite");
        nite.transfer(msg.sender, out);
    }

    function swapNITEForETH(uint256 niteIn) external returns (uint256 out) {
        out = niteIn * 1e18 / RATE;
        require(address(this).balance >= out, "dex: insufficient eth");
        nite.transferFrom(msg.sender, address(this), niteIn);
        (bool ok,) = msg.sender.call{value: out}("");
        require(ok, "dex: eth send failed");
    }
}