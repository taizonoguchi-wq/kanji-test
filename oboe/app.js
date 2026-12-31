(async () => {
const $ = id => document.getElementById(id), app = $('app'), dlg = $('dlg');
const NS = 'http://www.w3.org/2000/svg', ORDER = [6, 5, 4, 3, 2, 1];
function h(tag, at = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(at)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e && k !== 'style') e[k] = v; else e.setAttribute(k, v);
  }
  e.append(...kids.flat(2).filter(x => x != null && x !== false)); return e;
}
const s = (tag, at) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); return e; };


// ---- 端末内の保存 ----
const mem = {};
const ls = {
  get(k) { try { const v = localStorage.getItem('ob.' + k); return v == null ? mem[k] ?? null : JSON.parse(v); } catch { return mem[k] ?? null; } },
  set(k, v) { mem[k] = v; try { localStorage.setItem('ob.' + k, JSON.stringify(v)); } catch {} },
  del(k) { delete mem[k]; try { localStorage.removeItem('ob.' + k); } catch {} }
};
let P, S = {};
try {
  const j = f => fetch(f).then(r => { if (!r.ok) throw 0; return r.json(); });
  let st; [P, st] = await Promise.all([j('pages.json'), j('strokes.json')]);
  for (const x of st) S[x.c] = x.s;
} catch { $('load').textContent = 'おぼえ帳を読みこめませんでした。電波をたしかめて、ページを開き直してください。'; return; }
P.forEach(p => { p.id = p.ks.map(k => k.c).join(''); });
const pageOf = Object.fromEntries(P.map(p => [p.id, p])), KJ = Object.fromEntries(P.flatMap(p => p.ks.map(k => [k.c, k]))), ALL = Object.keys(S), units = [...new Set(P.map(p => p.u))];

// ---- 記録 ----
// days: {id: {at, day, pg:[{p:ページ, m:[文ごとの○×(1回目)], r:やり直しの回数, cw:[使った熟語]}]}}   ink: {d:[文ごとの字], c:[作文]}
// comp は1日の文の数。前は1枚ごとの数だったので、v のない設定は2にする（なしは、なしのまま）
function fixCfg(c) { c = {n: 2, comp: 2, off: [], ...c}; if (!(c.v >= 2)) { if (c.comp) c.comp = 2; } if (!(c.v >= 3)) { if (c.n === 1) c.n = 2; c.v = 3; } if (!(c.v >= 4)) { const nu = ['30〜32', '37・38', '46・47', '53・54'].map(x => '6上 漢字' + x), old = units.filter(u => u.startsWith('6上') && !nu.includes(u)); if (old.every(u => c.off.includes(u))) c.off = [...new Set([...c.off, ...nu])]; c.v = 4; } if (!(c.v >= 5)) { const on = new Set(units.filter(u => !u.startsWith('5上') && !c.off.includes(u)).map(u => u.split(' ')[0])); if (on.size === 1) c.off = [...new Set([...c.off, ...units.filter(u => u.startsWith('5上'))])]; c.v = 5; } return c; } // v3：1日8字を続けて出す形にしたとき、4字の設定を8字にもどした。v4：6年上を使わない設定なら、あとから足した6年上の回も使わない。v5：1つの学年だけにしている設定なら、あとから足した5年上は使わない
let days = ls.get('days') || {}, dirty = ls.get('dirty') || {}, cfg = fixCfg(ls.get('cfg')), db = null, link = 'wait', busy = false, view = 'home';
const saveLocal = () => { ls.set('days', days); ls.set('dirty', dirty); };
const plain = x => JSON.parse(JSON.stringify(x));
async function sync() {
  if (!db || busy) return; busy = true;
  try {
    for (const id of Object.keys(dirty)) {
      const tag = dirty[id];
      if (tag === 'del') { await db.doc('days/' + id).delete(); for (let i = 0; i < 3; i++) await db.doc(`ink/${id}-${i}`).delete(); }
      else if (id === 'cfg') await db.doc('cfg/main').set(plain(cfg));
      else if (days[id]) {
        const ink = ls.get('ink.' + id);
        const x = days[id]; await db.doc('days/' + id).set({at: x.at, day: x.day, pg: x.pg.map(g => ({...g, m: g.m.map(a => ({a})), cw: g.cw.map(a => ({a}))})), ...(x.cn ? {cn: x.cn} : {})});
        if (ink) for (let i = 0; i < ink.length; i++) if (ink[i]) await db.doc(`ink/${id}-${i}`).set({w: JSON.stringify(ink[i])}); // 1枚ずつ分けて置く
        if (ink && dirty[id] === tag) ls.del('ink.' + id);
      }
      if (dirty[id] === tag) delete dirty[id];
      saveLocal();
    }
    link = 'ok';
  } catch { link = 'err'; }
  busy = false; status();
  if (link === 'ok' && Object.keys(dirty).length) sync();
}
const touch = (id, del) => { dirty[id] = del ? 'del' : Date.now(); saveLocal(); sync(); };
async function getInk(id) {
  const l = ls.get('ink.' + id); if (l) return l; if (!db) return null;
  try { const a = await Promise.all((days[id]?.pg || []).map((_, i) => db.doc(`ink/${id}-${i}`).get())); return a.map(d => d.exists ? JSON.parse(d.data().w) : null); } catch { return null; }
}
function status() {
  const e = $('st'); if (!e) return;
  e.textContent = link === 'ok' && !Object.keys(dirty).length ? '記録は保存ずみ（ほかの端末からも見られます）' : link === 'wait' ? '記録を読みこんでいます…' : '記録は、この端末の中に保存しています';
}
(async () => {
  const timer = setTimeout(() => { if (link === 'wait') { link = 'off'; status(); } }, 10000);
  try { db = await window.claude?.use('db'); } catch {}
  if (!db) { clearTimeout(timer); link = 'off'; return status(); }
  db.collection('days').onSnapshot(snap => {
    const next = {};
    for (const d of snap.docs) { const v = d.data(); if (Array.isArray(v.pg)) next[d.id] = {at: +v.at, day: String(v.day || ''), pg: v.pg.map(g => ({p: g.p, r: +g.r || 0, m: g.m.map(x => [...x.a]), cw: g.cw.map(x => [...x.a])})), ...(Array.isArray(v.cn) ? {cn: [...v.cn]} : {})}; }
    if (snap.metadata.fromCache) for (const id in days) next[id] ??= days[id];
    for (const id in dirty) { if (dirty[id] === 'del') delete next[id]; else if (days[id]) next[id] = days[id]; }
    const same = JSON.stringify(next) === JSON.stringify(days); days = next; saveLocal();
    if (!snap.metadata.fromCache) { clearTimeout(timer); if (link !== 'ok') { link = 'ok'; sync(); } }
    if (!same && view === 'home') home(); else status();
  }, () => { clearTimeout(timer); link = 'err'; status(); });
  try { const c = await db.doc('cfg/main').get(); if (c.exists && !dirty.cfg) { cfg = fixCfg(plain(c.data())); ls.set('cfg', cfg); if (view === 'home') home(); } } catch {}
})();
addEventListener('online', sync);
document.addEventListener('visibilitychange', () => { if (!document.hidden && view === 'home') home(); });

