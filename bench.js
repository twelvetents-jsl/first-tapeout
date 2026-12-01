import { LEVELS, FREE } from './course.js';
import { answerKey, tapeoutFee, rehearse } from './grader.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const STORE = 'first-tapeout.v1';
const saved = JSON.parse(localStorage.getItem(STORE) || '{}');
const persist = () => localStorage.setItem(STORE, JSON.stringify(saved));

let level = null;      // current level (or FREE spec)
let design = null;     // { gates: [[a,b],...], outs: [signal,...] }
let pick = 0;          // selected truth-table row
let key = null;        // answer key from X Layer for the current level
let hintsShown = 0;

// ------------------------------------------------------------ the netlist model (TAP-02 numbering)
// 0 = constant 0, 1 = constant 1, 2.. = inputs, then one signal per gate, in order.
const nIn = () => level.ins.length;
const label = (s) => (s === 0 ? '0' : s === 1 ? '1' : s < 2 + nIn() ? level.ins[s - 2] : 'g' + (s - 2 - nIn()));

function run(gates, bits) {
  const v = [0, 1, ...bits];
  for (const [a, b] of gates) v.push(v[a] && v[b] ? 0 : 1);
  return v;
}

/** The exact netlist that would go on chain: unused gates dropped, outputs moved to the end in order
 *  (TAP-02 §3: outputs are the last signals and are always produced by gates). */
function finalize(d) {
  const base = 2 + nIn();
  const body = d.gates.map((g) => g.slice());
  const tails = d.outs.map((s) => {
    if (s === 0) return [1, 1];
    if (s === 1) return [0, 0];
    if (s < base) { body.push([s, s]); return [base + body.length - 1, base + body.length - 1]; }
    return body[s - base];
  });
  const used = new Uint8Array(body.length);
  const mark = (s) => { const st = [s]; while (st.length) { const x = st.pop(); if (x < base || used[x - base]) continue; used[x - base] = 1; st.push(...body[x - base]); } };
  tails.forEach(([a, b]) => { mark(a); mark(b); });
  const map = new Map([[0, 0], [1, 1]]);
  for (let i = 0; i < nIn(); i++) map.set(2 + i, 2 + i);
  const out = [];
  body.forEach(([a, b], i) => { if (used[i]) { map.set(base + i, base + out.length); out.push([map.get(a), map.get(b)]); } });
  tails.forEach(([a, b]) => out.push([map.get(a), map.get(b)]));
  return out;
}
function netBytes(gates) {
  const b = new Uint8Array(gates.length * 7);
  gates.forEach(([x, y], i) => b.set([0, x >> 16, (x >> 8) & 255, x & 255, y >> 16, (y >> 8) & 255, y & 255], i * 7));
  return b;
}
const outsOf = (final, bits, n) => run(final, bits).slice(-n);
const rowsOf = (n) => Array.from({ length: 2 ** n }, (_, x) => Array.from({ length: n }, (_, i) => (x >> i) & 1));

// ------------------------------------------------------------ level loading
function open(lv) {
  level = lv;
  key = null; pick = 0; hintsShown = 0;
  const s = saved[lv.key];
  design = s ? { gates: s.gates.map((g) => g.slice()), outs: s.outs.slice() } : { gates: [], outs: lv.outs.map(() => 0) };
  $('#title').textContent = lv.title;
  $('#define').innerHTML = `<b>Definition.</b> ${esc(lv.define)}`;
  $('#principle').innerHTML = `<b>Principle.</b> ${esc(lv.principle)}`;
  $('#task').innerHTML = lv.task ? `<b>Task.</b> ${esc(lv.task)}` : '';
  $('#refline').innerHTML = lv.ref ? `Answer key: circuit <b>#${lv.ref.id}</b> on ${esc(lv.ref.procName)} <code>${lv.ref.proc.slice(0, 8)}…</code> · ${lv.onChain.toLocaleString('en')} circuits on X Layer compute this · the leanest of them uses <b>${lv.par}</b> NAND gate${lv.par === 1 ? "" : "s"} (par)` : 'Free design — no answer key.';
  $('#hints').innerHTML = ''; $('#hintbtn').hidden = !lv.hints; $('#check').hidden = !lv.ref; $('#freeconf').hidden = lv !== FREE;
  $('#verdict').innerHTML = '';
  draw();
  drawNav();
}

