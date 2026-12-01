// The answer key lives on X Layer. For a level, the grader asks the reference circuit's processor to
// evaluate every input row with eval(uint256,bytes) and reads circuitInfo(uint256) for its size —
// all eth_call reads at one pinned block, no wallet.

const NODES = ['https://xlayerrpc.okx.com', 'https://rpc.xlayer.tech'];
const EVAL = '934d06ea', INFO = '084d60f1', FEE = 'adfb2b69';

const u256 = (n) => BigInt(n).toString(16).padStart(64, '0');
function evalCall(proc, id, bits) {
  let byte = 0;
  bits.forEach((b, i) => { if (b) byte |= 1 << i; });
  const data = '0x' + EVAL + u256(id) + u256(64) + u256(1) + byte.toString(16).padStart(2, '0').padEnd(64, '0');
  return { to: proc, data };
}
function bytesOut(h) {
  const x = (h || '').replace(/^0x/, '');
  const off = parseInt(x.slice(0, 64), 16) * 2;
  const len = parseInt(x.slice(off, off + 64), 16);
  const out = [];
  for (let i = 0; i < len; i++) out.push(parseInt(x.slice(off + 64 + i * 2, off + 66 + i * 2), 16));
  return out;
}

async function batch(calls, tag) {
  // public X Layer nodes cap a JSON-RPC batch at ten calls, so ask in slices of eight
  let lastErr;
  for (const url of NODES) {
    try {
      const out = [];
      for (let s = 0; s < calls.length; s += 8) {
        const body = calls.slice(s, s + 8).map((c, i) => ({ jsonrpc: '2.0', id: s + i, method: 'eth_call', params: [c, tag] }));
        const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
        const j = await r.json();
        if (!Array.isArray(j)) throw new Error(j?.error?.message || 'unexpected answer');
        for (const x of j) { if (x.error) throw new Error(x.error.message); out[x.id] = x.result; }
      }
      return { out, node: new URL(url).host };
    } catch (e) { lastErr = e; }
  }
  throw lastErr;
}

async function head() {
  for (const url of NODES) {
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_blockNumber', params: [] }) });
      return parseInt((await r.json()).result, 16);
    } catch { /* next node */ }
  }
  throw new Error('No X Layer node answered.');
}

/** Ask the chain for the reference circuit's outputs on every input row. */
export async function answerKey(ref, nIn, nOut) {
  const block = await head();
  const tag = '0x' + block.toString(16);
  const rows = [];
  for (let x = 0; x < 2 ** nIn; x++) rows.push(Array.from({ length: nIn }, (_, i) => (x >> i) & 1));
  const calls = rows.map((r) => evalCall(ref.proc, ref.id, r));
  calls.push({ to: ref.proc, data: '0x' + INFO + u256(ref.id) });
  const { out, node } = await batch(calls, tag);
  const info = out[rows.length].replace(/^0x/, '');
  const word = (i) => parseInt(info.slice(i * 64, i * 64 + 64), 16);
  const answers = rows.map((_, k) => {
    const bytes = bytesOut(out[k]);
    return Array.from({ length: nOut }, (_, o) => (bytes[o >> 3] >> (o & 7)) & 1);
  });
  return { block, node, rows, answers, info: { nIn: word(0), nOut: word(1), nState: word(2), gates: word(3) } };
}

/** The processor's tape-out fee, for the export panel. */
export async function tapeoutFee(proc) {
  const block = await head();
  const { out } = await batch([{ to: proc, data: '0x' + FEE }], '0x' + block.toString(16));
  return { block, wei: BigInt(out[0]) };
}