// ---- 進み方 ----
const dayKey = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const list = () => Object.entries(days).sort((a, b) => a[1].at - b[1].at);
const counts = () => { const n = {}; for (const [, x] of list()) for (const g of x.pg) n[g.p] = (n[g.p] || 0) + 1; return n; };
const active = () => P.filter(p => !cfg.off.includes(p.u));
// いちばん回数の少ないページを、前から順に。新しく足した回は、くり返しより先に出る
const nextPages = (n = cfg.n) => { const c = counts(); return active().map((p, i) => [c[p.id] || 0, i, p.id]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, n).map(x => x[2]); };
const isNew = x => x.length === 3, boxesOf = s => s.map((t, i) => i).filter(i => isNew(s[i]));
const okAll = m => !!m && m.every(v => v === 1);
// 1日分のページをつなげて、ひと続きにする
const merge = ps => ({ks: ps.flatMap(p => pageOf[p].ks), s: ps.flatMap(p => pageOf[p].s), at: ps.map((p, n) => ps.slice(0, n).reduce((t, q) => t + pageOf[q].s.length, 0))});
// つなぎ言葉と例文は、1つ目は1枚目、2つ目は2枚目…から取り、周ごとに変える
const pickEx = ps => { const c = counts(); return Array.from({length: cfg.comp}, (_, n) => { const p = ps[n % ps.length], ex = pageOf[p].ex; return ex[((c[p] || 0) + Math.floor(n / ps.length) + n % ps.length) % ex.length]; }); };
const fresh = ps => { const g = merge(ps), ex = pickEx(ps); return {L: g.ks.map(k => ({t: Array.from({length: 5}, () => []), w: k.j.map(j => cellsOf(j).map(() => []))})), D: g.s.map(() => null), m: g.s.map(() => null), rn: g.s.map(() => 0), first: null, d1: null, round: 1, ex, C: ex.map(() => []), cw: ex.map(() => [])}; };
const newDay = ps => ({v: 2, full: 1, at: Date.now(), day: dayKey(), ph: 'learn', i: 0, ps, g: fresh(ps)});
// 前の版のとちゅうの分（1枚だけ・途中の字から）は、書いた字を残したまま、1日分に広げて1字目から出す
function draftOf() {
  const o = ls.get('draft'); if (!o) return null;
  if (o.full) return o.ps.every(p => pageOf[p]) ? o : null;
  const v1 = o.v !== 2, had = v1 ? (o.pg || []).slice(o.pi).map(g => g.p) : o.ps, gs = v1 ? (o.pg || []).slice(o.pi) : [o.g];
  if (!had.length || !had.every(p => pageOf[p])) return null;
  const ps = [...had, ...nextPages(99).filter(p => !had.includes(p))].slice(0, Math.max(had.length, cfg.n)), n = {...newDay(ps), at: o.at, day: o.day}, g = n.g;
  const put = (to, from) => from.forEach((x, i) => { if (x) to[i] = x; });
  put(g.L, gs.flatMap(x => x.L)); put(g.D, gs.flatMap(x => x.d1 || x.D)); put(g.m, gs.flatMap(x => x.first || x.m));
  if (!v1 && o.g.C.some(c => c.length)) { g.ex = o.g.ex; g.C = o.g.C; g.cw = o.g.cw; }
  ls.set('draft', n); return n;
}
// 熟語のマス：見本のある字は書くマス、ない字と送りがなは印刷
const cellsOf = j => j.flatMap(r => r.length === 2 ? [...r[0]].filter(c => S[c]) : []);
function start(e, pg = nextPages()) { if (!pg.length) return; ls.set('draft', newDay(pg)); go(); }
// 単元の最初から：とちゅうの分は消して、その単元の1枚目から始める。終わった日の記録は残る
const unitPages = u => P.filter(p => p.u === u).map(p => p.id);
function restart(u, dr) {
  const pg = unitPages(u).slice(0, cfg.n), run = () => start(null, pg);
  dr ? ask(`「${u}」の1枚目（${[...pg[0]].join('・')}）から始めます。いま、とちゅうの分に書いた字は消えます。`, '最初から始める', run) : run();
}
const nameOf = ps => ps.filter(p => pageOf[p]).map(p => [...p].join('・')).join('・');
// その日の分を最初から：同じ字を1字目からやり直す。終わった記録は残す
// 終わった日の分は、その日に最初にした字から1日分。4字ずつ記録された前の版の日も、8字にそろえる
const dayPages = day => { const ps = [...new Set(list().filter(([, x]) => x.day === day).flatMap(([, x]) => x.pg.map(g => g.p)))].filter(p => pageOf[p]); return [...ps, ...nextPages(99).filter(p => !ps.includes(p))].slice(0, cfg.n); };
function redoDay(ps) {
  const dr = draftOf(); ps = ps.filter(p => pageOf[p]);
  ask(`「${nameOf(ps)}」を、1字目からやり直します。` + (dr ? 'とちゅうの分に書いた字は消えます。' : '') + '終わった分の記録は残ります。', '最初から始める', () => start(null, ps));
}
// その日の記録を消す：終わった記録も、とちゅうの分も消して、始める前にもどす
const daySay = day => day === dayKey() ? '今日' : `${+day.slice(5, 7)}月${+day.slice(8)}日`;
function eraseDay(day) {
  const ids = Object.keys(days).filter(id => days[id].day === day), dr = draftOf(), mine = dr?.day === day;
  ask(`${daySay(day)}の記録を全部消します。点数、作った文${mine ? '、とちゅうまで書いた字' : ''}が消えて、元にはもどせません。同じ字が、また次の分として出ます。`, '消す', () => {
    if (mine) ls.del('draft');
    for (const id of ids) { delete days[id]; ls.del('ink.' + id); touch(id, true); }
    home();
  });
}

