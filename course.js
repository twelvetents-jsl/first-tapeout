// First Tapeout — the course. Every level's answer key is a real circuit on X Layer: the grader asks
// that circuit's processor to evaluate every input row (eval) and compares it with your design.
// "par" is the fewest NAND gates used by any on-chain circuit that computes the same function (not a proven minimum)
// (survey of 5,077 small combinational circuits, X Layer block 77,295,895).

const FAB = '0x87bfca3494aa228ff589ab9b642143a5e8c8f9a6'; // FAB-Genisis, processor 323

export const LEVELS = [
  {
    key: 'not', title: 'NOT — the first gate', ins: ['a'], outs: ['out'], ref: { proc: FAB, procName: 'FAB-Genisis', id: 48 }, par: 1, onChain: 414,
    define: 'NOT turns 1 into 0 and 0 into 1.',
    principle: 'Every TapeOut circuit is built from one gate: NAND, which outputs 0 only when both of its inputs are 1. Feed the same signal into both legs and NAND(a, a) becomes NOT a, because a AND a is just a.',
    task: 'Make out = NOT a.',
    hints: ['One gate is enough.', 'Choose a for both inputs of the gate.'],
  },
  {
    key: 'and', title: 'AND', ins: ['a', 'b'], outs: ['out'], ref: { proc: FAB, procName: 'FAB-Genisis', id: 58 }, par: 2, onChain: 58,
    define: 'AND outputs 1 only when both inputs are 1.',
    principle: 'NAND is “not AND”. So AND is a NAND followed by a NOT — and you built NOT in level 1.',
    task: 'Make out = a AND b.',
    hints: ['g0 = NAND(a, b).', 'Then invert g0 with a second NAND.'],
  },
  {
    key: 'or', title: 'OR — De Morgan’s law', ins: ['a', 'b'], outs: ['out'], ref: { proc: FAB, procName: 'FAB-Genisis', id: 51 }, par: 3, onChain: 40,
    define: 'OR outputs 1 when at least one input is 1.',
    principle: 'De Morgan’s law: a OR b = NOT( NOT a AND NOT b ) = NAND( NOT a, NOT b ).',
    task: 'Make out = a OR b.',
    hints: ['Invert a and invert b first.', 'One more NAND of the two inverted signals finishes it.'],
  },
  {
    key: 'xor', title: 'XOR — the four-gate classic', ins: ['a', 'b'], outs: ['out'], ref: { proc: FAB, procName: 'FAB-Genisis', id: 53 }, par: 4, onChain: 36,
    define: 'XOR (exclusive or) outputs 1 when exactly one input is 1.',
    principle: 'Compute t = NAND(a, b) once and reuse it: NAND(a, t) is 0 only when a = 1 and b = 0, NAND(b, t) only when b = 1 and a = 0. A final NAND of those two is 1 in exactly those two cases.',
    task: 'Make out = a XOR b in four gates.',
    hints: ['g0 = NAND(a, b).', 'g1 = NAND(a, g0) and g2 = NAND(b, g0).', 'g3 = NAND(g1, g2).'],
  },
  {
    key: 'half', title: 'Half adder', ins: ['a', 'b'], outs: ['sum', 'carry'], ref: { proc: FAB, procName: 'FAB-Genisis', id: 63 }, par: 5, onChain: 50,
    define: 'A half adder adds two bits: sum is the ones digit, carry is the twos digit (1 + 1 = binary 10).',
    principle: 'sum is XOR and carry is AND. Both start with the same NAND(a, b), so a good design shares it.',
    task: 'Make sum = a XOR b and carry = a AND b.',
    hints: ['Build XOR as in level 4.', 'carry is just NOT g0 — one more gate.'],
  },
  {
    key: 'mux', title: 'Multiplexer — choosing a signal', ins: ['a', 'b', 'sel'], outs: ['out'], ref: { proc: FAB, procName: 'FAB-Genisis', id: 59 }, par: 4, onChain: 44,
    define: 'A 2-to-1 multiplexer copies a to the output when sel is 0 and copies b when sel is 1.',
    principle: 'out = (a AND NOT sel) OR (b AND sel). In NAND form the two ANDs and the OR collapse into three NANDs, plus one NOT for sel.',
    task: 'Make out = b if sel is 1, otherwise a.',
    hints: ['g0 = NOT sel.', 'g1 = NAND(a, g0), g2 = NAND(b, sel).', 'out = NAND(g1, g2).'],
  },
  {
    key: 'maj', title: 'Majority vote', ins: ['a', 'b', 'c'], outs: ['out'], ref: { proc: FAB, procName: 'FAB-Genisis', id: 65 }, par: 6, onChain: 62,
    define: 'Majority outputs 1 when at least two of the three inputs are 1 — a two-out-of-three vote.',
    principle: 'out = (a AND b) OR (c AND (a OR b)). Sharing NAND results between the two halves is how the best on-chain design reaches six gates.',
    task: 'Make out = 1 when two or more inputs are 1.',
    hints: ['NAND(a, b) gives you NOT(a AND b) for free.', 'a OR b needs NOT a and NOT b — or reuse the XOR trick.', 'Try: g0=NAND(a,b), g1=NAND(a,g0), g2=NAND(b,g0), g3=NAND(g1,g2) is a XOR b; then g4=NAND(c,g3), out=NAND(g0,g4).'],
  },
  {
    key: 'full', title: 'Full adder', ins: ['a', 'b', 'cin'], outs: ['sum', 'cout'], ref: { proc: FAB, procName: 'FAB-Genisis', id: 399 }, par: 9, onChain: 121,
    define: 'A full adder adds three bits — a, b and a carry coming in — and returns a sum bit and a carry out.',
    principle: 'Chain two half adders: first a + b, then that sum + cin. The carry out is 1 if either stage carried. With NAND sharing, nine gates suffice; 98 of the 121 full adders on X Layer use exactly nine.',
    task: 'Make sum = a XOR b XOR cin and cout = majority(a, b, cin).',
    hints: ['Build x = a XOR b with four gates; keep g0 = NAND(a, b).', 'Build sum = x XOR cin with four more; keep h0 = NAND(x, cin).', 'cout = NAND(g0, h0).'],
  },
  {
    key: 'gray', title: 'Gray code — the on-chain favourite', ins: ['b0', 'b1', 'b2', 'b3'], outs: ['y0', 'y1', 'y2', 'y3'], ref: { proc: FAB, procName: 'FAB-Genisis', id: 73 }, par: 13, onChain: 1555,
    define: 'Gray code orders numbers so that neighbours differ in one bit. A 4-bit binary-to-Gray converter outputs yi = bi XOR b(i+1), and y3 = b3.',
    principle: 'This is the most copied circuit on X Layer: 1,555 of them, and 1,536 use 20 gates. Three XORs cost twelve, and the top bit must come out of a gate too (TAP-02 never lets an input be an output). The best on-chain design uses 13.',
    task: 'Make y0 = b0 XOR b1, y1 = b1 XOR b2, y2 = b2 XOR b3, y3 = b3.',
    hints: ['Three four-gate XORs cover y0–y2.', 'y3 needs a gate whose value equals b3. NOT(NOT b3) costs two gates — 14 in total.', 'Inside the XOR for y2 you already have t = NAND(b2, b3) and v = NAND(b3, t). Work out NAND(t, v) for b3 = 0 and b3 = 1.'],
  },
  {
    key: 'parity', title: 'Parity of four bits', ins: ['a', 'b', 'c', 'd'], outs: ['odd'], ref: { proc: FAB, procName: 'FAB-Genisis', id: 427 }, par: 12, onChain: 22,
    define: 'Parity tells whether an odd number of inputs are 1 — the simplest error-detecting code.',
    principle: 'odd = a XOR b XOR c XOR d. Three XORs, combined as a tree (a⊕b) ⊕ (c⊕d), keep the chain short.',
    task: 'Make odd = 1 when one or three inputs are 1.',
    hints: ['XOR a with b, and c with d.', 'XOR the two results.'],
  },
];

export const FREE = {
  key: 'free', title: 'Your own circuit', define: 'Design anything with up to 8 inputs and 8 outputs.',
  principle: 'When your design is ready, export it: First Tapeout writes the exact TAP-02 netlist bytes, with the outputs as the last signals, ready for the TapeOut tools you use to tape out. There is no grader here — you are the designer now.',
};
