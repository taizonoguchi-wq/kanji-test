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
  get(k) { try { const v = localStorage.getItem('dk.' + k); return v == null ? mem[k] ?? null : JSON.parse(v); } catch { return mem[k] ?? null; } },
  set(k, v) { mem[k] = v; try { localStorage.setItem('dk.' + k, JSON.stringify(v)); } catch {} },
  del(k) { delete mem[k]; try { localStorage.removeItem('dk.' + k); } catch {} }
};

let Q, S = {}, G = {}, KANA = {}, INFO = {};
try {
  const j = f => fetch(f).then(r => { if (!r.ok) throw 0; return r.json(); });
  let st; let kn; [Q, st, kn] = await Promise.all([j('questions.json'), j('strokes.json'), j('kana.json')]);
  for (const x of st) { S[x.c] = x.s; G[x.c] = x.g; }
  for (const x of kn) KANA[x.c] = x.s;
  // 読み・部首・覚え方。読めなくてもテストはできる
  try { for (const [c, ...x] of await j('info.json')) INFO[c] = x; } catch {}
} catch { $('load').textContent = '問題を読みこめませんでした。電波をたしかめて、ページを開き直してください。'; return; }
const byId = Object.fromEntries(Q.map(q => [q.id, q])), ALL = Object.keys(G);
// 出題は 'r:問題id'（読み）か 'w:問題id'（書き）
const kind = k => k[0], qOf = k => byId[k.slice(2)], cells = k => { if (kind(k) === 'w') return [...qOf(k).a].length; const n = [...qOf(k).y].length; return n <= 6 ? 6 : n <= 8 ? 8 : 10; }; // 読みのマスは答えの字数がわからない数にする

// ---- 記録 ----
// sess: {id: {at, day, qs:[出題], m:[[1|0|null…]…], graded}}   ink: {w:[[ "x,y x,y"… ]…]}
let sess = ls.get('sess') || {}, dirty = ls.get('dirty') || {}, db = null, link = 'wait', busy = false, view = 'home';
const saveLocal = () => { ls.set('sess', sess); ls.set('dirty', dirty); };
const plain = x => JSON.parse(JSON.stringify(x));
async function sync() {
  if (!db || busy) return; busy = true;
  try {
    for (const id of Object.keys(dirty)) {
      const tag = dirty[id];
      if (tag === 'del') { await db.doc('sessions/' + id).delete(); await db.doc('ink/' + id).delete(); }
      else if (sess[id]) {
        const ink = ls.get('ink.' + id);
        if (ink) await db.doc('ink/' + id).set({w: ink.map(q => ({c: q.map(c => ({s: c}))}))});
        await db.doc('sessions/' + id).set({at: sess[id].at, day: sess[id].day, extra: !!sess[id].extra, clear: sess[id].clear !== false, rounds: sess[id].rounds || 1, t: sess[id].t || [], graded: sess[id].graded, qs: sess[id].qs, m: sess[id].m.map(a => ({a}))});
        if (ink) ls.del('ink.' + id);
      }
      if (dirty[id] === tag) delete dirty[id];
      saveLocal();
    }
    link = 'ok';
  } catch { link = 'err'; }
  busy = false; status();
  if (link === 'ok' && Object.keys(dirty).length) sync(); // 送っている間に変わった分
}
function touch(id, kind) {
  Object.entries(sess).filter(([, x]) => x.graded).sort((a, b) => b[1].at - a[1].at).slice(30).forEach(([k]) => { if (!db) ls.del('ink.' + k); });
  dirty[id] = kind === 'del' ? 'del' : Date.now(); saveLocal(); sync(); }
async function getInk(id) {
  const l = ls.get('ink.' + id); if (l) return l;
  if (!db) return null;
  try { const d = await db.doc('ink/' + id).get(); return d.exists ? d.data().w.map(q => q.c.map(c => [...c.s])) : null; } catch { return null; }
}
function status() {
  const e = $('st'); if (!e) return;
  const n = Object.keys(dirty).length;
  e.textContent = link === 'ok' && !n ? '記録は保存ずみ（ほかの端末からも見られます）' : link === 'wait' ? '記録を読みこんでいます…' : '記録は、この端末の中に保存しています';
}
(async () => {
  const timer = setTimeout(() => { if (link === 'wait') { link = 'off'; status(); } }, 10000);
  try { db = await window.claude?.use('db'); } catch {}
  if (!db) { clearTimeout(timer); link = 'off'; return status(); }
  db.collection('sessions').onSnapshot(snap => {
    const next = {};
    for (const d of snap.docs) { const v = d.data(); if (Array.isArray(v.qs) && Array.isArray(v.m)) next[d.id] = {at: +v.at, day: String(v.day || ''), extra: !!v.extra, clear: v.clear !== false, rounds: +v.rounds || 1, t: Array.isArray(v.t) ? v.t.map(Number) : [], graded: !!v.graded, qs: [...v.qs], m: v.m.map(x => [...x.a])}; }
    if (snap.metadata.fromCache) for (const id in sess) next[id] ??= sess[id];
    for (const id in dirty) { if (dirty[id] === 'del') delete next[id]; else if (sess[id]) next[id] = sess[id]; }
    const same = JSON.stringify(next) === JSON.stringify(sess);
    sess = next; saveLocal();
    if (!snap.metadata.fromCache) { clearTimeout(timer); if (link !== 'ok') { link = 'ok'; sync(); } }
    if (!same && view === 'home') home(); else status();
  }, () => { clearTimeout(timer); link = 'err'; status(); });
})();
addEventListener('online', sync);
// 開いたまま日がかわったとき、ホームを今日のものにする
document.addEventListener('visibilitychange', () => { if (!document.hidden && view === 'home') home(); });