// ---- 部品 ----
const guide = (v, W = 109) => v.append(s('path', {class: 'guide', d: W > 109 ? `M0 54.5H${W}` : 'M54.5 0V109M0 54.5H109'}));
const parse = t => t.split(' ').map(p => p.split(',').map(Number));
function path(p) {
  if (p.length === 1) return `M${p[0]}l.1 .1`;
  let d = `M${p[0]}`;
  for (let i = 1; i < p.length - 1; i++) d += `Q${p[i]} ${(p[i][0] + p[i+1][0]) / 2},${(p[i][1] + p[i+1][1]) / 2}`;
  return d + `L${p.at(-1)}`;
}
function inkSvg(strokes, bad = [], W = 109) {
  const v = s('svg', {viewBox: `0 0 ${W} 109`, role: 'img', 'aria-label': '書いた字'}); guide(v, W);
  strokes.forEach((t, i) => v.append(s('path', {class: 'ink' + (bad.includes(i) ? ' bad' : ''), d: path(parse(t))}))); return v;
}
function modelSvg(c) {
  const v = s('svg', {viewBox: '0 0 109 109', role: 'img', 'aria-label': '見本 ' + c}); guide(v);
  S[c].forEach(d => v.append(s('path', {class: 'ink model', d}))); return v;
}
const probe = s('path', {}), cache = {};
const trace = ds => ds.map(d => { probe.setAttribute('d', d); const L = probe.getTotalLength();
    return Array.from({length: 16}, (_, i) => { const p = probe.getPointAtLength(L * i / 15); return [p.x, p.y]; }); });
const poly = c => cache[c] ??= trace(S[c]);
const same = n => ALL.filter(x => S[x].length === n).map(poly);
let allK = null; const everyK = () => allK ??= ALL.map(poly);
const seen1 = new Map(), check = (st, c) => { const k = c + st.join('|'); if (!seen1.has(k)) seen1.set(k, judgeKanji(st.map(parse), poly(c), same, everyK())); return seen1.get(k); };
const noteOf = r => ({ok: '見本に近い', blank: '書いていない', shape: r.bad?.length ? '赤い線のところをたしかめよう' : '形をたしかめよう'})[r.r];
// 筆順どおりに、1画ずつ書いて見せる。ならんだ字は同時に始め、画面に出ている間はくり返す
const running = new WeakMap(), rest1 = ms => new Promise(r => setTimeout(r, ms));
// seq：熟語用。1字目が終わってから2字目を始め、最後の字が終わったら1字目にもどる
const playWords = groups => groups.forEach(g => play(g, true));
async function play(svgs, seq) {
  const run = {}; svgs.forEach(v => running.set(v, run));
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const live = v => running.get(v) === run && v.isConnected, some = () => svgs.some(live);
  const one = async v => {
    const ps = [...v.querySelectorAll('.ink')];
    for (const p of ps) {
      if (!live(v)) return;
      const L = p.getTotalLength(); p.style.visibility = ''; p.style.strokeDasharray = L + ' ' + L;
      await p.animate([{strokeDashoffset: L}, {strokeDashoffset: 0}], {duration: 160 + L * 5}).finished.catch(() => {});
      if (!live(v)) return; // やり直しで始まった次の動きにまかせる
      p.style.strokeDasharray = ''; await rest1(90);
    }
  };
  while (some()) {
    const vs = svgs.filter(live); vs.forEach(v => v.querySelectorAll('.ink').forEach(p => { p.style.visibility = 'hidden'; }));
    if (seq) for (const v of vs) await one(v); else await Promise.all(vs.map(one));
    await rest1(1500);
  }
}
let anim = 0;
function ask(text, yes, fn) {
  dlg.replaceChildren(h('div', {className: 'stackv'}, h('p', {}, text), h('div', {className: 'row'},
    h('button', {id: 'yes', className: 'go', onclick: () => { dlg.close(); fn(); }}, yes), h('button', {id: 'no', onclick: () => dlg.close()}, 'やめる'))));
  dlg.showModal();
}
dlg.addEventListener('close', () => { if (!dlg.open) dlg.replaceChildren(); }); // 閉じたら動きも止める
dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
const when = t => new Date(t).toLocaleString('ja-JP', {month: 'numeric', day: 'numeric', weekday: 'short'});
const show = (name, ...k) => { view = name; app.style.height = name === 'work' ? '100%' : ''; app.replaceChildren(...k.flat()); scrollTo(0, 0); };
const furi = f => f.map(r => r.length > 1 ? h('ruby', {}, r[0], h('rt', {}, r[1])) : r[0]);
const word = f => f.map(r => r[0]).join('');
const legend = t => h('b', {className: 'lg'}, t);