// ---- Rehearsal: the processor evaluates the learner's own netlist -------------------------------
// One eth_call with a state override: TruthTableProbe (contracts/TruthTableProbe.sol, never deployed)
// is placed at a scratch address, given the tape-out fee and transistor tokens, tapes the learner's
// netlist out on the real processor and has the processor evaluate every input row.
const PROBE = '0x00000000000000000000000000000000f1757a9e';
const PAYER = '0x0000000000000000000000000000000000005eed';
const PROBE_CODE = '0x6080604052600436106100295760003560e01c8063150b7a021461002e5780638126335214610078575b600080fd5b34801561003a57600080fd5b5061005a6100493660046103dd565b630a85bd0160e11b95945050505050565b6040516001600160e01b031990911681526020015b60405180910390f35b61008b610086366004610460565b610099565b60405161006f929190610526565b60006060600a8463ffffffff1611156100f85760405162461bcd60e51b815260206004820152601860248201527f70726f62653a206174206d6f737420313020696e707574730000000000000000604482015260640160405180910390fd5b604051637bd3ac1d60e01b81526001600160a01b03881690637bd3ac1d90349061012c908a908a908a908a90600401610592565b60206040518083038185885af115801561014a573d6000803e3d6000fd5b50505050506040513d601f19601f8201168201806040525081019061016f91906105d6565b9150600163ffffffff85161b8067ffffffffffffffff811115610194576101946105ef565b6040519080825280602002602001820160405280156101c757816020015b60608152602001906001900390816101b25790505b50915060005b8181101561036c57600060086101ea63ffffffff89166007610605565b6101f49190610642565b67ffffffffffffffff81111561020c5761020c6105ef565b6040519080825280601f01601f191660200182016040528015610236576020820181803683370190505b50905060005b8763ffffffff168110156102d2578083901c6001166001036102ca57610263600882610656565b6001901b60f81b82610276600884610642565b815181106102865761028661066a565b01602001516001600160f81b03191617826102a2600884610642565b815181106102b2576102b261066a565b60200101906001600160f81b031916908160001a9053505b60010161023c565b506040516349a6837560e11b81526001600160a01b038b169063934d06ea906103019088908590600401610680565b600060405180830381865afa15801561031e573d6000803e3d6000fd5b505050506040513d6000823e601f3d908101601f1916820160405261034691908101906106a1565b8483815181106103585761035861066a565b6020908102919091010152506001016101cd565b50509550959350505050565b80356001600160a01b038116811461038f57600080fd5b919050565b60008083601f8401126103a657600080fd5b50813567ffffffffffffffff8111156103be57600080fd5b6020830191508360208285010111156103d657600080fd5b9250929050565b6000806000806000608086880312156103f557600080fd5b6103fe86610378565b945061040c60208701610378565b935060408601359250606086013567ffffffffffffffff81111561042f57600080fd5b61043b88828901610394565b969995985093965092949392505050565b803563ffffffff8116811461038f57600080fd5b60008060008060006080868803121561047857600080fd5b61048186610378565b9450602086013567ffffffffffffffff81111561049d57600080fd5b6104a988828901610394565b90955093506104bc90506040870161044c565b91506104ca6060870161044c565b90509295509295909350565b60005b838110156104f15781810151838201526020016104d9565b50506000910152565b600081518084526105128160208601602086016104d6565b601f01601f19169290920160200192915050565b6000604082018483526040602084015280845180835260608501915060608160051b86010192506020860160005b8281101561058557605f198786030184526105708583516104fa565b94506020938401939190910190600101610554565b5092979650505050505050565b60608152836060820152838560808301376000608085830181019190915263ffffffff9384166020830152919092166040830152601f909201601f19160101919050565b6000602082840312156105e857600080fd5b5051919050565b634e487b7160e01b600052604160045260246000fd5b8082018082111561062657634e487b7160e01b600052601160045260246000fd5b92915050565b634e487b7160e01b600052601260045260246000fd5b6000826106515761065161062c565b500490565b6000826106655761066561062c565b500690565b634e487b7160e01b600052603260045260246000fd5b82815260406020820152600061069960408301846104fa565b949350505050565b6000602082840312156106b357600080fd5b815167ffffffffffffffff8111156106ca57600080fd5b8201601f810184136106db57600080fd5b805167ffffffffffffffff8111156106f5576106f56105ef565b604051601f8201601f19908116603f0116810167ffffffffffffffff81118282101715610724576107246105ef565b60405281815282820160200186101561073c57600080fd5b61074d8260208301602086016104d6565b9594505050505056fea26469706673582212203d3ad377fc41cd974d7b3a8af3a3120d5c7f7ccd4944700107d43ad8e74dd40f64736f6c634300081c0033';
const PROBE_SEL = '81263352';            // probe(address,bytes,uint32,uint32)
const TRANSISTORS = '0xbe6f94115d32f3ac3252bc4626573e739beeb714';  // FAB-Genisis transistors(): ERC-1155, token 0
// keccak(PROBE . keccak(0 . ERC1155 balances slot)) — the probe's transistor balance, precomputed
const PROBE_BALANCE_SLOT = '0x1fcf265cd1ea5f43ef00fa5d8693408bfe937b64506d121556ef84f0aee8925b';

function errorText(e) {
  const d = (e && e.data || '').replace(/^0x/, '');
  if (d.startsWith('08c379a0')) {
    const n = parseInt(d.slice(8 + 64, 8 + 128), 16);
    return new TextDecoder().decode(Uint8Array.from((d.slice(8 + 128, 8 + 128 + n * 2).match(/../g) || []).map((b) => parseInt(b, 16))));
  }
  return (e && e.message) || 'the processor refused it';
}

export async function rehearse(proc, netBytes, nIn, nOut) {
  const block = await head();
  const tag = '0x' + block.toString(16);
  const { out: [feeHex] } = await batch([{ to: proc, data: '0x' + FEE }], tag);
  const net = [...netBytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  const data = '0x' + PROBE_SEL + u256(0).slice(0, 24) + proc.replace(/^0x/, '').toLowerCase() + u256(128) + u256(nIn) + u256(nOut) + u256(netBytes.length) + net.padEnd(Math.ceil(net.length / 64) * 64, '0');
  const params = [{ from: PAYER, to: PROBE, data, value: '0x' + BigInt(feeHex).toString(16), gas: '0x1c9c380' }, tag, {
    [PAYER]: { balance: '0x3635c9adc5dea00000' },
    [PROBE]: { code: PROBE_CODE },
    [TRANSISTORS]: { stateDiff: { [PROBE_BALANCE_SLOT]: '0x' + u256(2n ** 40n) } },
  }];
  let lastErr;
  for (const url of NODES) {
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params }) });
      const j = await r.json();
      if (j.error) {
        if (j.error.data) return { ok: false, block, reason: errorText(j.error) };
        throw new Error(j.error.message);
      }
      const x = j.result.replace(/^0x/, '');
      const word = (byte) => parseInt(x.slice(byte * 2, byte * 2 + 64), 16);
      const id = word(0), at = word(32), n = word(at);
      const answers = [];
      for (let k = 0; k < n; k++) {
        const o = at + 32 + word(at + 32 + 32 * k);
        const len = word(o);
        const bytes = (x.slice((o + 32) * 2, (o + 32 + len) * 2).match(/../g) || []).map((b) => parseInt(b, 16));
        answers.push(Array.from({ length: nOut }, (_, i) => (bytes[i >> 3] >> (i & 7)) & 1));
      }
      return { ok: true, block, id, answers, node: new URL(url).host };
    } catch (e) { lastErr = e; }
  }
  throw lastErr;
}
