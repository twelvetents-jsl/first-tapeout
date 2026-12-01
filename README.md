# First Tapeout

**A digital-logic course whose answer key is X Layer.**

Live: https://twelvetents-jsl.github.io/first-tapeout/

Two problems meet here. Logic courses grade with simulators and test scripts that the course itself controls — none grades against circuits that are actually deployed. And thousands of circuits live on X Layer, but there is no course that takes a newcomer from "what is a NAND gate" to a netlist a TapeOut processor accepts. First Tapeout is that on-ramp — and the grading is done by the processor itself.

![First Tapeout](docs/first-tapeout.png)

## A. Definitions

| Term | Meaning in this project |
|---|---|
| Circuit | A TapeOut netlist stored by a processor contract on X Layer: a list of NAND (and LATCH, REF) records (TAP-02). |
| Answer key | A real circuit already on X Layer that computes the level's function. The processor evaluates it on request; it is never copied into the course. |
| Rehearsal | The learner's own netlist, taped out on the same processor inside one simulated call (`eth_call` with a state override — nothing is signed or spent) and evaluated there. |
| Grading | Both sides from the same processor at the same block: the answer key's outputs and the rehearsed outputs of the learner's netlist, for every input row. |
| Par | The fewest NAND gates used by any on-chain circuit that computes the same function — from a survey of 5,077 small combinational circuits (1–4 inputs, up to 4 outputs, no state, up to 80 gates). Not a proven minimum. |

## B. Principle

(1) **The referee is the processor.** The answer comes from `eval()` on a circuit someone else taped out; the learner's answer comes from `eval()` on the learner's own netlist after a rehearsed `tapeout()`. The browser draws and explains, but it does not decide.

(2) **What the learner builds is the netlist.** Each line in the editor is one TAP-02 record, `g3 = NAND(g1, g2)`, referring only to earlier signals. A netlist the processor would refuse fails the rehearsal with the contract's own reason.

(3) **Gate count is money.** A tape-out burns one transistor token per NAND or LATCH and costs the processor's fee (0.0013 OKB on FAB-Genisis, read live). Comparing the learner's count with par turns efficiency into a visible score.

## C. The course

| Level | Function | Answer key (FAB-Genisis, processor 323) | On-chain circuits with this function | Par |
|---|---|---|---|---|
| 1 | NOT | #48 | 414 | 1 |
| 2 | AND | #58 | 58 | 2 |
| 3 | OR (De Morgan) | #51 | 40 | 3 |
| 4 | XOR | #53 | 36 | 4 |
| 5 | Half adder | #63 | 50 | 5 |
| 6 | 2-to-1 multiplexer | #59 | 44 | 4 |
| 7 | Majority of three | #65 | 62 | 6 |
| 8 | Full adder | #399 | 121 | 9 |
| 9 | 4-bit binary-to-Gray | #73 | 1,555 (1,536 of them use 20 gates) | 13 |
| 10 | Parity of four bits | #427 | 22 | 12 |
| — | Your own circuit | — | — | — |

Each level states a definition, the principle, the task and up to three hints. The workbench shows (1) the gate list, (2) a live wiring diagram — click a truth-table row and the wires carrying 1 light up, (3) the truth table with the processor's answers beside the learner's, and (4) the netlist size against par.

## D. Verification

(1) **Grading reads.** For the answer key: `eval(uint256,bytes)` on each of the 2ⁿ rows and `circuitInfo(uint256)`. For the learner: one `eth_call` that places `contracts/TruthTableProbe.sol` (never deployed) at a scratch address, gives it the fee and transistor tokens by state override, calls the processor's real `tapeout()` and then `eval()` on every row built on chain. Reads go through `xlayerrpc.okx.com` with `rpc.xlayer.tech` as fallback; the result names the block.

(2) **Teacher review without a server.** "Copy progress link" encodes the learner's passed designs in the URL. Whoever opens it sees each level rehearsed and graded again on X Layer, with the block number. The link proves the designs are correct, not who made them; binding them to a learner is the job of the planned certificate.

(3) **Export.** The finished design is written as exact TAP-02 bytes with the outputs as the last signals (unused gates dropped), with the fee and transistor cost of taping it out.

(4) **Tests.** `test/run_ui.py` is the browser run used during development; the rehearsal was also checked directly: an XOR netlist returned 0,1,1,0 from FAB-Genisis, identical to answer-key circuit #53, and a netlist with a forward reference was refused with `NAND: future signal`.

## E. Why this and not another logic game

Free tools such as browser NAND puzzles and circuit simulators teach gates well. First Tapeout adds three things they cannot: answer keys that are real circuits in use on X Layer, a referee that is the processor rather than the page, and designs that are, byte for byte, netlists a processor accepts — so the last level ends at a tape-out, not a high score.

## F. Users, reach, revenue

(1) **Learners** — students of digital logic and computer architecture, bootcamp participants, and Web2 developers curious about TapeOut. Reach: university and online-course communities where digital logic is taught every term, and TapeOut channels where newcomers ask how to start designing.

(2) **Teachers and course providers.** Reach: the progress link is the classroom feature, so one teacher brings a class.

(3) **The TapeOut ecosystem.** Every learner who finishes level 10 can design, export and tape out circuits — new designers for processors, Proof-of-Design mining and circuit marketplaces.

Revenue (built: the free course; planned: paid tiers and prices): free for individual learners; **classroom licence** with class dashboards, custom level sets built from any on-chain circuit and completion records — planned at **30 USDT per class per term**; **sponsored levels** built on a project's own circuit — planned at **200 USDT per month**; a **completion certificate** the learner stores on chain from their own wallet, which also ties the work to a person.

## G. Why users pay and keep using it

(1) Teachers pay because grading becomes automatic and the referee is not the teacher's own code: the processor evaluates both answers.

(2) Learners return because par turns every level into a puzzle worth revisiting — matching the leanest design on X Layer is harder than passing.

(3) Sponsors pay because a level built on their circuit puts their design in front of every learner who reaches it.

Next: sequential levels with LATCH records graded through `step()`, so learners meet state as well as logic.

## H. TapeOut pieces used

| Piece | Address / reference |
|---|---|
| FAB-Genisis processor | `0x87bfca3494aa228ff589ab9b642143a5e8c8f9a6` — `eval`, `circuitInfo`, `tapeout` (rehearsed), `TAPEOUT_FEE` |
| Transistor token (ERC-1155) | `0xbe6f94115d32f3ac3252bc4626573e739beeb714` — balance overridden in the rehearsal only |
| Answer-key circuit IDs | 48, 58, 51, 53, 63, 59, 65, 399, 73, 427 on FAB-Genisis |
| Netlist format | TAP-02 — editor records, export bytes, LSB-first input packing |
| Survey | `tools/survey.py` — netlists of small circuits across the 462 processors listed by the factory `0x1f09DAeFA827f02CBb40967cc91b259763760761`, evaluated per TAP-02 and grouped by function (block 77,295,895) |

First Tapeout is a static site with no off-chain assets, so it can be stored in a DeWEB container as it is.

## I. Built for this event

First Tapeout is a new project, written during X Layer TapeOut Accelerate (Oct–Dec 2026).

## J. Run it locally

```
python -m http.server 8000     # then open http://localhost:8000
```

## License

MIT — see `LICENSE`.