// ---- 成績と出題 ----
const dayKey = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const dayNo = t => { const d = new Date(t); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); };
// w: 書きの成績（字ごと） / r: 読みの成績（言葉ごと） / seen: 文を最後に出した日
function stats() {
  const w = {}, r = {}, seen = {};
  for (const x of Object.values(sess).filter(x => x.graded).sort((a, b) => a.at - b.at))
    x.qs.forEach((k, i) => { const q = qOf(k); if (!q) return; seen[q.id] = x.at;
      const put = (o, c, m) => { if (m === 0 || m === 1) (o[c] ??= []).push({m, at: x.at}); };
      if (kind(k) === 'r') put(r, q.a + q.y, x.m[i]?.[0]); else [...q.a].forEach((c, j) => put(w, c, x.m[i]?.[j])); });
  return {w, r, seen};
}
// 0 まだ / 1 まちがえた / 2 書けた / 3 おぼえた（続けて2回）
const state = a => !a?.length ? 0 : !a.at(-1).m ? 1 : a.length > 1 && a.at(-2).m ? 3 : 2;
const STATE = ['まだ', 'まちがえた', '書けた', 'おぼえた'];
const top = q => Math.max(...[...q.a].map(c => G[c] || 6));
// 次に出す日までの間かく。1〜3年は一度で書けたら長く休ませる
function rank(a, g, today) {
  if (!a?.length) return 300;
  let run = 0; while (run < a.length && a[a.length - 1 - run].m) run++;
  const past = today - dayNo(a.at(-1).at);
  if (!run) return past >= 1 ? 1000 + past : -1;
  const missed = run < a.length, gap = run === 1 ? (missed ? 3 : g <= 3 ? 60 : 7) : run === 2 ? (missed && g <= 3 ? 14 : 21) : 60;
  return past >= gap ? 500 + past - gap : past - gap;
}
const PLAN = {w: {6: 4, 5: 3, 4: 2, 3: 1, 2: 0}, r: {6: 8, 5: 5, 4: 4, 3: 2, 2: 1}}, NR = 20, NW = 10;
const band = g => Math.max(2, g);
function daily() {
  const st = stats(), today = dayNo(Date.now()), usedQ = new Set(), out = {r: [], w: []}, rnd = () => Math.random();
  const fresh = q => st.seen[q.id] ? Math.max(0, 40 - (today - dayNo(st.seen[q.id]))) : 0;
  const shift = p => { // 1〜3年がほとんど書けるなら、その分を5・6年に回す
    const low = ALL.filter(c => G[c] <= 3 && st.w[c]); p = {...p};
    if (low.length >= 40 && low.filter(c => st.w[c].at(-1).m).length / low.length >= .95) { if (p[3] > 1 || rnd() < .5) { p[3]--; p[6]++; } }
    return p;
  };
  // 書き：字を選んでから、その字の入った文を選ぶ
  const plan = shift(PLAN.w); if (plan[3] && rnd() < .25) { plan[3]--; plan[2]++; } // 1〜3年の1問は、ときどき1・2年から
  const usedC = new Set(), wq = Q.filter(q => !q.r), has = {};
  wq.forEach(q => new Set(q.a).forEach(c => (has[c] ??= []).push(q)));
  const chars = ALL.map(c => ({c, b: band(G[c]), v: rank(st.w[c], G[c], today) + rnd() * 40})).sort((x, y) => y.v - x.v);
  const add = o => {
    let best = null, bv = -1e9;
    for (const q of has[o.c]) { if (usedQ.has(q.id)) continue;
      const v = -fresh(q) + rnd() * 12 + [...q.a].reduce((t, c) => t + (usedC.has(c) ? -40 : c !== o.c && rank(st.w[c], G[c], today) > 0 ? 6 : 0), 0); if (v > bv) { bv = v; best = q; } }
    if (!best) return false;
    usedQ.add(best.id); [...best.a].forEach(c => usedC.add(c)); out.w.push('w:' + best.id); return true;
  };
  let miss = 0;
  for (const o of chars) if (o.v >= 1000 && miss < 4 && !usedC.has(o.c) && add(o)) { miss++; const b = plan[o.b] > 0 ? o.b : +Object.keys(plan).sort((x, y) => plan[y] - plan[x])[0]; plan[b]--; }
  for (const b of [6, 5, 4, 3, 2]) for (const o of chars) { if (plan[b] < 1) break; if (o.b === b && o.v > 0 && o.v < 1000 && !usedC.has(o.c) && add(o)) plan[b]--; }
  for (const pass of [o => o.v > 0 && o.v < 1000, () => true]) for (const o of chars) if (out.w.length < NW && pass(o) && !usedC.has(o.c)) add(o);
  // 読み：言葉ごと
  const rp = shift(PLAN.r), usedW = new Set(wq.filter(q => usedQ.has(q.id)).map(q => q.a));
  const words = Q.filter(q => !usedQ.has(q.id)).map(q => ({q, b: band(top(q)), v: rank(st.r[q.a + q.y], q.r ? 6 : top(q), today) - fresh(q) + rnd() * 60 + (q.r ? 25 : 0)})).sort((x, y) => y.v - x.v);
  const addR = o => { if (usedW.has(o.q.a)) return false; usedW.add(o.q.a); out.r.push('r:' + o.q.id); return true; };
  miss = 0; for (const o of words) if (o.v >= 900 && miss < 5 && addR(o)) { miss++; const b = rp[o.b] > 0 ? o.b : +Object.keys(rp).sort((x, y) => rp[y] - rp[x])[0]; rp[b]--; }
  for (const b of [6, 5, 4, 3, 2]) for (const o of words) { if (rp[b] < 1) break; if (o.b === b && o.v < 900 && addR(o)) rp[b]--; }
  for (const o of words) if (out.r.length < NR) addR(o);
  const mix = a => { for (let i = a.length - 1; i > 0; i--) { const j = rnd() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
  return [...mix(out.r.slice(0, NR)), ...mix(out.w.slice(0, NW))];
}
// まちがい直し：1回目でまちがえた問題を、全部正解するまでくり返す。成績には1回目だけを残す
const retry = (parent, qs, round) => { const a = qs.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; }
  ls.set('draft', {...newDraft([...a.filter(k => kind(k) === 'r'), ...a.filter(k => kind(k) === 'w')]), day: sess[parent]?.day || dayKey(), parent, round}); };
const wrongOf = x => x.qs.filter((k, i) => qOf(k) && !right(x.m[i]));
const newDraft = (qs, extra) => ({v: 3, at: Date.now(), day: dayKey(), extra: !!extra, qs, i: 0, m: [], w: qs.map(k => Array.from({length: cells(k)}, () => []))});

// ---- 部品 ----
function sentence(q, shown) {
  const out = [], re = /([\[{])([^|\]}]+)\|([^\]}]+)[\]}]/g; let i = 0, m;
  while (m = re.exec(q.t)) {
    out.push(q.t.slice(i, m.index)); i = re.lastIndex;
    const ruby = () => h('ruby', {}, m[2], h('rt', {}, m[3]));
    out.push(m[1] === '{' ? ruby() : h('span', {className: 't'}, shown === 'ans' ? ruby() : shown === 'read' ? m[2] : m[3]));
  }
  out.push(q.t.slice(i)); return out;
}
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
let kanaT = null; const kanaTable = () => kanaT ??= Object.fromEntries(Object.entries(KANA).map(([c, d]) => [c, trace(d)]));
let allK = null; const everyK = () => allK ??= ALL.map(poly);
const same = n => ALL.filter(x => S[x].length === n).map(poly);
// 筆順どおりに、1画ずつ書いて見せる
async function play(svgs) {
  const run = ++anim, ps = svgs.flatMap(v => [...v.querySelectorAll('.ink')]);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  ps.forEach(p => p.style.visibility = 'hidden');
  for (const p of ps) {
    if (run !== anim) return ps.forEach(p => { p.style.visibility = ''; p.style.strokeDasharray = ''; });
    const L = p.getTotalLength(), ms = 160 + L * 5;
    p.style.visibility = ''; p.style.strokeDasharray = L + ' ' + L;
    await p.animate([{strokeDashoffset: L}, {strokeDashoffset: 0}], {duration: ms}).finished.catch(() => {});
    p.style.strokeDasharray = ''; await new Promise(r => setTimeout(r, 90));
  }
}
let anim = 0;
// 漢字の説明：音読み・訓読み・部首（意味）・覚え方
function about(c) {
  const x = INFO[c]; if (!x) return null; const [on, kun, rad, name, mean, memo] = x;
  const row = (t, v) => [h('dt', {}, t), h('dd', {}, v)];
  return h('dl', {className: 'about'}, row('音読み', on || 'なし'), row('訓読み', kun || 'なし'), row('部首', [h('b', {className: 'k'}, rad), ` ${name}（${mean}）`]), row('覚え方', h('span', {className: 'k'}, memo)));
}
function showChar(c) {
  const v = modelSvg(c), a = stats().w[c] || [], n = S[c].length;
  const words = Q.filter(q => !q.r && q.a.includes(c)).map(q => `${q.a}（${q.y}）`);
  dlg.replaceChildren(h('div', {className: 'stackv'}, v,
    h('div', {className: 'row', style: 'justify-content:space-between'}, h('b', {}, `${c}　${n}画　${G[c]}年`), h('span', {className: 'tag s' + state(a)}, STATE[state(a)])),
    h('p', {className: 'k'}, [...new Set(words)].join('、')),
    about(c),
    a.length ? h('p', {className: 'sub'}, 'これまで（右が新しい）　' + a.slice(-10).map(x => x.m ? '○' : '×').join(' ')) : null,
    h('div', {className: 'row'}, h('button', {id: 'replay', onclick: () => play([v])}, '筆順をもう一度見る'), h('button', {id: 'dclose', className: 'go', onclick: () => dlg.close()}, 'とじる'))));
  dlg.showModal(); play([v]);
}
dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
function ask(text, yes, fn) {
  dlg.replaceChildren(h('div', {className: 'stackv'}, h('p', {}, text), h('div', {className: 'row'},
    h('button', {id: 'yes', className: 'go', onclick: () => { dlg.close(); fn(); }}, yes), h('button', {id: 'no', onclick: () => dlg.close()}, 'やめる'))));
  dlg.showModal();
}
const when = t => new Date(t).toLocaleString('ja-JP', {month: 'numeric', day: 'numeric', weekday: 'short', hour: 'numeric', minute: '2-digit'});
const right = m => m.every(x => x === 1);
const show = (name, ...k) => { view = name; app.className = ''; app.style.height = name === 'test' || name === 'done' ? '100%' : ''; app.replaceChildren(...k); scrollTo(0, 0); };