function save(passed) {
  const prev = saved[level.key] || {};
  saved[level.key] = { gates: design.gates, outs: design.outs, passed: passed ?? prev.passed ?? false, best: prev.best, block: prev.block };
  persist();
}

// ------------------------------------------------------------ editor
function options(limit, sel) {
  let h = '';
  for (let s = 0; s < limit; s++) h += `<option value="${s}"${s === sel ? ' selected' : ''}>${esc(label(s))}</option>`;
  return h;
}
function drawEditor() {
  const base = 2 + nIn();
  $('#gates').innerHTML = design.gates.map(([a, b], k) => `<li><span class="gname">g${k}</span> = NAND(<select data-k="${k}" data-p="0">${options(base + k, a)}</select>, <select data-k="${k}" data-p="1">${options(base + k, b)}</select>)<button class="del" data-del="${k}" title="Remove this gate">×</button></li>`).join('') || '<li class="empty">No gates yet — add your first NAND.</li>';
  $('#outs').innerHTML = level.outs.map((o, i) => `<label>${esc(o)} ← <select data-o="${i}">${options(base + design.gates.length, design.outs[i])}</select></label>`).join('');
  $('#gates').querySelectorAll('select').forEach((el) => (el.onchange = () => { design.gates[+el.dataset.k][+el.dataset.p] = +el.value; changed(); }));
  $('#gates').querySelectorAll('[data-del]').forEach((el) => (el.onclick = () => removeGate(+el.dataset.del)));
  $('#outs').querySelectorAll('select').forEach((el) => (el.onchange = () => { design.outs[+el.dataset.o] = +el.value; changed(); }));
}
function removeGate(k) {
  const s = 2 + nIn() + k;
  const fix = (x) => (x === s ? 0 : x > s ? x - 1 : x);
  design.gates.splice(k, 1);
  design.gates = design.gates.map(([a, b]) => [fix(a), fix(b)]);
  design.outs = design.outs.map(fix);
  changed();
}
function changed() { key = null; $('#verdict').innerHTML = ''; save(); draw(); }