let pen = false, penAt = 0, ro = null;
// 点を間引いて軽くする
function thin(p, e = .45) {
  if (p.length < 3) return p;
  const [a, b] = [p[0], p.at(-1)], L = Math.hypot(b[0]-a[0], b[1]-a[1]); let k = 0, m = 0;
  for (let i = 1; i < p.length - 1; i++) { const d = L ? Math.abs((b[0]-a[0])*(a[1]-p[i][1]) - (a[0]-p[i][0])*(b[1]-a[1])) / L : Math.hypot(p[i][0]-a[0], p[i][1]-a[1]); if (d > m) { m = d; k = i; } }
  return m > e ? [...thin(p.slice(0, k + 1), e).slice(0, -1), ...thin(p.slice(k), e)] : [a, b];
}
function pad(strokes, changed, opt = {}, W = 109, H = 109) {
  const {small, tiny, model, lines} = opt;
  const v = s('svg', {viewBox: `0 0 ${W} ${H}`, class: 'pad' + (W > 109 ? ' lane' : ''), role: 'img', 'aria-label': lines ? '文を書く欄' : '漢字を書くマス'});
  const redraw = () => { v.replaceChildren(); if (lines) for (let y = H / lines; y < H - 1; y += H / lines) v.append(s('path', {class: 'rule', d: `M0 ${y}H${W}`})); else guide(v, W); if (model) S[model].forEach(d => v.append(s('path', {class: 'ink ghost', d}))); strokes.forEach(t => v.append(s('path', {class: 'ink', d: path(parse(t))}))); };
  redraw();
  let cur = null, raf = 0;
  const pt = (e, r) => [Math.max(0, Math.min(W, (e.clientX - r.left) / r.width * W)), Math.max(0, Math.min(H, (e.clientY - r.top) / r.height * H))].map(x => Math.round(x * 10) / 10);
  // 書いた線は1本も捨てない：前の線の終わりが届かないうちに次の線が始まったら、前の線をそこで確定する
  const commit = c => { strokes.push(thin(c.p).map(p => p.join()).join(' ')); redraw(); changed(); };
  const far = c => Math.max(...c.p.map(q => Math.hypot(q[0] - c.p[0][0], q[1] - c.p[0][1])));
  v.down = e => {
    if (e.button > 0) return;
    if (e.pointerType === 'pen') { pen = true; penAt = Date.now(); }
    else if (e.pointerType === 'touch' && pen) return; // ペンを使っているときの手のひら
    if (cur) { const c = cur; if (c.type === 'touch' && (e.pointerType === 'pen' || far(c) < 3)) { cur = null; redraw(); } else if (e.pointerType === 'touch' && Date.now() - c.at < 400) return; else { cur = null; commit(c); } }
    e.preventDefault(); try { v.setPointerCapture(e.pointerId); } catch {}
    const r = v.getBoundingClientRect(); cur = {id: e.pointerId, type: e.pointerType, r, at: Date.now(), p: [pt(e, r)], el: s('path', {class: 'ink'})};
    cur.el.setAttribute('d', path(cur.p)); v.append(cur.el);
  };
  v.addEventListener('pointerdown', v.down);
  v.addEventListener('pointermove', e => {
    if (!cur || e.pointerId !== cur.id) return; if (e.pointerType === 'pen') penAt = Date.now();
    const evs = e.getCoalescedEvents?.() || [];
    for (const x of evs.length ? evs : [e]) { const q = pt(x, cur.r), l = cur.p.at(-1); if (Math.hypot(q[0]-l[0], q[1]-l[1]) > .4) cur.p.push(q); } cur.at = Date.now();
    const c = cur; raf ||= requestAnimationFrame(() => { raf = 0; c.el.setAttribute('d', path(c.p)); });
  });
  const end = e => {
    if (!cur || e.pointerId !== cur.id) return; const c = cur; cur = null; if (e.pointerType === 'pen') penAt = Date.now();
    if (e.type === 'pointerup') { const q = pt(e, c.r), l = c.p.at(-1); if (Math.hypot(q[0]-l[0], q[1]-l[1]) > .4) c.p.push(q); }
    else if (c.type === 'touch' && far(c) < 3) return redraw();
    commit(c);
  };
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) v.addEventListener(t, end);
  for (const t of ['touchstart', 'touchmove', 'touchend']) v.addEventListener(t, e => e.preventDefault(), {passive: false});
  const btn = (label, fn) => { const b = h('button', {onclick: e => { if (palm(e)) return; fn(); redraw(); changed(); }}, label); if (label === '↶') b.ariaLabel = '1画もどす'; return b; };
  return h('div', {className: 'box'}, h('div', {className: 'row'}, btn(tiny ? '↶' : small ? 'もどす' : lines ? '1本もどす' : '1画もどす', () => strokes.pop()), btn(small || tiny ? '消す' : '全部消す', () => strokes.length = 0)), v);
}
// ペンで書いている間に手のひらがボタンにふれても反応させない
const palm = e => e.pointerType === 'touch' && Date.now() - penAt < 600;
let shownAt = 0;
const tap = fn => e => { if (palm(e) || Date.now() - shownAt < 400) return; anim++; fn(e); };
// 枠の少し外から書き始めた線も、いちばん近いマスで受けとる
function catchNear(el) {
  const inBtn = e => e.target.closest?.('button, svg.pad');
  el.addEventListener('pointerdown', e => { if (inBtn(e) || e.pointerType !== 'pen') return;
    const a = [...el.querySelectorAll('svg.pad')].map(v => { const r = v.getBoundingClientRect(); return [v, Math.hypot(Math.max(r.left - e.clientX, 0, e.clientX - r.right), Math.max(r.top - e.clientY, 0, e.clientY - r.bottom))]; }).sort((a, b) => a[1] - b[1])[0];
    if (a && a[1] < 26) a[0].down(e); });
  return el;
}
// 入るいちばん大きいマスにする
function fit(el, max, min = 84) {
  ro?.disconnect(); ro = new ResizeObserver(() => { let z = max; for (; z > min; z -= 8) { el.style.setProperty('--s', z + 'px'); if (el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1) break; } el.style.setProperty('--s', z + 'px'); }); ro.observe(el);
}

// ---- おぼえ帳の1字分（表のページ） ----
function info(k, full) {
  const words = t => k.w.filter(w => w[0] === t).map(w => h('span', {className: 'wd'}, h('b', {className: 'k'}, furi(w[1])), h('span', {className: 'mean'}, w[2]), w[3].map(e => h('span', {className: 'mean'}, h('i', {className: 'rel ' + (e[0] === '反' ? 'han' : '')}, e[0]), e[1]))));
  const eq = k.eq.slice(0, -1).flatMap((p, i) => [i ? '＋' : null, h('b', {className: 'k part'}, p)]);
  const row = (n, cls, yomi, t) => { const w = words(t); return yomi || w.length ? h('div', {className: 'yr'}, h('i', {className: 'yl ' + cls}, n), yomi ? h('b', {className: 'yy'}, yomi) : null, w) : null; };
  return h('div', {className: 'info'}, h('div', {className: 'eq'}, legend('覚え方'), eq, '＝', h('b', {className: 'k part me'}, k.c), h('p', {className: 'memo'}, k.memo)),
    row('音', '', k.on, '音'), row('訓', 'kun', k.kun, '訓'),
    h('p', {className: 'at'}, h('b', {}, '注意　'), k.at), k.ju ? h('p', {className: 'sub'}, '中学で習う読み：' + k.ju) : null,
    h('p', {}, legend('部首'), h('b', {className: 'k'}, k.rad), '　' + k.radm));
}
function steps(c) { return h('div', {className: 'steps'}, S[c].map((_, n) => { const v = s('svg', {viewBox: '0 0 109 109', 'aria-hidden': 'true'}); S[c].slice(0, n + 1).forEach((d, i) => v.append(s('path', {class: 'ink' + (i === n ? ' bad' : ''), d}))); return h('span', {}, v, h('small', {}, n + 1)); })); }
function showChar(c) {
  const v = modelSvg(c), k = KJ[c];
  dlg.className = 'wide'; dlg.replaceChildren(h('div', {className: 'stackv'}, h('div', {className: 'dtop'}, v, h('div', {className: 'stackv'}, h('b', {}, `${c}　${S[c].length}画`), h('button', {id: 'replay', onclick: () => play([v])}, '書き順をもう一度見る'), h('button', {id: 'dclose', className: 'go', onclick: () => dlg.close()}, 'とじる'))), k ? info(k) : null));
  dlg.showModal(); play([v]);
}

// ---- 1日の流れ ----
let d = null, pg0 = null; // pg0：今日の分をつなげたもの
const save = () => ls.set('draft', d);
const PH = [['learn', 'おぼえる'], ['dict', '書き取り'], ['comp', '文を作る']];
function frame(main, foot, frac) {
  const cur = d.ph === 'rev' ? 'dict' : d.ph === 'word' ? 'learn' : d.ph, at = PH.findIndex(x => x[0] === cur);
  const tabs = h('div', {className: 'ph'}, PH.filter(x => x[0] !== 'comp' || d.g.C.length).map(([k, n], i) => h('span', {className: i === at ? 'now' : i < at ? 'past' : ''}, n)));
  show('work', h('div', {className: 'work'}, h('div', {className: 'bar'}, h('button', {id: 'quit', onclick: e => { if (!palm(e)) { anim++; home(); } }}, '中断'), h('b', {className: 'pn'}, h('span', {className: 'k'}, d.ps.join(''))), tabs, h('b', {className: 'num'}, frac)), main, h('div', {className: 'foot'}, foot)));
  shownAt = Date.now();
}
const btn = (id, t, fn, cls = '') => h('button', {id, className: cls, onclick: tap(fn)}, t);
function go() {
  d = draftOf(); if (!d) { ls.del('draft'); return home(); } pg0 = merge(d.ps);
  dlg.className = '';
  ({learn, word: words, dict, rev, comp})[d.ph]();
}
const step = (ph, i) => { d.ph = ph; d.i = i; save(); go(); };
const back = () => { const {ph, i} = d; if (ph === 'word') return step('learn', i); if (ph === 'learn' && i) return step('word', i - 2); };