// ---- その日の分をやり直す・消す ----
const daySay = day => day === dayKey() ? '今日' : `${+day.slice(5, 7)}月${+day.slice(8)}日`;
// 同じ問題を1問目から。まちがい直しまで終わっていない記録は、新しい点数に置きかわる。終わった記録は残して、2回目として足す
function redoDay(id) {
  const x = sess[id], d = ls.get('draft'), src = x || d; if (!src) return home();
  const over = !!x && x.clear !== false, lose = d ? 'とちゅうまで書いた字は消えます。' : '';
  ask(`${daySay(src.day)}の${src.qs.length}問を、同じ問題で1問目からやり直します。${lose}${!x ? '' : over ? 'いまの記録は残ります。' : 'いまの点数は、やり直しが終わると新しい点数に変わります。'}`, '最初から始める', () => {
    ls.set('draft', over ? newDraft(src.qs, true) : {...newDraft(src.qs, src.extra), day: src.day, ...(x ? {redo: id} : d.redo ? {redo: d.redo} : {})}); test(); });
}
// その日の記録を、とちゅうの分もふくめて全部消し、始める前にもどす
function eraseDay(day) {
  const ids = Object.keys(sess).filter(id => sess[id].day === day), d = ls.get('draft'), mine = d && (d.day === day || ids.includes(d.parent));
  ask(`${daySay(day)}の記録を全部消します。${ids.length ? '点数とまちがい直しの記録が消えて、漢字の進みからも引かれます。' : ''}${mine ? 'とちゅうまで書いた字も消えます。' : ''}元にはもどせません。${day === dayKey() ? '次に始めると、新しい30問が出ます。' : ''}`, '消す', () => {
    if (mine) ls.del('draft');
    for (const id of ids) { delete sess[id]; ls.del('ink.' + id); touch(id, 'del'); }
    home();
  });
}
const dayTools = (day, id) => h('div', {className: 'row'}, h('button', {id: 'redoday', onclick: () => redoDay(id)}, `${daySay(day)}の分を最初から`), h('button', {id: 'erase', onclick: () => eraseDay(day)}, `${daySay(day)}の記録を消す`));