// ------------------------------------------------------------ diagram
function drawDiagram() {
  const base = 2 + nIn();
  const gates = design.gates;
  const depth = [0, 0, ...level.ins.map(() => 0)];
  gates.forEach(([a, b]) => depth.push(1 + Math.max(depth[a], depth[b])));
  const cols = new Map();
  const place = (s) => { const c = s < base ? 0 : depth[s]; if (!cols.has(c)) cols.set(c, []); cols.get(c).push(s); };
  const usesConst = (c) => gates.some((g) => g.includes(c)) || design.outs.includes(c);
  for (let i = 0; i < nIn(); i++) place(2 + i);
  if (usesConst(0)) place(0);
  if (usesConst(1)) place(1);
  gates.forEach((_, k) => place(base + k));
  const maxCol = Math.max(0, ...cols.keys());
  const pos = new Map();
  let maxRows = 1;
  for (const [c, list] of cols) { list.forEach((s, r) => pos.set(s, { x: 60 + c * 120, y: 40 + r * 66 })); maxRows = Math.max(maxRows, list.length); }
  const W = 60 + (maxCol + 1) * 120 + 130, H = Math.max(40 + maxRows * 66, 46 + level.outs.length * 60);
  const vals = run(gates, rowsOf(nIn())[pick] || []);
  const outPin = (s) => { const p = pos.get(s); return s < base ? { x: p.x + 14, y: p.y } : { x: p.x + 58, y: p.y }; };
  const col = (s) => (vals[s] ? 'hot' : 'cold');
  let wires = '', nodes = '';
  gates.forEach(([a, b], k) => {
    const s = base + k, p = pos.get(s);
    [[a, p.y - 9], [b, p.y + 9]].forEach(([src, y]) => {
      const o = outPin(src), mx = (o.x + p.x) / 2;
      wires += `<path class="w ${col(src)}" d="M${o.x},${o.y} C${mx},${o.y} ${mx},${y} ${p.x},${y}"/>`;
    });
    nodes += `<g class="gate ${col(s)}"><path d="M${p.x},${p.y - 17} h22 a17,17 0 0 1 0,34 h-22 z"/><circle cx="${p.x + 44}" cy="${p.y}" r="5"/><text x="${p.x + 18}" y="${p.y + 4}">g${k}</text></g>`;
  });
  for (const s of [...Array(nIn()).keys()].map((i) => 2 + i).concat(usesConst(0) ? [0] : [], usesConst(1) ? [1] : [])) {
    const p = pos.get(s);
    nodes += `<g class="pin ${col(s)}"><circle cx="${p.x}" cy="${p.y}" r="14"/><text x="${p.x}" y="${p.y + 4}">${esc(label(s))}</text></g>`;
  }
  const ox = 60 + (maxCol + 1) * 120 + 20;
  level.outs.forEach((name, i) => {
    const y = 46 + i * 60, src = design.outs[i];
    if (pos.has(src)) { const o = outPin(src); wires += `<path class="w ${col(src)} out" d="M${o.x},${o.y} C${(o.x + ox) / 2},${o.y} ${(o.x + ox) / 2},${y} ${ox},${y}"/>`; }
    nodes += `<g class="opin ${col(src)}"><rect x="${ox}" y="${y - 13}" width="96" height="26" rx="13"/><text x="${ox + 48}" y="${y + 4}">${esc(name)} = ${vals[src] ?? 0}</text></g>`;
  });
  $('#diagram').innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${Math.min(W * 1.15, 1300)}" style="max-width:100%">${wires}${nodes}</svg>`;
}

// ------------------------------------------------------------ truth table
function drawTable() {
  const final = finalize(design);
  const n = level.outs.length;
  const head = level.ins.map((i) => `<th>${esc(i)}</th>`).join('') + level.outs.map((o) => `<th class="you">${esc(o)}<small>${key?.mine ? 'yours, on X Layer' : 'yours'}</small></th>`).join('') + (level.ref ? level.outs.map((o) => `<th class="key">${esc(o)}<small>X Layer</small></th>`).join('') + '<th></th>' : '');
  const body = rowsOf(nIn()).map((r, x) => {
    const mine = key?.mine ? key.mine[x] : outsOf(final, r, n);
    const ans = key?.answers[x];
    const ok = ans ? mine.every((v, i) => v === ans[i]) : null;
    return `<tr data-x="${x}" class="${x === pick ? 'pick' : ''} ${ok === false ? 'bad' : ''}">${r.map((b) => `<td>${b}</td>`).join('')}${mine.map((b) => `<td class="you">${b}</td>`).join('')}${level.ref ? (ans ? ans.map((b) => `<td class="key">${b}</td>`).join('') : level.outs.map(() => '<td class="key">·</td>').join('')) + `<td>${ok === null ? '' : ok ? '✓' : '✗'}</td>` : ''}</tr>`;
  }).join('');
  $('#table').innerHTML = `<thead><tr>${head}</tr></thead><tbody>${body}</tbody>`;
  $('#table').querySelectorAll('tbody tr').forEach((tr) => (tr.onclick = () => { pick = +tr.dataset.x; drawDiagram(); drawTable(); }));
  $('#count').innerHTML = `Your netlist: <b>${final.length}</b> NAND gate${final.length === 1 ? '' : 's'} · ${final.length * 7} bytes${level.par ? ` · par ${level.par}` : ''}${final.length !== design.gates.length ? ' <span class="note">(unused gates are left out; an output taken straight from an input needs an extra gate)</span>' : ''}`;
}