// 表のページは2字ずつならべる。3字のページの最後は1字だけ
const pair = ks => [d.i, d.i + 1].filter(n => n < ks.length);
const pairNo = ks => { const p = pair(ks); return `${p.map(n => n + 1).join('・')}字目／${ks.length}字`; };
function learn() {
  d.i -= d.i % 2;
  const g = d.g, ks = pg0.ks, at = pair(ks), all = at.flatMap(n => g.L[n].t), ms = at.map(n => modelSvg(ks[n].c));
  const next = btn('next', '次へ', () => step('word', d.i), 'go');
  const upd = () => { const n = all.filter(x => !x.length).length; next.disabled = !!n; next.textContent = n ? `あと${n}マス` : '次へ'; save(); };
  const one = (n, m) => { const k = ks[n]; return h('section', {className: 'one'}, h('div', {className: 'top'}, h('div', {className: 'mod'}, m, h('b', {}, `${k.n}画`), h('button', {ariaLabel: k.c + 'の書き順をもう一度見る', onclick: () => play([m])}, '書き順')), info(k)), steps(k.c),
    catchNear(h('div', {className: 'five'}, g.L[n].t.map((st, j) => h('div', {}, h('small', {className: 'sub'}, j < 2 ? 'なぞる' : '自分で'), pad(st, upd, {tiny: true, model: j < 2 ? k.c : null})))))); };
  frame(h('div', {className: 'learn' + (at.length > 1 ? ' two' : '')}, at.map((n, x) => one(n, ms[x]))), [btn('prev', '前へ', back), next], pairNo(ks));
  $('prev').disabled = !d.i; upd(); play(ms);
  // 説明の長い字でも、マスまで1画面に入るように説明だけ少し縮める
  const box = app.querySelector('.learn'); ro?.disconnect(); if (at.length > 1 && innerWidth >= 700) { ro = new ResizeObserver(() => { for (let z = 100; z >= 78; z -= 3) { box.style.setProperty('--z', z / 100); if (box.scrollHeight <= box.clientHeight + 1) break; } }); ro.observe(box); }
}
// 熟語を書こう
function words() {
  d.i -= d.i % 2;
  const g = d.g, ks = pg0.ks, at = pair(ks), done = at.every(n => g.L[n].ok), inks = at.flatMap(n => g.L[n].w.flat());
  const next = btn('next', '答え合わせ', () => { if (!done) { at.forEach(n => { g.L[n].ok = true; }); save(); return go(); } if (d.i + 2 < ks.length) step('learn', d.i + 2); else step('dict', 0); }, 'go');
  const upd = () => { if (!done) next.disabled = inks.some(x => !x.length); save(); };
  const shown = at.flatMap(n => ks[n].j.map(() => []));
  const body = catchNear(h('div', {className: 'groups'}, at.map((n0, x) => { const k = ks[n0], W = g.L[n0].w; return h('section', {className: 'kw'}, h('h3', {}, `「${k.c}」の熟語`), h('div', {className: 'kws'}, k.j.map((j, n) => { let q = 0;
    const mean = k.w.find(w => word(w[1]) === word(j)) || k.w.find(w => word(w[1]).startsWith(word(j)));
    return h('div', {className: 'grp'}, h('b', {className: 'rd'}, j.map(r => r[1] || r[0]).join('')), h('div', {className: 'cells'}, j.map(r => r.length < 2 ? h('b', {className: 'k giv'}, r[0]) : [...r[0]].map(c => { if (!S[c]) return h('b', {className: 'k giv'}, c); const st = W[n][q++];
      if (!done) return pad(st, upd, {tiny: true}); const v = modelSvg(c); shown[x * 2 + n].push(v); const r2 = check(st, c); return h('div', {className: 'ch2'}, h('div', {className: 'pair'}, inkSvg(st, r2.bad), h('button', {ariaLabel: c + 'の書き順を見る', onclick: () => showChar(c)}, v)), h('span', {className: 'note' + (r2.r === 'ok' ? '' : ' w')}, noteOf(r2))); }))), mean ? h('span', {className: 'mean'}, mean[2]) : null); }))); })));
  frame([h('div', {className: 'qh'}, h('h2', {}, '熟語を書こう'), h('p', {className: 'sub'}, done ? '左が書いた字、右が見本です。ちがっていたら「書き直す」で、もう一度書けます。' : '上の読みを見て、漢字で書きましょう。')), body],
    [btn('prev', '前へ', back), done ? btn('redo', '書き直す', () => { at.forEach(n => { g.L[n].ok = false; }); inks.forEach(x => x.length = 0); save(); go(); }) : null, next], pairNo(ks));
  if (done) { next.textContent = '次へ'; playWords(shown); } else upd();
  fit(body, done ? 170 : 260, done ? 56 : 84);
}