// ---- ホーム ----
let grade6 = 6, filter = -1, month = null;
function home() {
  const {w: by} = stats(), draft = ls.get('draft'), today = dayKey();
  const list = Object.entries(sess).sort((a, b) => b[1].at - a[1].at), wait = list.filter(([, x]) => !x.graded), doneToday = list.find(([, x]) => x.day === today && !x.extra), open = list.find(([, x]) => x.graded && x.day === today && x.clear === false);
  const start = () => { ls.set('draft', newDraft(daily())); test(); };
  const box = draft ? h('div', {className: 'today'}, h('h2', {}, draft.parent ? `まちがい直し ${draft.round - 1}回目のとちゅうです` : 'とちゅうのテスト'), h('p', {}, draft.rev ? '○×の確認からです。' : draft.parent ? `あと${draft.qs.length - draft.i}問。全部正解すると、この日の分が終わります。` : `${draft.qs.length}問のうち、${draft.i + 1}問目からです。`), h('button', {id: 'resume', className: 'go', onclick: test}, 'つづきから'), dayTools(draft.day, draft.parent))
    : wait.length ? h('div', {className: 'today'}, h('h2', {}, '丸つけ待ち'), wait.map(([id, x]) => h('button', {className: 'go', onclick: () => grade(id)}, `${when(x.at)}の${x.qs.length}問に丸つけをする`)), doneToday ? null : h('button', {id: 'start', onclick: start}, '先に今日のテストをする'))
    : open ? h('div', {className: 'today'}, h('h2', {}, 'まちがい直しが残っています'), h('p', {}, `まちがえた${wrongOf(open[1]).length}問を全部正解すると、今日の分が終わります。`), h('button', {id: 'resume', className: 'go', onclick: () => fixUp(open[0])}, 'まちがい直しをする'), dayTools(today, open[0]))
    : doneToday ? h('div', {className: 'today'}, h('h2', {}, '今日の分は終わりました'), h('p', {}, `1回目の正解 ${doneToday[1].m.filter(right).length}/${doneToday[1].qs.length}問${doneToday[1].rounds > 1 ? `。まちがい直し ${doneToday[1].rounds - 1}回で全問正解。` : ''}`), h('div', {className: 'row'}, h('button', {className: 'go', onclick: () => result(doneToday[0])}, '結果を見る'), h('button', {id: 'more', onclick: start}, 'もう1回する（別の問題）')), dayTools(today, doneToday[0]))
    : h('div', {className: 'today'}, h('h2', {}, '今日のテスト'), h('p', {}, '読み20問、書き10問。まちがえた問題は、全部正解するまでくり返します。とちゅうでやめても、つづきからできます。'), h('button', {id: 'start', className: 'go', onclick: start}, '始める'));
  // カレンダー
  const cal = h('div', {className: 'cal'}), drawCal = () => {
    const now = new Date(), d0 = month ??= new Date(now.getFullYear(), now.getMonth(), 1), y = d0.getFullYear(), m = d0.getMonth(), best = {};
    for (const [id, x] of list) if (x.graded && !x.extra) best[x.day] ??= [id, x];
    const n = new Date(y, m + 1, 0).getDate(), cs = [...'日月火水木金土'].map(c => h('span', {className: 'dow'}, c));
    for (let i = 0; i < d0.getDay(); i++) cs.push(h('span'));
    for (let d = 1; d <= n; d++) { const k = dayKey(new Date(y, m, d).getTime()), b = best[k], cls = k === today ? ' now' : '';
      cs.push(b ? h('button', {className: 'has' + (b[1].clear === false ? ' open' : '') + cls, ariaLabel: `${m + 1}月${d}日 ${b[1].m.filter(right).length}問正解、まちがい直し${(b[1].rounds || 1) - 1}回`, onclick: () => result(b[0])}, h('small', {}, d), h('b', {}, b[1].m.filter(right).length), b[1].rounds > 1 ? h('small', {className: 'rn'}, `直し${b[1].rounds - 1}回`) : null) : h('span', {className: 'day' + cls}, h('small', {}, d))); }
    const go = k => () => { month = new Date(y, m + k, 1); drawCal(); };
    cal.replaceChildren(h('div', {className: 'row', style: 'justify-content:space-between'}, h('button', {id: 'mprev', ariaLabel: '前の月', onclick: go(-1)}, '‹'), h('b', {}, `${y}年${m + 1}月`), h('button', {id: 'mnext', ariaLabel: '次の月', onclick: go(1)}, '›')), h('div', {className: 'days'}, cs));
  }; drawCal();
  // 学年ごとの進み
  const grid = h('div', {className: 'grid'}), tabs = h('div', {className: 'row'}), bars = h('div', {className: 'bars'});
  const drawGrid = () => {
    const cs = ALL.filter(c => G[c] === grade6), count = [0, 0, 0, 0]; cs.forEach(c => count[state(by[c])]++);
    bars.replaceChildren(...ORDER.map(g => { const a = ALL.filter(c => G[c] === g), k = f => a.filter(c => f(state(by[c]))).length, p = n => (n / a.length * 100) + '%', ok = k(x => x === 3), once = k(x => x === 2), ng = k(x => x === 1);
      return h('button', {id: 'g' + g, className: 'barrow', ariaPressed: String(g === grade6), onclick: () => { grade6 = g; filter = -1; drawGrid(); }}, h('b', {}, g + '年'), h('span', {className: 'track'}, h('i', {className: 's3', style: 'width:' + p(ok)}), h('i', {className: 's2', style: 'width:' + p(once)}), h('i', {className: 's1', style: 'width:' + p(ng)})), h('span', {className: 'num'}, `${ok + once}/${a.length}`)); }));
    tabs.replaceChildren(...[-1, 1, 2, 3, 0].map(k => h('button', {id: 'f' + (k + 1), className: 'tag ' + (k < 0 ? '' : 's' + k), ariaPressed: String(filter === k), style: filter === k ? 'outline:3px solid var(--ink);outline-offset:1px' : '', onclick: () => { filter = k; drawGrid(); }}, k < 0 ? `${grade6}年 ${cs.length}` : `${STATE[k]} ${count[k]}`)));
    const v = cs.filter(c => filter < 0 || state(by[c]) === filter);
    grid.replaceChildren(...(v.length ? v.map(c => h('button', {className: 's' + state(by[c]), ariaLabel: c + ' ' + STATE[state(by[c])], onclick: () => showChar(c)}, c)) : [h('p', {className: 'sub', style: 'grid-column:1/-1'}, 'この字は、いまはありません。')]));
  }; drawGrid();
  show('home', h('header', {className: 'band'}, h('div', {className: 'wrap'}, h('h1', {}, '漢字テスト'), h('span', {id: 'st', style: 'font-size:14px'}))),
    h('div', {className: 'wrap home'}, h('section', {className: 'stackv'}, box, cal, h('p', {className: 'sub'}, '数字は、1回目の正解数です。青い日は、まちがい直しまで終わった日です。「直し」は、まちがい直しの回数です。'),
        list.some(([, x]) => x.graded) ? h('details', {}, h('summary', {}, '記録を消す'), list.filter(([, x]) => x.graded).slice(0, 20).map(([id, x]) => h('div', {className: 'hist'}, h('span', {}, `${when(x.at)}　${x.m.filter(right).length}/${x.qs.length}`), h('button', {onclick: () => ask('このテストの記録を消しますか。漢字の進みからも消えます。', '消す', () => { if (ls.get('draft')?.parent === id) ls.del('draft'); delete sess[id]; ls.del('ink.' + id); touch(id, 'del'); home(); })}, '消す')))) : null),
      h('section', {className: 'stackv'}, h('h2', {}, '書けた漢字'), bars, tabs, grid, h('p', {className: 'sub'}, '続けて2回書けたら「おぼえた」になります。まちがえた字は次の日から出し直します。字をさわると筆順が見られます。'))),
    h('footer', {className: 'wrap sub', style: 'padding-bottom:30px'}, '見本の字形と筆順：', h('a', {href: 'https://kanjivg.tagaini.net/', style: 'color:inherit'}, 'KanjiVG'), '（© Ulrich Apel、', h('a', {href: 'https://creativecommons.org/licenses/by-sa/3.0/', style: 'color:inherit'}, 'CC BY-SA 3.0'), '）。音訓と部首：', h('a', {href: 'https://github.com/mifunetoshiro/kanjium', style: 'color:inherit'}, 'Kanjium'), '／KANJIDIC（EDRDG、', h('a', {href: 'https://creativecommons.org/licenses/by-sa/4.0/', style: 'color:inherit'}, 'CC BY-SA 4.0'), '）', window.VER ? h('p', {id: 'ver'}, '版：' + window.VER) : null));
  status();
}

