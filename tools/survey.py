"""First Tapeout survey — which functions do the small circuits on X Layer compute, and how few
NAND gates does the best of them use?

1. list every processor (factory cpuCount / cpuAt) and its circuits (nextId);
2. read circuitInfo for each circuit; keep combinational ones with 1-4 inputs, <= 4 outputs, <= 80 gates;
3. read their netlists, evaluate every input row per TAP-02 (NAND-only netlists; LATCH/REF skipped);
4. group by truth table and write data/targets.json with count, par and one FAB-Genisis representative.
Standard library only.   usage: python tools/survey.py data/targets.json
"""
import collections, json, sys, time, urllib.request

NODE = 'https://rpc.xlayer.tech'
FACTORY = '0x1f09DAeFA827f02CBb40967cc91b259763760761'
FAB = 323  # FAB-Genisis, the busiest public processor
LEVELS = {'not': ('10',), 'and': ('0001',), 'or': ('0111',), 'xor': ('0110',), 'half': ('0110', '0001'), 'mux': ('01010011',),
          'maj': ('00010111',), 'full': ('01101001', '00010111'), 'parity': ('0110100110010110',),
          'gray': ('0110011001100110', '0011110000111100', '0000111111110000', '0000000011111111')}


def rpc(body):
    for t in range(6):
        try:
            return json.load(urllib.request.urlopen(urllib.request.Request(NODE, json.dumps(body).encode(), {'content-type': 'application/json'}), timeout=60))
        except Exception:
            time.sleep(1 + t)
    raise SystemExit('X Layer node did not answer')


def eth_calls(pairs, tag):
    res = [''] * len(pairs)
    for s in range(0, len(pairs), 10):
        reply = rpc([{'jsonrpc': '2.0', 'id': s + k, 'method': 'eth_call', 'params': [{'to': to, 'data': data}, tag]} for k, (to, data) in enumerate(pairs[s:s + 10])])
        for r in reply if isinstance(reply, list) else []:
            res[r['id']] = r.get('result') or ''
    return res


u = lambda n: '%064x' % n


def netlist_gates(hexdata):
    x = hexdata[2:]
    off = int(x[:64], 16) * 2
    raw = bytes.fromhex(x[off + 64: off + 64 + 2 * int(x[off:off + 64], 16)])
    if len(raw) % 7 or any(raw[i] != 0 for i in range(0, len(raw), 7)):
        return None  # LATCH or REF records: not part of this survey
    return [(int.from_bytes(raw[i + 1:i + 4], 'big'), int.from_bytes(raw[i + 4:i + 7], 'big')) for i in range(0, len(raw), 7)]


def truth(gates, n_in, n_out):
    cols = [[] for _ in range(n_out)]
    for row in range(2 ** n_in):
        sig = [0, 1] + [(row >> i) & 1 for i in range(n_in)]
        for a, b in gates:
            sig.append(1 - (sig[a] & sig[b]))
        for o in range(n_out):
            cols[o].append(str(sig[len(sig) - n_out + o]))
    return tuple(''.join(c) for c in cols)


def main(out):
    tag = rpc({'jsonrpc': '2.0', 'id': 1, 'method': 'eth_blockNumber', 'params': []})['result']
    n = int(eth_calls([(FACTORY, '0xa94da8a7')], tag)[0], 16)
    procs = ['0x' + h[-40:] for h in eth_calls([(FACTORY, '0x4bc7cbbd' + u(i)) for i in range(n)], tag)]
    nexts = [int(h, 16) if h else 1 for h in eth_calls([(p, '0x61b8ce8c') for p in procs], tag)]
    ids = [(i, c) for i in range(n) for c in range(1, nexts[i])]
    info = eth_calls([(procs[i], '0x084d60f1' + u(c)) for i, c in ids], tag)
    small = []
    for (i, c), h in zip(ids, info):
        if len(h) < 258: continue
        n_in, n_out, n_state, g = (int(h[2 + 64 * k: 66 + 64 * k], 16) for k in range(4))
        if 1 <= n_in <= 4 and n_out <= 4 and n_state == 0 and g <= 80: small.append((i, c, n_in, n_out))
    nets = eth_calls([(procs[i], '0x3fc4be56' + u(c)) for i, c, _, _ in small], tag)
    groups = collections.defaultdict(list)
    for (i, c, n_in, n_out), h in zip(small, nets):
        gates = netlist_gates(h) if h else None
        if gates is not None and all(a < 2 + n_in + k and b < 2 + n_in + k for k, (a, b) in enumerate(gates)):
            groups[truth(gates, n_in, n_out)].append((i, c, len(gates)))
    targets = {}
    for key, cols in LEVELS.items():
        found = groups.get(cols, [])
        if not found: continue
        rep = min(found, key=lambda t: (t[0] != FAB, t[2], t[1]))
        targets[key] = {'count': len(found), 'par': min(t[2] for t in found), 'cols': list(cols),
                        'rep': {'procNo': rep[0], 'proc': procs[rep[0]], 'id': rep[1], 'gates': rep[2]}}
    json.dump({'block': int(tag, 16), 'surveyed': sum(len(v) for v in groups.values()), 'targets': targets}, open(out, 'w'), indent=1)
    print('block', int(tag, 16), 'small circuits', len(small), 'decoded', sum(len(v) for v in groups.values()))
    for k, v in targets.items(): print(f"{k:7} {v['count']:5} par {v['par']:3}  rep #{v['rep']['id']} on processor {v['rep']['procNo']}")


if __name__ == '__main__':
    main(sys.argv[1] if len(sys.argv) > 1 else 'data/targets.json')
