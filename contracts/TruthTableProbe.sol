// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// First Tapeout rehearsal probe. It is never deployed: the course places this runtime code at a
/// scratch address inside one eth_call (state override), tapes the learner's netlist out on the real
/// processor and asks that processor to evaluate every input row, built here on chain.
interface ITapeOutProcessor {
    function tapeout(bytes calldata netlist, uint32 nIn, uint32 nOut) external payable returns (uint256);
    function eval(uint256 id, bytes calldata inputs) external view returns (bytes memory);
}

contract TruthTableProbe {
    function probe(address processor, bytes calldata netlist, uint32 nIn, uint32 nOut)
        external
        payable
        returns (uint256 circuitId, bytes[] memory table)
    {
        require(nIn <= 10, "probe: at most 10 inputs");
        circuitId = ITapeOutProcessor(processor).tapeout{value: msg.value}(netlist, nIn, nOut);
        uint256 rows = uint256(1) << nIn;
        table = new bytes[](rows);
        for (uint256 x = 0; x < rows; x++) {
            bytes memory input = new bytes((uint256(nIn) + 7) / 8);
            for (uint256 i = 0; i < nIn; i++) {
                if ((x >> i) & 1 == 1) input[i / 8] = input[i / 8] | bytes1(uint8(1 << (i % 8)));
            }
            table[x] = ITapeOutProcessor(processor).eval(circuitId, input);
        }
    }

    /// The circuit NFT is minted to this address during the simulation.
    function onERC721Received(address, address, uint256, bytes calldata) external pure returns (bytes4) {
        return this.onERC721Received.selector;
    }
}