// ---- テスト ----
let pen = false, penAt = 0, ro = null;
// 点を間引いて軽くする
function thin(p, e = .45) {
  if (p.length < 3) return p;
  const [a, b] = [p[0], p.at(-1)], L = Math.hypot(b[0]-a[0], b[1]-a[1]); let k = 0, m = 0;
  for (let i = 1; i < p.length - 1; i++) { const d = L ? Math.abs((b[0]-a[0])*(a[1]-p[i][1]) - (a[0]-p[i][0])*(b[1]-a[1])) / L : Math.hypot(p[i][0]-a[0], p[i][1]-a[1]); if (d > m) { m = d; k = i; } }
  return m > e ? [...thin(p.slice(0, k + 1), e).slice(0, -1), ...thin(p.slice(k), e)] : [a, b];
}
function pad(strokes, changed, small, W = 109) {
  const v = s('svg', {viewBox: `0 0 ${W} 109`, class: 'pad' + (W > 109 ? ' lane' : ''), role: 'img', 'aria-label': W > 109 ? '読みを書く欄' : '漢字を書くマス'});
  const redraw = () => { v.replaceChildren(); guide(v, W); strokes.forEach(t => v.append(s('path', {class: 'ink', d: path(parse(t))}))); };
  redraw();
  let cur = null, raf = 0;
  const pt = (e, r) => [Math.max(0, Math.min(W, (e.clientX - r.left) / r.width * W)), Math.max(0, Math.min(109, (e.clientY - r.top) / r.height * 109))].map(x => Math.round(x * 10) / 10);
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
  const btn = (label, fn) => { const b = h('button', {onclick: e => { if (palm(e)) return; fn(); redraw(); changed(); }}, label); return b; };
  return h('div', {className: 'box'}, h('div', {className: 'row'}, btn(small ? 'もどす' : '1画もどす', () => strokes.pop()), btn(small ? '消す' : '全部消す', () => strokes.length = 0)), v);
}
// ペンで書いている間に手のひらがボタンにふれても反応させない
const palm = e => e.pointerType === 'touch' && Date.now() - penAt < 600;
let shownAt = 0;
function test() {
  const d = ls.get('draft'); if (!d) return home();
  const k = d.qs[d.i], q = k && qOf(k), last = d.i === d.qs.length - 1, save = () => ls.set('draft', d);
  if (!q) { ls.del('draft'); return home(); }
  d.m ??= [];
  // 判定を直す前に×になった答えは、新しい判定で見直す
  if (d.v !== 3) { d.v = 3; d.m.forEach((m, i) => { const q = qOf(d.qs[i]); if (!m || !q) return; if (kind(d.qs[i]) === 'r') { if (m[0] === 0 && checkRead(d.w[i], q).ok) m[0] = 1; } else [...q.a].forEach((c, j) => { if (m[j] === 0 && check(d.w[i][j], c).r === 'ok') m[j] = 1; }); }); save(); }
  if (d.rev) return review(d);
  const read = kind(k) === 'r', done = !!d.m[d.i];
  if (!done && d.w[d.i].length !== cells(k)) d.w[d.i] = Array.from({length: cells(k)}, () => []);
  const busyTap = e => palm(e) || Date.now() - shownAt < 450; // 二度押しで正解を見ずに進まないように
  const move = n => e => { if (busyTap(e)) return; anim++; if (n > 0 && last) { d.rev = true; save(); return review(d); } d.i += n; save(); test(); };
  const bar = h('div', {className: 'bar'}, h('button', {id: 'quit', onclick: e => { if (!palm(e)) { anim++; home(); } }}, '中断'), h('div', {className: 'prog'}, h('i', {style: `width:${(d.i + 1) / d.qs.length * 100}%`})), h('b', {}, `${d.i + 1}/${d.qs.length}`));
  const prev = h('button', {id: 'prev', disabled: !d.i, onclick: move(-1)}, '前へ');
  if (done) {
    const mark = h('div', {className: 'mark'}), marks = d.m[d.i];
    const upd = () => { const ok = right(marks); mark.className = 'mark ' + (ok ? 'ok' : 'ng'); mark.replaceChildren(h('b', {}, ok ? '○' : '×'), h('span', {}, ok ? '正解' : 'ざんねん')); save(); };
    const body = answer(k, d.w[d.i], marks, upd); upd();
    show('test', h('div', {className: 'test'}, bar, h('div', {className: 'ansq'}, mark, h('div', {}, d.parent ? h('b', {className: 'tag s1', style: 'margin-left:clamp(14px,2vw,28px)'}, `まちがい直し ${d.round - 1}回目`) : null, h('p', {className: 'q k'}, sentence(q, 'ans')))), h('div', {className: 'ansb'}, body),
      h('div', {className: 'foot'}, prev, read ? null : h('button', {id: 'again1', onclick: () => play([...app.querySelectorAll('svg.show')])}, '筆順をもう一度'), h('button', {id: 'next', className: 'go', onclick: move(1)}, '次へ'))));
    shownAt = Date.now(); play([...app.querySelectorAll('svg.show')]); return;
  }
  const boxes = h('div', {className: 'boxes' + (read ? ' kana' : '')}, d.w[d.i].map(st => pad(st, save, read)));
  // マスの少し外から書き始めた線も、いちばん近いマスの線として受けとる
  const inBtn = e => e.target.closest?.('button, svg.pad');
  boxes.addEventListener('pointerdown', e => { if (inBtn(e)) return;
    const [v, g] = [...boxes.querySelectorAll('svg.pad')].map(v => { const r = v.getBoundingClientRect(); return [v, Math.hypot(Math.max(r.left - e.clientX, 0, e.clientX - r.right), Math.max(r.top - e.clientY, 0, e.clientY - r.bottom))]; }).sort((a, b) => a[1] - b[1])[0];
    if (g < 30) v.down(e); });
  for (const t of ['touchstart', 'touchmove']) boxes.addEventListener(t, e => { if (!inBtn(e)) e.preventDefault(); }, {passive: false});
  ro?.disconnect(); ro = new ResizeObserver(() => {
    const n = d.w[d.i].length, gap = read ? 6 : 12, W = boxes.clientWidth - 24, H = boxes.clientHeight - 8; let best = 0;
    let cols = n;
    for (let c = 1; c <= n; c++) { if (read && n % c) continue; const r = Math.ceil(n / c), v = Math.min(read ? 190 : 380, (W - gap * (c-1)) / c, (H - gap * (r-1)) / r - 50); if (v >= best) { best = v; cols = c; } }
    boxes.style.gridTemplateColumns = `repeat(${cols}, auto)`; boxes.style.setProperty('--s', Math.max(read ? 72 : 90, Math.min(read ? 190 : 380, Math.floor(best))) + 'px');
  });
  const judgeIt = e => { if (busyTap(e)) return;
    const w = d.w[d.i]; d.m[d.i] = read ? [checkRead(w, q).ok ? 1 : 0] : [...q.a].map((c, j) => check(w[j], c).r === 'ok' ? 1 : 0); save(); test(); };
  show('test', h('div', {className: 'test'}, bar,
    h('div', {}, h('p', {className: 'todo'}, d.parent ? h('b', {className: 'tag s1', style: 'margin-right:8px'}, `まちがい直し ${d.round - 1}回目`) : null, read ? '読み　線の漢字の読みを、左からひらがなで書こう（マスはあまってよい）' : '書き　線のひらがなを、漢字で書こう'), h('p', {className: 'q k'}, sentence(q, read ? 'read' : ''))), boxes,
    h('div', {className: 'foot'}, prev, h('button', {id: 'check', className: 'go', onclick: judgeIt}, '答え合わせ'))));
  shownAt = Date.now(); ro.observe(boxes);
}
// 1問の答え：書いた字と正解をならべる。判定がちがうときは○×を直せる
function answer(k, w, m, on) {
  const q = qOf(k), ox = (j, name) => {
    const o = h('button', {className: 'o', ariaLabel: name + ' 正解にする', onclick: () => { m[j] = 1; mark(); on(); }}, '○'), b = h('button', {className: 'x', ariaLabel: name + ' まちがいにする', onclick: () => { m[j] = 0; mark(); on(); }}, '×');
    const mark = () => { o.classList.toggle('on', m[j] === 1); b.classList.toggle('on', m[j] === 0); o.ariaPressed = String(m[j] === 1); b.ariaPressed = String(m[j] === 0); }; mark();
    return h('div', {className: 'ox'}, o, b);
  };
  if (kind(k) === 'r') {
    const r = checkRead(w, q);
    return [h('div', {className: 'ansr'}, h('div', {}, h('p', {className: 'sub'}, '正しい読み'), h('p', {className: 'k yomi2'}, q.y)),
      h('div', {}, h('p', {className: 'sub'}, 'あなたの答え'), r.blank ? h('p', {className: 'note w'}, '書いていない') : h('div', {className: 'kcells'}, w.map((c, i) => c.length ? inkSvg(c, r.bad.includes(i) ? c.map((_, n) => n) : []) : null))),
      h('div', {className: 'fix'}, h('span', {className: 'sub'}, '読み取りちがいのときは直す'), ox(0, q.a))),
      h('div', {className: 'answ ab'}, [...new Set(q.a)].filter(c => INFO[c]).map(c => h('div', {className: 'ch2'}, h('button', {type: 'button', className: 'k big1', ariaLabel: c + 'の筆順を見る', onclick: () => showChar(c)}, c), about(c))))];
  }
  return [h('div', {className: 'answ'}, [...q.a].map((c, j) => { const r = check(w[j], c), v = modelSvg(c); v.classList.add('show');
    return h('div', {className: 'ch2'}, h('div', {className: 'pair'}, inkSvg(w[j], r.bad), h('button', {type: 'button', ariaLabel: c + 'のくわしい説明', onclick: () => { anim++; showChar(c); }}, v)), h('div', {className: 'note' + (r.r === 'ok' ? '' : ' w')}, noteOf(r)), ox(j, c), about(c)); })),
    h('p', {className: 'sub', style: 'text-align:center'}, '左が書いた字、右が正解。判定がちがうときは、○×を直せます。')];
}
const noteOf = r => ({ok: '見本に近い', blank: '書いていない', shape: r.bad?.length ? '赤い線のところをたしかめよう' : '形をたしかめよう'})[r.r];
function finish(d) {
  if (d.parent) {
    const left = d.qs.filter((k, i) => !d.m[i] || !right(d.m[i])), p = sess[d.parent];
    // やり直した回数：全体（rounds - 1）と、問題ごと（t）
    if (p) { sess[d.parent] = {...p, rounds: d.round, t: p.qs.map((k, i) => (p.t?.[i] || 0) + (d.qs.includes(k) ? 1 : 0)), clear: !left.length}; touch(d.parent); }
    if (left.length) { retry(d.parent, left, d.round + 1); return test(); }
    ls.del('draft'); if (!p) return home();
    return result(d.parent, true);
  }
  if (d.redo && sess[d.redo]) { delete sess[d.redo]; ls.del('ink.' + d.redo); touch(d.redo, 'del'); }
  const id = 't' + d.at.toString(36) + Math.random().toString(36).slice(2, 6), m = d.qs.map((k, i) => d.m[i] || (kind(k) === 'r' ? [null] : [...qOf(k).a].map(() => null))), graded = m.flat().every(v => v !== null);
  const x = {at: Date.now(), day: d.day, extra: d.extra || Object.values(sess).some(x => x.day === d.day && !x.extra), graded, qs: d.qs, m, rounds: 1}, left = wrongOf(x); x.clear = !left.length;
  sess[id] = x; ls.set('ink.' + id, d.w); ls.del('draft');
  if (graded && left.length) retry(id, left, 2);
  touch(id); if (!graded) return grade(id);
  left.length ? test() : result(id, true);
}
const fixUp = id => { const left = wrongOf(sess[id]); if (!left.length) { sess[id] = {...sess[id], clear: true}; touch(id); return home(); } retry(id, left, (sess[id].rounds || 1) + 1); test(); };
// 各回の終わり：全部の○×を一覧で見て、ちがっていれば直してから次へ進む
function review(d) {
  const save = () => { ls.set('draft', d); upd(); }, ng = i => !right(d.m[i]), all = d.qs.map((k, i) => i).filter(i => qOf(d.qs[i]) && d.m[i]), bad = all.filter(ng), ok = all.filter(i => !ng(i));
  const big = h('span', {className: 'big'}), msg = h('p', {id: 'rmsg'}), go = h('button', {id: 'rgo', className: 'go', onclick: e => { if (palm(e) || Date.now() - shownAt < 450) return; finish(d); }});
  const upd = () => { const n = all.filter(ng).length; big.textContent = all.length - n; msg.textContent = n ? `×の${n}問をもう一度やります。全部正解すると終わりです。` : '全問正解です。'; go.textContent = n ? `×の${n}問をもう一度` : '終わる'; };
  const list = (t, a) => a.length ? [h('h2', {style: 'padding-top:22px'}, `${t} ${a.length}問`), h('div', {className: 'items', style: 'padding-bottom:0'}, a.map(i => itemView(d.qs[i], i, d.w[i], d.m, save)))] : null;
  upd();
  show('review', h('header', {className: 'band'}, h('div', {className: 'wrap'}, h('h1', {}, d.parent ? `まちがい直し ${d.round - 1}回目の○×` : '○×の一覧'), h('button', {id: 'pause', style: 'color:var(--ink)', onclick: home}, 'あとで続ける'))),
    h('div', {className: 'wrap', style: 'padding-block:22px 120px'}, h('p', {}, big, ` / ${all.length}問 正解`), h('p', {className: 'sub'}, '判定がちがうときは、ここで○×を直せます。'), list('まちがえた問題', bad), list('正解した問題', ok)),
    h('div', {className: 'dock'}, h('div', {className: 'wrap'}, msg, go)));
  shownAt = Date.now();
}
const seen1 = new Map(), check = (st, c) => { const k = c + st.join('|'); if (!seen1.has(k)) seen1.set(k, judgeKanji(st.map(parse), poly(c), same, everyK())); return seen1.get(k); };
// 読み：小さい「ゃゅょっ」は大きさを見ずに同じ字として読む
const big = y => [...y].map(c => ({ぁ: 'あ', ぃ: 'い', ぅ: 'う', ぇ: 'え', ぉ: 'お', っ: 'つ', ゃ: 'や', ゅ: 'ゆ', ょ: 'よ'})[c] || c);
const ALT = {五十歩: ['ごじゅっぽ'], 昨日: ['きのう', 'さくじつ'], 紅葉: ['こうよう', 'もみじ'], 私: ['わたし', 'わたくし'], 研究所: ['けんきゅうしょ'], 漁場: ['ぎょば'], 身体: ['からだ'], 市場: ['しじょう'], 草原: ['くさはら'], 船頭: [], 牧場: ['まきば'], 故郷: ['ふるさと']};
function checkRead(cs, q) {
  const at = cs.map((c, i) => i).filter(i => cs[i].length); if (!at.length) return {ok: false, blank: true, bad: []};
  const T = kanaTable(), ink = at.map(i => cs[i].map(parse)); let best = null;
  for (const y of [q.y, ...(ALT[q.a] || [])]) {
    const want = big(y), bad = at.filter((_, k) => !want[k] || !judgeKana(ink[k], want[k], T).ok), res = {ok: !bad.length && want.length === at.length, len: want.length !== at.length, bad};
    if (res.ok) return res; best ??= res;
  }
  return best;
}