// 書き取り（裏のページ）。1文ずつ書いて、すぐ○×。まちがえた文は全部正解するまでくり返す
const sent = (s, st) => s.map(t => isNew(t) ? (st === 'ans' ? h('b', {className: 'bx' + (t[2] ? ' new' : '')}, h('ruby', {}, t[0], h('rt', {}, t[1]))) : h('b', {className: 'bx' + (t[2] ? ' new' : '')}, h('ruby', {}, [...t[0]].map(() => '□').join(''), h('rt', {}, t[1])))) : t.length === 2 ? h('ruby', {}, t[0], h('rt', {}, t[1])) : t[0]);
const queue = g => g.q || (g.q = pg0.s.map((_, i) => i));
function dict() {
  const g = d.g, pg = pg0, q = queue(g), i = q[d.i], [s1, tag, mean] = pg.s[i], bx = boxesOf(s1), chars = bx.flatMap(b => [...s1[b][0]]);
  g.D[i] ??= chars.map(() => []); const ink = g.D[i], marks = g.m[i], done = !!marks;
  const head = mk => h('div', {className: 'ansq'}, mk, h('div', {}, g.round > 1 ? h('b', {className: 'tag s1'}, `まちがい直し ${g.round - 1}回目`) : null, h('p', {className: 'q k'}, sent(s1, done ? 'ans' : '')), h('p', {className: 'mean2'}, h('i', {className: 'src'}, tag), mean)));
  const prev = btn('prev', '前へ', () => step('dict', d.i - 1)), frac = `${d.i + 1}/${q.length}文`;
  if (!done) {
    let n = 0; const next = btn('check', '答え合わせ', () => { g.m[i] = chars.map((c, j) => check(ink[j], c).r === 'ok' ? 1 : 0); save(); go(); }, 'go');
    const body = catchNear(h('div', {className: 'groups'}, bx.map(b => h('div', {className: 'grp' + (s1[b][2] ? ' new' : '')}, h('b', {className: 'rd'}, s1[b][1]), h('div', {className: 'cells'}, [...s1[b][0]].map(() => pad(ink[n++], save, {small: true})))))));
    frame([head(null), body], [prev, next], frac); prev.disabled = !d.i; return fit(body, 340);
  }
  const mk = h('div', {className: 'mark'}), upd = () => { const ok = okAll(marks); mk.className = 'mark ' + (ok ? 'ok' : 'ng'); mk.replaceChildren(h('b', {}, ok ? '○' : '×'), h('span', {}, ok ? '正解' : 'ざんねん')); save(); }; upd();
  const v = bx.map(() => []), of = bx.flatMap((b, x) => [...s1[b][0]].map(() => x)); const cards = chars.map((c, j) => { const r = check(ink[j], c), m = modelSvg(c), k = KJ[c]; v[of[j]].push(m);
    return h('div', {className: 'ch2'}, h('div', {className: 'pair'}, inkSvg(ink[j], r.bad), h('button', {ariaLabel: c + 'のくわしい説明', onclick: () => { anim++; showChar(c); }}, m)), h('span', {className: 'note' + (r.r === 'ok' ? '' : ' w')}, noteOf(r)), ox(marks, j, c, upd), k ? h('p', {className: 'mm'}, h('b', {}, '覚え方　'), k.memo) : null); });
  frame([head(mk), h('div', {className: 'ansb'}, h('div', {className: 'answ'}, cards), h('p', {className: 'sub', style: 'text-align:center'}, '左が書いた字、右が正解。判定がちがうときは、○×を直せます。'))],
    [prev, btn('again1', '書き順をもう一度', () => playWords(v)), btn('next', '次へ', () => d.i < q.length - 1 ? step('dict', d.i + 1) : step('rev', 0), 'go')], frac);
  prev.disabled = !d.i; playWords(v);
}
function ox(m, j, c, on) {
  const o = h('button', {className: 'o', ariaLabel: c + ' 正解にする', onclick: () => { m[j] = 1; mark(); on(); }}, '○'), b = h('button', {className: 'x', ariaLabel: c + ' まちがいにする', onclick: () => { m[j] = 0; mark(); on(); }}, '×');
  const mark = () => { o.classList.toggle('on', m[j] === 1); b.classList.toggle('on', m[j] === 0); o.ariaPressed = String(m[j] === 1); b.ariaPressed = String(m[j] === 0); }; mark();
  return h('div', {className: 'ox'}, o, b);
}
function item(pg, i, ink, m, on) {
  const [s1, tag, mean] = pg.s[i], chars = boxesOf(s1).flatMap(b => [...s1[b][0]]);
  return h('article', {className: 'item'}, h('p', {className: 'a k'}, `${i + 1}　`, sent(s1, 'ans')), h('p', {className: 'sub'}, h('i', {className: 'src'}, tag), mean),
    h('div', {className: 'chars'}, chars.map((c, j) => { const st = ink?.[j] || [], r = st.length ? check(st, c) : {bad: []}; return h('div', {className: 'ch'}, h('div', {className: 'pair'}, inkSvg(st, r.bad), h('button', {ariaLabel: c + 'の書き順を見る', onclick: () => showChar(c)}, modelSvg(c))), on ? ox(m, j, c, on) : h('b', {className: m[j] ? 'okc' : 'ngc'}, m[j] ? '○' : '×')); })));
}
// できた数は、紙と同じく□の数で数える
const score = (pg, m) => { let ok = 0, all = 0; pg.s.forEach(([s1], i) => { let n = 0; for (const b of boxesOf(s1)) { const len = [...s1[b][0]].length; all++; if (m[i] && m[i].slice(n, n + len).every(v => v === 1)) ok++; n += len; } }); return [ok, all]; };
function rev() {
  const g = d.g, pg = pg0, q = queue(g), bad = q.filter(i => !okAll(g.m[i])), ok = q.filter(i => okAll(g.m[i]));
  const n = () => q.filter(i => !okAll(g.m[i])).length, msg = h('b'), big = h('span', {className: 'big'}), next = btn('next', '', () => {
    if (!g.first) { g.first = plain(g.m); g.d1 = plain(g.D); }
    const left = q.filter(i => !okAll(g.m[i])); if (left.length) { left.forEach(i => { g.m[i] = null; g.D[i] = null; g.rn[i]++; }); g.q = left; g.round++; return step('dict', 0); }
    if (g.C.length) return step('comp', 0); dayDone(); }, 'go');
  const upd = () => { const k = n(); big.textContent = q.length - k; msg.textContent = k ? `×の${k}文を、もう一度書きます。` : '全部できました。'; next.textContent = k ? `×の${k}文をもう一度` : '次へ'; save(); };
  const sec = (t, a) => a.length ? [h('h2', {style: 'padding-top:20px'}, `${t} ${a.length}文`), h('div', {className: 'items'}, a.map(i => item(pg, i, g.D[i], g.m[i], upd)))] : null;
  frame(h('div', {className: 'scroll wrap'}, h('h2', {}, g.round > 1 ? `まちがい直し ${g.round - 1}回目の○×` : '○×の一覧'), h('p', {}, big, ` / ${q.length}文 正解`), h('p', {className: 'sub'}, '判定がちがうときは、ここで○×を直せます。'), sec('まちがえた文', bad), sec('正解した文', ok)), [msg, next], '');
  upd();
}
// 熟語2つ＋つなぎ言葉で文を作る。丸つけはせず、書いたものを残す
function comp() {
  const g = d.g, pg = pg0, [cn, ex] = g.ex[d.i], st = g.C[d.i], cw = g.cw[d.i], last = d.i === g.C.length - 1;
  const next = btn('next', last ? '今日の分を終わる' : '次へ', () => last ? dayDone() : step('comp', d.i + 1), 'go');
  const upd = () => { next.disabled = !st.length; save(); }, all = [...new Map(pg.ks.flatMap(k => k.w.map(w => [word(w[1]), w]))).entries()];
  const chips = h('div', {className: 'chips'}, all.map(([t, w]) => { const b = h('button', {className: 'chip k', ariaPressed: String(cw.includes(t)), title: w[2], onclick: e => { if (palm(e)) return; const at = cw.indexOf(t); if (at >= 0) cw.splice(at, 1); else { if (cw.length > 1) cw.shift(); cw.push(t); } [...chips.children].forEach((x, n) => x.ariaPressed = String(cw.includes(all[n][0]))); upd(); }}, furi(w[1])); return b; }));
  frame(h('div', {className: 'comp'}, h('div', {className: 'qh'}, h('h2', {}, '熟語2つと「', h('span', {className: 'pk'}, cn), '」を使って、文を作ろう'), h('p', {className: 'exs'}, h('i', {className: 'src'}, '例'), h('span', {className: 'k'}, ex))), chips, pad(st, upd, {lines: 3}, 900, 330)), [btn('prev', '前へ', () => d.i ? step('comp', d.i - 1) : step('rev', 0)), next], `${d.i + 1}/${g.C.length}`);
  upd();
  // 熟語が8字分ならぶので、書く欄は残りの高さに合わせる
  const el = app.querySelector('.comp'); ro?.disconnect(); ro = new ResizeObserver(() => { for (let w = 1120; w >= 520; w -= 20) { el.style.setProperty('--w', w + 'px'); if (el.scrollHeight <= el.clientHeight + 1) break; } }); ro.observe(el);
}
// 記録はページごとに分けて残す（何周したか、できた数を紙と同じ単位で数えるため）
function dayDone() {
  const id = 'd' + d.at.toString(36) + Math.random().toString(36).slice(2, 5), g = d.g, cut = (a, n) => a.slice(pg0.at[n], pg0.at[n] + pageOf[d.ps[n]].s.length);
  ls.set('ink.' + id, d.ps.map((_, n) => ({d: cut(g.d1 || g.D, n), c: n ? [] : g.C})));
  days[id] = {at: Date.now(), day: d.day, cn: g.ex.map(e => e[0]), pg: d.ps.map((p, n) => ({p, m: cut(g.first || g.m, n), r: Math.max(...cut(g.rn, n)), cw: n ? [] : g.cw}))};
  touch(id); ls.del('draft'); result(id, true);
}