function draw() { drawEditor(); drawDiagram(); drawTable(); }

// ------------------------------------------------------------ grading
async function check() {
  const btn = $('#check');
  btn.disabled = true; btn.textContent = 'Asking X Layer…';
  try {
    const final = finalize(design);
    if (!final.length) throw new Error('add at least one gate first');
    // Both sides of the comparison come from the processor: the answer key with eval(), and the
    // learner's own netlist through a simulated tape-out followed by eval() on every row.
    const [k, mine] = await Promise.all([answerKey(level.ref, nIn(), level.outs.length), rehearse(level.ref.proc, netBytes(final), nIn(), level.outs.length)]);
    key = k;
    if (!mine.ok) {
      $('#verdict').innerHTML = `<div class="fail"><b>The processor refused your netlist:</b> “${esc(mine.reason)}”. A real tape-out would fail the same way.</div>`;
      drawTable(); return;
    }
    key.mine = mine.answers;
    const wrong = key.rows.filter((r, x) => mine.answers[x].some((v, i) => v !== key.answers[x][i])).length;
    const passed = wrong === 0;
    if (passed) {
      const prev = saved[level.key] || {};
      save(true);
      saved[level.key].best = Math.min(prev.best ?? Infinity, final.length);
      saved[level.key].block = key.block;
      persist();
    }
    const vs = final.length <= level.par ? (final.length < level.par ? 'fewer gates than any circuit on X Layer uses for this' : `as few gates as the leanest of the ${level.onChain.toLocaleString('en')} circuits on X Layer that compute this`) : `${final.length - level.par} more than the leanest on-chain circuit`;
    $('#verdict').innerHTML = passed
      ? `<div class="pass"><b>Passed.</b> FAB-Genisis taped out your ${final.length}-gate netlist in a simulated call (it would be circuit #${mine.id}) and evaluated all ${key.rows.length} rows; every row equals answer-key circuit #${level.ref.id}, evaluated by the same processor at block ${key.block.toLocaleString('en')}. ${vs[0].toUpperCase() + vs.slice(1)}.</div>`
      : `<div class="fail"><b>${wrong} of ${key.rows.length} rows differ</b> between your netlist and circuit #${level.ref.id}, both evaluated by FAB-Genisis. The red rows show where — click one to follow the signals.</div>`;
    drawTable(); drawNav();
  } catch (e) {
    $('#verdict').innerHTML = `<div class="fail">${esc(e.message.startsWith('add') ? 'Add at least one gate first.' : 'No X Layer node answered (' + e.message + '). Try again.')}</div>`;
  } finally {
    btn.disabled = false; btn.textContent = 'Check with X Layer';
  }
}

// ------------------------------------------------------------ navigation, sharing, export
function drawNav() {
  $('#levels').innerHTML = LEVELS.map((lv, i) => {
    const s = saved[lv.key];
    const mark = s?.passed ? (s.best <= lv.par ? '★' : '✓') : '';
    return `<li class="${lv === level ? 'on' : ''}" data-i="${i}"><span>${i + 1}</span>${esc(lv.title.split(' —')[0])}<em>${mark}</em></li>`;
  }).join('') + `<li class="${level === FREE ? 'on' : ''}" data-i="free"><span>✎</span>Your own circuit</li>`;
  $('#levels').querySelectorAll('li').forEach((li) => (li.onclick = () => open(li.dataset.i === 'free' ? FREE : LEVELS[+li.dataset.i])));
  const done = LEVELS.filter((l) => saved[l.key]?.passed).length;
  $('#progress').textContent = `${done} of ${LEVELS.length} levels passed`;
}