// ---- 丸つけ ----
async function grade(id) {
  const x = sess[id]; show('grade', h('p', {className: 'wrap', style: 'padding-block:40px'}, '書いた字を読みこんでいます…'));
  const w = await getInk(id); if (view !== 'grade') return;
  if (!w) return show('grade', h('div', {className: 'done'}, h('p', {}, '書いた字を読みこめませんでした。テストをした端末で開くか、少し待ってからもう一度ためしてください。'), h('button', {onclick: home}, 'ホームへ')));
  const m = plain(x.m), left = h('b'), end = h('button', {id: 'gend', className: 'go', onclick: () => { { const y = {...x, m, graded: true}; if (!wrongOf(y).length) y.clear = true; sess[id] = y; const d = ls.get('draft'); if (y.clear && d?.parent === id) ls.del('draft'); touch(id); result(id); } }}, '丸つけを終える');
  const upd = () => { const n = m.flat().filter(v => v !== 0 && v !== 1).length; left.textContent = n ? `あと${n}字` : `${m.filter(right).length}/${m.length}問 正解`; end.disabled = !!n; };
  const upSave = () => { sess[id] = {...sess[id], m: plain(m)}; saveLocal(); upd(); };
  const draw = k => x.qs.map((qid, i) => kind(qid) === k ? itemView(qid, i, w[i], m, upSave) : null).filter(Boolean);
  const rl = h('div', {className: 'items', style: 'padding-bottom:20px'}, draw('r')), hasR = x.qs.some(k => kind(k) === 'r'), hasW = x.qs.some(k => kind(k) === 'w');
  show('grade', h('header', {className: 'band'}, h('div', {className: 'wrap'}, h('h1', {}, '丸つけ'), h('button', {id: 'gquit', style: 'color:var(--ink)', onclick: () => { touch(id); home(); }}, 'ホームへ'))),
    h('div', {className: 'wrap'}, hasR ? [h('h2', {style: 'padding-top:22px'}, '読み'), h('p', {}, '正しい読みと見くらべて、○か×をつけてください。'), h('button', {id: 'allr', style: 'margin-top:8px', onclick: () => { x.qs.forEach((k, i) => { if (kind(k) === 'r' && m[i][0] == null) m[i][0] = 1; }); rl.replaceChildren(...draw('r')); upSave(); }}, '残りの読みを全部○にする'), rl] : null,
      hasW ? [h('h2', {style: 'padding-top:22px'}, '書き'), h('p', {style: 'max-width:44em'}, '左が書いた字、右が見本です。判定は形だけの目安なので、とめ・はね・はらいは目で見て直してください。'), h('div', {className: 'items'}, draw('w'))] : h('div', {style: 'height:100px'})),
    h('div', {className: 'dock'}, h('div', {className: 'wrap'}, left, end)));
  upd();
}
function itemView(qid, i, w, m, on) {
  const q = qOf(qid); if (!q) return h('div');
  if (kind(qid) === 'r') {
    const o = h('button', {className: 'o', ariaLabel: q.a + ' 正解', onclick: () => { m[i][0] = 1; mark(); on(); }}, '○'), b = h('button', {className: 'x', ariaLabel: q.a + ' まちがい', onclick: () => { m[i][0] = 0; mark(); on(); }}, '×');
    const mark = () => { o.classList.toggle('on', m[i][0] === 1); b.classList.toggle('on', m[i][0] === 0); o.ariaPressed = String(m[i][0] === 1); b.ariaPressed = String(m[i][0] === 0); }; mark();
    return h('article', {className: 'item'}, h('p', {className: 'a k'}, `${i + 1}　`, sentence(q, 'ans')), h('div', {className: 'rd'}, w?.length === 1 ? h('div', {className: 'lane'}, inkSvg(w[0], [], 327)) : h('div', {className: 'kcells sm'}, (w || []).filter(c => c.length).map(c => inkSvg(c))), h('b', {className: 'k yomi'}, q.y), on ? h('div', {className: 'ox'}, o, b) : h('b', {style: `font-size:22px;color:var(--${m[i][0] ? 'blue' : 'pink'})`}, m[i][0] ? '○' : '×')));
  }
  return h('article', {className: 'item'}, h('p', {className: 'a k'}, `${i + 1}　`, sentence(q, 'ans')), h('div', {className: 'chars'}, [...q.a].map((c, j) => {
    const st = w?.[j] || [], r = check(st, c);
    const note = noteOf(r);
    const set = v => () => { m[i][j] = v; mark(); on(); };
    const o = h('button', {className: 'o', ariaLabel: c + ' 正解', onclick: on && set(1)}, '○'), b = h('button', {className: 'x', ariaLabel: c + ' まちがい', onclick: on && set(0)}, '×');
    const mark = () => { o.classList.toggle('on', m[i][j] === 1); b.classList.toggle('on', m[i][j] === 0); o.ariaPressed = String(m[i][j] === 1); b.ariaPressed = String(m[i][j] === 0); };
    if (on) mark();
    return h('div', {className: 'ch'}, h('div', {className: 'pair'}, inkSvg(st, r.bad), h('button', {type: 'button', ariaLabel: c + 'の筆順を見る', onclick: () => showChar(c)}, modelSvg(c))),
      on ? h('div', {className: 'ox'}, o, b) : h('b', {style: `font-size:22px;color:var(--${m[i][j] ? 'blue' : 'pink'})`}, m[i][j] ? '○' : '×'), h('div', {className: 'note' + (r.r === 'ok' ? '' : ' w')}, note));
  })));
}
async function result(id, fin) {
  const x = sess[id]; if (!x) return home();
  const part = f => { const k = x.qs.map((q, i) => i).filter(i => qOf(x.qs[i]) && f(x.qs[i])); return [k.filter(i => right(x.m[i])).length, k.length]; };
  const rd = part(k => kind(k) === 'r'), wr = part(k => kind(k) === 'w'), bad = x.qs.map((q, i) => i).filter(i => !right(x.m[i]) && qOf(x.qs[i]));
  const box = h('div', {className: 'items', style: 'padding-bottom:0'});
  show('result', h('header', {className: 'band'}, h('div', {className: 'wrap'}, h('h1', {}, '結果'), h('button', {id: 'rhome', style: 'color:var(--ink)', onclick: home}, 'ホームへ'))),
    h('div', {className: 'wrap res'}, fin ? h('div', {className: 'today', id: 'fin'}, h('h2', {}, '全問正解。今日の分は終わりです'), x.rounds > 1 ? h('p', {}, `まちがい直しは${x.rounds - 1}回でした。`) : null) : null, h('div', {}, h('p', {className: 'sub'}, '1回目の点数'), h('div', {className: 'big'}, `${x.m.filter(right).length}`, h('span', {style: 'font-size:.4em;color:var(--sub)'}, ` / ${x.qs.length}問`)), h('p', {className: 'sub'}, when(x.at))),
      h('div', {className: 'row'}, rd[1] ? h('span', {className: 'tag'}, `読み ${rd[0]}/${rd[1]}`) : null, wr[1] ? h('span', {className: 'tag'}, `書き ${wr[0]}/${wr[1]}`) : null, h('span', {className: 'tag', id: 'rn'}, `まちがい直し ${(x.rounds || 1) - 1}回`)),
      h('div', {className: 'row'}, x.clear === false && bad.length ? h('button', {id: 'again', className: 'go', onclick: () => ls.get('draft')?.parent === id ? test() : ls.get('draft') ? ask('とちゅうのテストを消して、始めますか。', '始める', () => fixUp(id)) : fixUp(id)}, 'まちがい直しをする') : null, h('button', {id: 'regrade', onclick: () => grade(id)}, '丸つけを直す')), dayTools(x.day, id),
      h('h2', {}, bad.length ? '1回目にまちがえた問題' : '1回目で全問正解です'), box));
  const w = await getInk(id); box.replaceChildren(...bad.map(i => { const el = itemView(x.qs[i], i, w?.[i], x.m, null); if (x.t?.[i]) el.querySelector('.a').append(h('b', {className: 'tag', style: 'margin-left:10px;font-size:13px'}, `やり直し ${x.t[i]}回`)); return el; }));
}
home();
// 判定に使う形を、手があいている間に少しずつ用意しておく（最初の答え合わせを待たせない）
{ let i = 0; const warm = () => { for (const t = performance.now(); i < ALL.length && performance.now() - t < 6;) poly(ALL[i++]); if (i < ALL.length) setTimeout(warm, 12); }; setTimeout(warm, 400); }
})();