// ---- 結果と記録 ----
const made = (C, cw, cn) => [h('h3', {}, '作った文'), C.map((c, i) => c.length ? h('figure', {}, h('figcaption', {}, h('b', {className: 'pk'}, `「${cn[i]}」`), cw[i]?.length ? '　使った熟語：' + cw[i].join('、') : ''), (() => { const v = s('svg', {viewBox: '0 0 900 330', class: 'paper', role: 'img', 'aria-label': '作った文'}); [110, 220].forEach(y => v.append(s('path', {class: 'rule', d: `M0 ${y}H900`}))); c.forEach(t => v.append(s('path', {class: 'ink', d: path(parse(t))}))); return v; })()) : null)];
async function result(id, fin) {
  const x = days[id]; if (!x) return home(); const box = h('div', {}, h('p', {className: 'sub'}, '書いた字を読みこんでいます…'));
  show('result', h('header', {className: 'band'}, h('div', {className: 'wrap'}, h('h1', {}, when(x.at) + 'の記録'), h('button', {id: 'rhome', style: 'color:var(--ink)', onclick: home}, 'ホームへ'))),
    h('div', {className: 'wrap res'}, fin ? h('div', {className: 'today', id: 'fin'}, h('h2', {}, '今日の分は終わりです'), h('p', {}, 'おうちの人に、作った文を見せましょう。')) : null, box));
  const tools = () => h('div', {className: 'row'}, h('button', {id: 'rredo', onclick: () => redoDay(dayPages(x.day))}, `${daySay(x.day)}の分をもう一度、最初から`), h('button', {id: 'rerase', onclick: () => eraseDay(x.day)}, `${daySay(x.day)}の記録を消す`));
  const ink = await getInk(id) || [];
  box.replaceChildren(...(x.cn && ink[0]?.c?.some(c => c.length) ? [h('section', {className: 'rp'}, made(ink[0].c, x.pg[0].cw, x.cn))] : []), ...x.pg.filter(g => pageOf[g.p]).map((g, n) => { const pg = pageOf[g.p], [a, b] = score(pg, g.m), bad = pg.s.map((_, i) => i).filter(i => !okAll(g.m[i]));
    return h('section', {className: 'rp'}, h('h2', {}, `${pg.u}　`, h('span', {className: 'k'}, [...g.p].join('・'))), h('p', {}, '1回目にできた数　', h('span', {className: 'big'}, a), ` / ${b}`, h('span', {className: 'tag', style: 'margin-left:14px'}, `まちがい直し ${g.r}回`)),
      !x.cn && ink[n]?.c?.some(c => c.length) ? made(ink[n].c, g.cw, pg.ex.map(e => e[0])) : null,
      bad.length ? [h('h3', {}, '1回目にまちがえた文'), h('div', {className: 'items'}, bad.map(i => item(pg, i, ink[n]?.d?.[i], g.m[i])))] : h('p', {}, '書き取りは、1回目で全部できました。')); }), tools());
}

