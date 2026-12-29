// 手書きの字を見本の筆画とくらべる。○の「下書き」を出すためのもので、最終判定は人がする。
(() => {
  const N = 12;
  const len = p => { let d = 0; for (let i = 1; i < p.length; i++) d += Math.hypot(p[i][0] - p[i-1][0], p[i][1] - p[i-1][1]); return d; };
  function resample(p, n = N) {
    const L = len(p);
    if (L < .01) return Array.from({length: n}, () => p[0].slice());
    const out = [p[0].slice()]; let acc = 0, k = 1;
    for (let i = 1; i < p.length; i++) {
      const a = p[i-1], b = p[i], d = Math.hypot(b[0]-a[0], b[1]-a[1]);
      while (k < n && acc + d >= L * k / (n-1) - 1e-6) {
        const t = d ? Math.max(0, Math.min(1, (L*k/(n-1) - acc) / d)) : 0;
        out.push([a[0] + (b[0]-a[0])*t, a[1] + (b[1]-a[1])*t]); k++;
      }
      acc += d;
    }
    while (out.length < n) out.push(p[p.length-1].slice());
    return out;
  }
  // 字の大きさと位置のちがいをそろえる
  function norm(ss) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const s of ss) for (const [x, y] of s) { x0 = Math.min(x0,x); x1 = Math.max(x1,x); y0 = Math.min(y0,y); y1 = Math.max(y1,y); }
    const m = Math.max(x1-x0, y1-y0, 1), f = v => 100 / Math.max(v, m * .6);
    const cx = (x0+x1)/2, cy = (y0+y1)/2;
    return ss.map(s => s.map(([x, y]) => [50 + (x-cx)*f(x1-x0), 50 + (y-cy)*f(y1-y0)]));
  }
  const dist = (a, b) => { let d = 0; for (let i = 0; i < a.length; i++) d += Math.hypot(a[i][0]-b[i][0], a[i][1]-b[i][1]); return d / a.length; };
  // 最小費用の割り当て（n×n）
  function assign(c) {
    const n = c.length, u = Array(n+1).fill(0), v = Array(n+1).fill(0), p = Array(n+1).fill(0), way = Array(n+1).fill(0);
    for (let i = 1; i <= n; i++) {
      p[0] = i; let j0 = 0; const mv = Array(n+1).fill(Infinity), used = Array(n+1).fill(false);
      do {
        used[j0] = true; const i0 = p[j0]; let d = Infinity, j1 = 0;
        for (let j = 1; j <= n; j++) if (!used[j]) {
          const cur = c[i0-1][j-1] - u[i0] - v[j];
          if (cur < mv[j]) { mv[j] = cur; way[j] = j0; }
          if (mv[j] < d) { d = mv[j]; j1 = j; }
        }
        for (let j = 0; j <= n; j++) if (used[j]) { u[p[j]] += d; v[j] -= d; } else mv[j] -= d;
        j0 = j1;
      } while (p[j0]);
      do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
    }
    const r = Array(n); for (let j = 1; j <= n; j++) r[p[j]-1] = j-1;
    return r;
  }
  // 2つの線の近さ。全体の位置のずれは半分だけ数える（字の部分の寄りかたは人によってちがうため）
  const off = (a, b) => { let x = 0, y = 0; for (let i = 0; i < N; i++) { x += a[i][0]-b[i][0]; y += a[i][1]-b[i][1]; } x /= N * 2; y /= N * 2; let d = 0; for (let i = 0; i < N; i++) d += Math.hypot(a[i][0]-b[i][0]-x, a[i][1]-b[i][1]-y); return d / N; };
  const sim = (a, b) => Math.min(off(a, b), off(a.slice().reverse(), b) + 6);
  const fit = (A, B) => { const c = A.map(a => B.map(b => sim(a, b))), to = assign(c), k = to.map((j, i) => c[i][j]); return {to, k, avg: k.reduce((x, y) => x + y, 0) / k.length, max: Math.max(...k)}; };
  // かたむき・縦横の比のちがいをならす（最小二乗の一次変換。字を作り変えないよう動かす量は抑える）
  function level(A, B, to) {
    let n = 0, mx = 0, my = 0, tx = 0, ty = 0; const P = [];
    A.forEach((a, i) => { const b = B[to[i]], r = off(a.slice().reverse(), b) + 6 < off(a, b) ? a.slice().reverse() : a; r.forEach((p, j) => { P.push([p, b[j]]); mx += p[0]; my += p[1]; tx += b[j][0]; ty += b[j][1]; n++; }); });
    mx /= n; my /= n; tx /= n; ty /= n; const l = 60 * n; let xx = l, xy = 0, yy = l, ax = l, ay = 0, bx = 0, by = l;
    for (const [p, q] of P) { const x = p[0]-mx, y = p[1]-my, u = q[0]-tx, v = q[1]-ty; xx += x*x; xy += x*y; yy += y*y; ax += u*x; ay += u*y; bx += v*x; by += v*y; }
    const D = xx*yy - xy*xy, a = (ax*yy - ay*xy) / D, b = (ay*xx - ax*xy) / D, c = (bx*yy - by*xy) / D, d = (by*xx - bx*xy) / D;
    return A.map(s => s.map(([x, y]) => [tx + a*(x-mx) + b*(y-my), ty + c*(x-mx) + d*(y-my)]));
  }
  const score = (A, B) => { const f = fit(A, B), g = fit(level(A, B, f.to), B); return g.avg < f.avg ? g : f; };
  // 続けて書いた線：となり合う画をつないで画数をそろえる。long を short の本数まで減らす
  function join(long, short, flip) {
    let L = long.map((s, i) => ({s, r: resample(s), id: [i], w: len(s)})); const S = short.map(s => resample(s));
    const part = (T) => { const A = T.map(t => t.r), c = S.map(a => A.map(b => sim(a, b))); // 本数がちがうときは、余りを0として割り当てる
      const n = A.length; while (c.length < n) c.push(Array(n).fill(0)); return assign(c).slice(0, S.length).reduce((t, j, i) => t + c[i][j], 0); };
    while (L.length > short.length) {
      let best = null;
      for (let i = 0; i + 1 < L.length; i++) {
        const s = [...L[i].s, ...L[i+1].s], T = [...L.slice(0, i), {s, r: resample(s), id: [...L[i].id, ...L[i+1].id], w: L[i].w + L[i+1].w}, ...L.slice(i + 2)], v = part(T);
        if (!best || v < best.v) best = {v, T};
      }
      L = best.T;
    }
    return L;
  }
  const gap = (a, b) => Math.hypot(a.at(-1)[0] - b[0][0], a.at(-1)[1] - b[0][1]);
  // 見本の画 a の各点から、書いた線 b までの平均の近さ
  const apart = (a, b) => { const p = resample(b, 40); return a.reduce((t, q) => t + Math.min(...p.map(x => Math.hypot(x[0]-q[0], x[1]-q[1]))), 0) / a.length; };
  const prep = m => m.n12 ??= norm(m).map(s => resample(s));
  const LIM = window.JUDGE = {avg: 13, max: 34, rival: 1, javg: 12, jmax: 26, cover: .7, apart: 9};
  // others(n)：画数が n の字の見本。めざす字より近い字があれば、別の字を書いたとみなす
  const byStroke = (ink, model, others) => {
    if (!ink.length) return {r: 'blank'};
    const m = model.length; let I = ink;
    if (I.length > m) { const J = I.filter(s => len(s) >= 2.5); if (J.length >= m) I = J; } // ペン先がふれただけの点
    const n = I.length, cnt = {r: 'count', n: ink.length, m};
    if (n < m - Math.max(1, Math.round(m * .34)) || n > m + 2) return cnt;
    const nI = norm(I), A = nI.map(s => resample(s)); let f, lim = [LIM.avg, LIM.max];
    if (n === m) f = score(A, prep(model));
    else {
      const nM = norm(model); lim = [LIM.javg, LIM.jmax];
      if (n < m) {
        const J = join(nM, nI); f = score(A, J.map(t => t.r));
        // つないだ画の長さが足りなければ、続け書きではなく画がぬけている
        if (f.to.some((j, i) => J[j].id.length > 1 && (len(nI[i]) < J[j].w * LIM.cover || J[j].id.some(q => apart(resample(nM[q]), nI[i]) > LIM.apart)))) return cnt;
      } else { const J = join(nI, nM); if (J.some(t => t.id.some((q, i) => i && gap(nI[q-1], nI[q]) > 9))) return cnt; f = score(J.map(t => t.r), prep(model)); }
    }
    const near = f.avg <= lim[0] && f.max <= lim[1];
    // 本数がちがうときは、線全体の形でも、めざす字がいちばん近いかをたしかめる
    if (near && n !== m) { const C = cloud(ink), w = cd(C, model.cl ??= cloud(model)); if ([...others(n), ...others(m)].some(o => o !== model && cd(C, o.cl ??= cloud(o)) < w * .85)) return cnt; }
    if (near && !others(n).some(o => o !== model && score(A, prep(o)).avg < f.avg * LIM.rival)) return {r: 'ok', avg: f.avg, max: f.max, bad: [], joined: n !== m};
    if (n !== m) return cnt;
    return {r: 'shape', avg: f.avg, max: f.max, bad: near ? [] : f.k.map((v, i) => v > 20 ? i : -1).filter(i => i >= 0)};
  };
  // 画数は合否に使わない。1画ごとの形で合わなければ、字全体の形でくらべ、めざす字がいちばん近ければ○
  // all：1〜6年の全部の見本
  window.judgeKanji = (ink, model, others, all) => {
    const f = byStroke(ink, model, others); if (f.r === 'ok' || f.r === 'blank') return f;
    const C = cloud(ink), w = cs(C, cl2(model)), no = {r: 'shape', d: w, bad: f.bad || []};
    if (w > FAR) return no;
    const [part, long, over] = cover(ink, model);
    // 短いのに見本から遠い部分がある＝線がぬけている／見本にない線がある
    if (long < .8 || part > (long >= .97 ? 18 : 12) || over > 18) return no;
    if (ink.length > model.length && (over > 9 || long > 1.08)) return no;
    for (const o of all) if (o !== model && cs(C, cl2(o), w) < w * .93) return no;
    return {r: 'ok', d: w, bad: []};
  };
  // どこかの部分がまるごとぬけていないか：見本の画ごとの、書いた線までの遠さの最大と、線の長さの合計の比
  function cover(ink, model) {
    const C = cloud(ink), nI = norm(ink), nM = norm(model); let part = 0;
    for (const m of nM) { const p = resample(m, 8), q = p.map((x, j) => { const a = p[Math.max(0, j-1)], b = p[Math.min(7, j+1)], d = Math.hypot(b[0]-a[0], b[1]-a[1]) || 1; return [...x, (b[0]-a[0])/d, (b[1]-a[1])/d]; }); part = Math.max(part, near(q, C)); }
    const L = x => x.reduce((t, s) => t + len(s), 0); const F = cl2(model).full; let over = 0;
    for (const m of nI) { const p = resample(m, 8), q = p.map((x, j) => { const a = p[Math.max(0, j-1)], b = p[Math.min(7, j+1)], d = Math.hypot(b[0]-a[0], b[1]-a[1]) || 1; return [...x, (b[0]-a[0])/d, (b[1]-a[1])/d]; }); over = Math.max(over, near(q, F)); }
    return [part, L(nI) / L(nM), over];
  }
  // 書いた線 A と見本 B の遠さ。続け書きのつなぎの線で損をしないよう、画と画のあいだのつなぎも見本に足してくらべる
  const CAP = 99;
  const nearC = (A, B, lim) => { let t = 0; for (const a of A) { let m = CAP; for (const b of B) { const v = Math.hypot(a[0]-b[0], a[1]-b[1]); if (v < m) m = Math.min(m, v + 14 * (1 - Math.abs(a[2]*b[2] + a[3]*b[3]))); } if ((t += m) > lim) return 1e9; } return t / A.length; };
  const cl2 = m => { if (m.cl2) return m.cl2; const B = cloud(m), n = norm(m); B.full = B.slice();
    for (let i = 1; i < n.length; i++) { const a = n[i-1].at(-1), b = n[i][0], d = Math.hypot(b[0]-a[0], b[1]-a[1]), k = Math.round(d / 7); for (let j = 1; j < k; j++) B.full.push([a[0]+(b[0]-a[0])*j/k, a[1]+(b[1]-a[1])*j/k, (b[0]-a[0])/d, (b[1]-a[1])/d]); }
    return m.cl2 = B; };
  const cs = (A, B, w = 1e6) => { const y = near(B, A), x = y > w * 2 ? 1e9 : nearC(A, B.full, w * 2 * A.length); return (x + y) / 2; };
  const FAR = 16;
  // ひらがな：続け書きで画数が変わるので、線全体の点の集まりでくらべる
  function cloud(ss) {
    const M = 48, n = norm(ss), L = n.map(len), T = L.reduce((a, b) => a + b, 0) || 1, out = [];
    n.forEach((s, i) => { const k = Math.max(2, Math.round(M * L[i] / T)), p = resample(s, k); p.forEach((q, j) => { const a = p[Math.max(0, j-1)], b = p[Math.min(k-1, j+1)], d = Math.hypot(b[0]-a[0], b[1]-a[1]) || 1; out.push([q[0], q[1], (b[0]-a[0])/d, (b[1]-a[1])/d]); }); });
    return out;
  }
  const near = (A, B) => { let t = 0; for (const a of A) { let m = 1e9; for (const b of B) m = Math.min(m, Math.hypot(a[0]-b[0], a[1]-b[1]) + 14 * (1 - Math.abs(a[2]*b[2] + a[3]*b[3]))); t += m; } return t / A.length; };
  const cd = (A, B) => { const x = near(A, B), y = near(B, A); return (x + y) / 2 + Math.max(x, y) / 2; };
  // table: {かな: 筆画}
  window.readKana = (ink, table) => { const A = cloud(ink); return Object.keys(table).map(c => ({c, d: cd(A, table[c].cl ??= cloud(table[c]))})).sort((a, b) => a.d - b.d); };
  // 線全体の形か、1画ごとの形のどちらかで、めざす字が（ほぼ）いちばん近ければよい
  window.judgeKana = (ink, want, table) => {
    const r = readKana(ink, table), w = r.find(x => x.c === want), W = table[want]; let ok = w.d < KL[0] && w.d <= r[0].d * KL[1];
    if (!ok && ink.length === W.length && w.d < KL[2]) { const A = norm(ink).map(s => resample(s)), f = score(A, prep(W)); ok = f.avg < 13 && f.max < 26 && !Object.values(table).some(o => o !== W && o.length === W.length && score(A, prep(o)).avg < f.avg); }
    return {ok, got: r[0].c, d: w.d};
  };
  const KL = [32, 1.15, 36];

})();