function shareLink() {
  const work = {};
  for (const lv of LEVELS) if (saved[lv.key]?.passed) work[lv.key] = { g: saved[lv.key].gates, o: saved[lv.key].outs };
  const b64 = btoa(JSON.stringify(work)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${location.origin}${location.pathname}?work=${b64}`;
}

async function review(b64) {
  const work = JSON.parse(atob(b64.replace(/-/g, '+').replace(/_/g, '/')));
  $('#review').hidden = false;
  const rows = [];
  for (const lv of LEVELS) {
    if (!work[lv.key]) { rows.push(`<tr><td>${esc(lv.title)}</td><td colspan="3" class="muted">not submitted</td></tr>`); continue; }
    level = lv; design = { gates: work[lv.key].g, outs: work[lv.key].o };
    const final = finalize(design);
    try {
      const [k, mine] = await Promise.all([answerKey(lv.ref, lv.ins.length, lv.outs.length), rehearse(lv.ref.proc, netBytes(final), lv.ins.length, lv.outs.length)]);
      const ok = mine.ok && k.rows.every((r, x) => mine.answers[x].every((v, i) => v === k.answers[x][i]));
      rows.push(`<tr><td>${esc(lv.title)}</td><td>${final.length} gates (par ${lv.par})</td><td class="${ok ? 'ok' : 'no'}">${ok ? 'correct — processor-evaluated' : 'wrong'}</td><td>block ${k.block.toLocaleString('en')}</td></tr>`);
    } catch (e) { rows.push(`<tr><td>${esc(lv.title)}</td><td colspan="3">could not reach X Layer</td></tr>`); }
    $('#reviewtable').innerHTML = rows.join('');
  }
}

async function exportPanel() {
  const final = finalize(design);
  const bytes = netBytes(final);
  const hex = [...bytes].map((x) => x.toString(16).padStart(2, '0')).join('');
  $('#exportbox').hidden = false;
  $('#exporthex').value = `nIn = ${nIn()}, nOut = ${level.outs.length}\nnetlist (TAP-02, ${final.length} NAND records):\n0x${hex}`;
  $('#exportbin').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes])); a.download = `${level.key}.netlist.bin`; a.click(); };
  try {
    const fee = await tapeoutFee(LEVELS[0].ref.proc);
    $('#exportcost').innerHTML = `Taping this out on FAB-Genisis would cost the processor's fee of <b>${(Number(fee.wei) / 1e18).toString()} OKB</b> (read at block ${fee.block.toLocaleString('en')}) and burn <b>${final.length}</b> transistor token${final.length === 1 ? '' : 's'} — one per gate. Every gate you save is a token you keep.`;
  } catch { $('#exportcost').textContent = ''; }
}

function setupFree() {
  $('#freeapply').onclick = () => {
    const ins = $('#freeins').value.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 8);
    const outs = $('#freeouts').value.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 8);
    if (!ins.length || !outs.length) return;
    FREE.ins = ins; FREE.outs = outs;
    saved.free = { gates: [], outs: outs.map(() => 0) }; persist();
    open(FREE);
  };
}

// ------------------------------------------------------------ start
FREE.ins = ['a', 'b']; FREE.outs = ['out'];
$('#add').onclick = () => { const s = 2 + nIn() + design.gates.length - 1; design.gates.push([Math.max(2, s), Math.max(2, s)]); changed(); };
$('#check').onclick = check;
$('#hintbtn').onclick = () => { if (level.hints && hintsShown < level.hints.length) { hintsShown++; $('#hints').innerHTML = level.hints.slice(0, hintsShown).map((h) => `<li>${esc(h)}</li>`).join(''); } };
$('#share').onclick = async (e) => { const url = shareLink(); try { await navigator.clipboard.writeText(url); e.target.textContent = 'Link copied'; } catch { prompt('Copy your progress link', url); } };
$('#export').onclick = exportPanel;
$('#reset').onclick = () => { design = { gates: [], outs: level.outs.map(() => 0) }; changed(); };
setupFree();
const params = new URLSearchParams(location.search);
if (params.get('work')) { await review(params.get('work')); }
open(LEVELS.find((l) => !saved[l.key]?.passed) || LEVELS[0]);