// ---- ホーム ----
function home() {
  d = null; ro?.disconnect(); dlg.className = '';
  const dr = draftOf(), L = list(), today = dayKey(), did = L.find(([, x]) => x.day === today), nx = nextPages(), c = counts(), act = active(), min = act.length ? Math.min(...act.map(p => c[p.id] || 0)) : 0, lapDone = act.filter(p => (c[p.id] || 0) > min).length;
  const names = a => h('span', {className: 'k ks'}, a.map(p => h('span', {}, [...p].join('・'))));
  const n = nx.reduce((t, p) => t + pageOf[p].ks.length, 0), remain = Math.ceil((act.length - lapDone) / cfg.n);
  const PN = {learn: 'おぼえる', word: 'おぼえる', dict: '書き取り', rev: '書き取り', comp: '文を作る'};
  const firsts = (ps, dr) => [...new Set(ps.map(p => pageOf[p]?.u).filter(Boolean))].map((u, n) => h('button', {id: 'first' + (n || ''), onclick: () => restart(u, dr)}, `「${u}」の最初から`));
  const box = !act.length ? h('div', {className: 'today'}, h('p', {}, '使う回を、下の「回をえらぶ」で1つ以上えらんでください。'))
    : dr ? h('div', {className: 'today'}, h('h2', {}, 'とちゅうのおぼえ帳'), names(dr.ps), h('p', {}, `「${PN[dr.ph]}」のとちゅうからです。`), h('div', {className: 'row'}, h('button', {id: 'resume', className: 'go', onclick: go}, 'つづきから'), h('button', {id: 'redoday', onclick: () => redoDay(dr.ps)}, `${daySay(dr.day)}の分を最初から`), firsts(dr.ps, dr)), h('div', {className: 'row'}, h('button', {id: 'erase', onclick: () => eraseDay(dr.day)}, `${daySay(dr.day)}の記録を消す`)))
    : did ? h('div', {className: 'today'}, h('h2', {}, '今日の分は終わりました'), h('div', {className: 'row'}, h('button', {className: 'go', onclick: () => result(did[0])}, '今日の記録を見る'), h('button', {id: 'more', onclick: start}, '次の分もする'), h('button', {id: 'redoday', onclick: () => redoDay(dayPages(today))}, '今日の分を最初から'), firsts(did[1].pg.map(g => g.p))), h('button', {id: 'erase', onclick: () => eraseDay(today)}, '今日の記録を消す'))
    : h('div', {className: 'today'}, h('h2', {}, `今日の${n}字`), names(nx), h('p', {}, `おぼえる${n}字　→　書き取り${merge(nx).s.length}文` + (cfg.comp ? `　→　文を作る${cfg.comp}つ` : '')), h('div', {className: 'row'}, h('button', {id: 'start', className: 'go', onclick: start}, '始める'), unitPages(pageOf[nx[0]].u)[0] !== nx[0] ? firsts(nx.slice(0, 1)) : null));
  const miss = {}; for (const [, x] of L) for (const g of x.pg) { const pg = pageOf[g.p]; pg?.s.forEach(([s1], i) => boxesOf(s1).flatMap(b => [...s1[b][0]]).forEach((ch, j) => { if (g.m[i] && KJ[ch]) miss[ch] = g.m[i][j] === 1 ? 2 : 1; })); }
  const setCfg = o => { cfg = {...cfg, ...o}; ls.set('cfg', cfg); dirty.cfg = Date.now(); saveLocal(); sync(); home(); };
  const pick = (id, label, opts, key) => h('div', {className: 'setrow'}, h('span', {}, label), h('div', {className: 'row'}, opts.map(([v, t]) => h('button', {id: id + v, ariaPressed: String(cfg[key] === v), className: cfg[key] === v ? 'on' : '', onclick: () => setCfg({[key]: v})}, t))));
  const open = home.open;
  const set = h('details', {id: 'set', open: !!open, ontoggle: e => { home.open = e.target.open; }}, h('summary', {}, '回をえらぶ・設定'), h('div', {className: 'stackv'}, h('div', {className: 'setrow'}, h('span', {}, 'まとめてえらぶ'), h('div', {className: 'row'}, [['', '全部'], ...[...new Set(units.map(u => u.split(' ')[0]))].map(g => [g, g[0] + '年' + g[1] + 'だけ'])].map(([g, t], n) => { const off = units.filter(u => !u.startsWith(g)), on = units.every(u => off.includes(u) === cfg.off.includes(u)); return h('button', {id: 'g' + n, className: on ? 'on' : '', ariaPressed: String(on), onclick: () => setCfg({off})}, t); }))), units.map((u, n) => { const cs = P.filter(p => p.u === u).flatMap(p => p.ks.map(k => k.c)); return h('label', {className: 'unit'}, h('input', {type: 'checkbox', id: 'u' + n, checked: !cfg.off.includes(u), onchange: e => setCfg({off: e.target.checked ? cfg.off.filter(x => x !== u) : [...cfg.off, u]})}), h('b', {}, u), h('span', {className: 'sub'}, `${cs.length}字`), h('span', {className: 'k'}, cs.join(''))); }),
    pick('n', '1日の量', [[1, '4字（1枚）'], [2, '8字（2枚）'], [3, '12字（3枚）']], 'n'), pick('c', '文を作る数（1日）', [[0, 'なし'], [1, '1つ'], [2, '2つ'], [3, '3つ']], 'comp'), h('p', {className: 'sub'}, '変えた設定は、次に始めるおぼえ帳から使います。')));
  show('home', h('header', {className: 'band'}, h('div', {className: 'wrap'}, h('h1', {}, '漢字おぼえ帳'), h('span', {id: 'st', style: 'font-size:14px'}))),
    h('div', {className: 'wrap home'}, h('section', {className: 'stackv'}, box,
        act.length ? h('div', {className: 'stackv'}, h('h2', {}, `${min + 1}周目`), h('div', {className: 'prog'}, h('i', {style: `width:${lapDone / act.length * 100}%`})), h('p', {className: 'sub'}, `${lapDone}/${act.length}枚。1日${cfg.n}枚で、あと${remain}日で1周します。`)) : null, set,
        L.length ? h('div', {}, h('h2', {}, '記録'), L.slice().reverse().slice(0, 30).map(([id, x]) => { const t = x.pg.filter(g => pageOf[g.p]).map(g => score(pageOf[g.p], g.m)); return h('button', {className: 'hist', onclick: () => result(id)}, h('span', {}, when(x.at)), h('span', {className: 'k'}, x.pg.map(g => g.p).join(' ')), h('b', {}, `${t.reduce((a, b) => a + b[0], 0)}/${t.reduce((a, b) => a + b[1], 0)}`)); }), h('details', {}, h('summary', {}, '記録を消す'), L.slice().reverse().slice(0, 30).map(([id, x]) => h('div', {className: 'setrow'}, h('span', {}, `${when(x.at)}　${x.pg.map(g => g.p).join(' ')}`), h('button', {onclick: () => ask('この日の記録を消しますか。作った文も消えます。', '消す', () => { delete days[id]; ls.del('ink.' + id); touch(id, true); home(); })}, '消す'))))) : null),
      h('section', {className: 'stackv'}, h('h2', {}, 'おぼえ帳の漢字'), h('div', {className: 'row'}, h('span', {className: 'tag s1'}, 'まちがえた'), h('span', {className: 'tag s3'}, '書けた'), h('span', {className: 'tag'}, 'まだ')), units.map(u => h('div', {}, h('p', {className: 'sub'}, u), h('div', {className: 'grid'}, P.filter(p => p.u === u).flatMap(p => p.ks.map(k => h('button', {className: miss[k.c] === 1 ? 's1' : miss[k.c] ? 's3' : '', ariaLabel: k.c, onclick: () => showChar(k.c)}, k.c)))))), h('p', {className: 'sub'}, '字をさわると、覚え方と書き順が見られます。色は、書き取りの1回目の結果です。'))),
    h('footer', {className: 'wrap sub', style: 'padding-bottom:30px'}, '見本の字形と書き順：', h('a', {href: 'https://kanjivg.tagaini.net/', style: 'color:inherit'}, 'KanjiVG'), '（© Ulrich Apel、', h('a', {href: 'https://creativecommons.org/licenses/by-sa/3.0/', style: 'color:inherit'}, 'CC BY-SA 3.0'), '）'));
  status();
}
home();
// 判定に使う形を、手があいている間に少しずつ用意しておく（最初の答え合わせを待たせない）
{ let i = 0; const warm = () => { for (const t = performance.now(); i < ALL.length && performance.now() - t < 6;) poly(ALL[i++]); if (i < ALL.length) setTimeout(warm, 12); }; setTimeout(warm, 400); }
})();
