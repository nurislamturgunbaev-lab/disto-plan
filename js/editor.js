/* Редактор линий «как в AutoCAD»: выбор, ручки, поворот, длина, разбить, вставить, выступ,
   удалить, рамка, перенести, копировать, повернуть, зеркало, обрезать, удлинить, сопряжение, подобие.
   Правила «локально»: меняется только выбранная стена, соседние подстраиваются, комната остаётся замкнутой. */
let A; // доступ к программе (app.js)
const E = { sel: [], cmd: null, anchor: 'start', drag: null, frame: null, hover: null, dyn: null, last: null, mirrorKeep: true, offsetD: 0.2, inward: true };

/* ---------- геометрия ---------- */
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
const mul = (a, s) => [a[0] * s, a[1] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const crs = (a, b) => a[0] * b[1] - a[1] * b[0];
const len = (a) => Math.hypot(a[0], a[1]);
const unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l]; };
const rot = (a, deg) => { const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r); return [a[0] * c - a[1] * s, a[0] * s + a[1] * c]; };
const angDeg = (a) => (Math.atan2(a[1], a[0]) * 180) / Math.PI;
const normA = (d) => { while (d > 180) d -= 360; while (d <= -180) d += 360; return d; };
/** пересечение прямых p+d·t и q+e·s; null — параллельны */
function inter(p, d, q, e) {
  const den = crs(d, e);
  if (Math.abs(den) < 1e-3 * len(d) * len(e)) return null;
  const t = crs(sub(q, p), e) / den;
  return [p[0] + d[0] * t, p[1] + d[1] * t];
}
/** пересечение отрезков: параметры t (на первом) и s (на втором) */
function segInter(a, b, c, d) {
  const r = sub(b, a), s = sub(d, c), den = crs(r, s);
  if (Math.abs(den) < 1e-12) return null;
  const t = crs(sub(c, a), s) / den, u = crs(sub(c, a), r) / den;
  return { t, u, p: add(a, mul(r, t)) };
}
const projT = (p, a, b) => { const d = sub(b, a), L2 = dot(d, d) || 1; return dot(sub(p, a), d) / L2; };
function pointInPoly(p, V) {
  let c = false;
  for (let i = 0, j = V.length - 1; i < V.length; j = i++) {
    if ((V[i][1] > p[1]) !== (V[j][1] > p[1]) && p[0] < ((V[j][0] - V[i][0]) * (p[1] - V[i][1])) / (V[j][1] - V[i][1]) + V[i][0]) c = !c;
  }
  return c;
}
const area = (V) => { let s = 0; for (let i = 0; i < V.length; i++) s += crs(V[i], V[(i + 1) % V.length]); return s / 2; };

/* ---------- комната как многоугольник ---------- */
function poly(it) {
  const P = [];
  for (let i = 0; i + 1 < it.pts.length; i += 2) P.push([it.pts[i], it.pts[i + 1]]);
  let V = P;
  if (it.dirs) V = it.closed ? P.slice(0, it.dirs.length) : P.slice(0, it.dirs.length + 1);
  const W = it.dirs ? it.dirs.length : it.closed ? V.length : V.length - 1;
  const L = [];
  for (let k = 0; k < W; k++) L.push(it.dirs ? { dir: it.dirs[k], lens: it.lens[k], dlens: it.dlens?.[k], design: it.designs?.[k], src: k } : { src: k });
  return { V: V.map((p) => p.slice()), L, closed: !!it.closed };
}
const cloneP = (P) => ({ V: P.V.map((p) => p.slice()), L: P.L.map((l) => ({ ...l })), closed: P.closed });
const wcount = (P) => (P.closed ? P.V.length : P.V.length - 1);
const vi = (P, j) => (P.closed ? ((j % P.V.length) + P.V.length) % P.V.length : j);
const hasW = (P, k) => (P.closed ? P.V.length >= 2 : k >= 0 && k < P.V.length - 1);
const wk = (P, k) => (P.closed ? ((k % P.V.length) + P.V.length) % P.V.length : k);
const wp = (P, k) => [P.V[vi(P, k)], P.V[vi(P, k + 1)]];
const dirv = (P, k) => sub(wp(P, k)[1], wp(P, k)[0]);
function dirty(P, k) { if (hasW(P, k)) P.L[wk(P, k)].dirty = true; }
function moveV(P, j, pt) {
  const i = vi(P, j); if (i == null || i < 0 || i >= P.V.length) return;
  P.V[i][0] = pt[0]; P.V[i][1] = pt[1]; // на месте — чтобы начало комнаты не терялось
  dirty(P, i - 1); dirty(P, i);
}
/** записать многоугольник обратно; длины стен, что не изменились, — остаются замеренными */
function commit(it, P) {
  const u = A.unitM(), W = wcount(P);
  if (it.dirs) {
    const dirs = [], lens = [], dlens = [];
    for (let k = 0; k < W; k++) {
      const l = P.L[k] || { dirty: true }, [a, b] = wp(P, k);
      if (!l.dirty && l.dir != null && l.set == null) { dirs.push(l.dir); lens.push(l.lens ?? null); dlens.push(l.dlens ?? len(sub(b, a)) * u); continue; }
      const Lm = len(sub(b, a)) * u;
      dirs.push(angDeg(sub(b, a)));
      lens.push(l.set != null ? l.set : l.lens != null && Math.abs(l.lens - Lm) < 0.002 ? l.lens : null);
      dlens.push(Lm);
    }
    it.start = P.V[0].slice(); it.dirs = dirs; it.lens = lens; it.dlens = dlens; it.closed = P.closed;
    if (it.designs || P.L.some((l) => l.design != null)) it.designs = P.L.map((l) => l.design ?? null);
    A.rebuildSketch(it);
  } else { it.pts = P.V.flat(); it.closed = P.closed; }
  // двери/окна идут за своей стеной
  const map = new Map();
  P.L.forEach((l, k) => { if (l.src != null && !map.has(l.src)) map.set(l.src, k); });
  for (const o of A.S.items.filter((i) => i.kind === 'open' && i.key?.startsWith(`sk:${it.id}:`))) {
    const k = +o.key.split(':')[2], nk = map.get(k);
    if (nk == null) A.S.items.splice(A.S.items.indexOf(o), 1); else o.key = `sk:${it.id}:${nk}`;
  }
  P.L.forEach((l, k) => { l.src = k; l.dirty = false; delete l.set; l.dir = it.dirs ? it.dirs[k] : undefined; if (it.dirs) { l.lens = it.lens[k]; l.dlens = it.dlens[k]; } });
}

/* ---------- операции «локально» ---------- */
/** длина стены k; якорь — начало или конец; соседняя стена сдвигается параллельно */
function opLen(P, k, Lw, anchor, measured) {
  const u = A.unitM(), [a, b] = wp(P, k), d = unit(sub(b, a)), L = Lw / u, W = wcount(P);
  if (anchor !== 'end') {
    const nb = add(a, mul(d, L));
    if (hasW(P, k + 1) && hasW(P, k + 2) && W >= 4 && wk(P, k + 2) !== wk(P, k)) {
      const [n0, n1] = wp(P, k + 1), [m0, m1] = wp(P, k + 2);
      const X = inter(nb, sub(n1, n0), m0, sub(m1, m0));
      if (X) moveV(P, k + 2, X);
    }
    moveV(P, k + 1, nb);
  } else {
    const na = sub(b, mul(d, L));
    if (hasW(P, k - 1) && hasW(P, k - 2) && W >= 4 && wk(P, k - 2) !== wk(P, k)) {
      const [p0, p1] = wp(P, k - 1), [q0, q1] = wp(P, k - 2);
      const X = inter(na, sub(p1, p0), q0, sub(q1, q0));
      if (X) moveV(P, k - 1, X);
    }
    moveV(P, k, na);
  }
  if (measured) P.L[wk(P, k)].set = Lw;
}
/** повернуть стену k на deg вокруг якоря; следующая (или предыдущая) стена соединяется */
function opRot(P, k, deg, anchor) {
  const [a, b] = wp(P, k);
  if (anchor !== 'end') moveV(P, k + 1, add(a, rot(sub(b, a), deg)));
  else moveV(P, k, add(b, rot(sub(a, b), deg)));
  const l = P.L[wk(P, k)]; if (l.lens != null) l.set = l.lens; // длина та же — замер остаётся
}
/** налево ↔ направо: зеркально относительно предыдущей стены */
function opFlip(P, k, anchor) {
  const ref = hasW(P, k - 1) ? dirv(P, k - 1) : hasW(P, k + 1) ? dirv(P, k + 1) : null;
  if (!ref) return false;
  const t = normA(angDeg(dirv(P, k)) - angDeg(ref));
  opRot(P, k, -2 * t, anchor);
  return true;
}
/** сдвинуть стену параллельно; соседи удлиняются/укорачиваются */
function opOffsetWall(P, k, delta) {
  const [a, b] = wp(P, k), d = sub(b, a);
  const a2 = add(a, delta), b2 = add(b, delta);
  let A2 = a2, B2 = b2;
  if (hasW(P, k - 1) && wk(P, k - 1) !== wk(P, k)) { const [p0, p1] = wp(P, k - 1); A2 = inter(p0, sub(p1, p0), a2, d) || a2; }
  if (hasW(P, k + 1) && wk(P, k + 1) !== wk(P, k)) { const [n0, n1] = wp(P, k + 1); B2 = inter(a2, d, n0, sub(n1, n0)) || b2; }
  moveV(P, k, A2); moveV(P, k + 1, B2);
  const l = P.L[wk(P, k)]; if (l.lens != null && Math.abs(len(sub(B2, A2)) - len(d)) * A.unitM() < 0.002) l.set = l.lens;
}
function opSplit(P, k, t) {
  const [a, b] = wp(P, k), q = add(a, mul(sub(b, a), t)), kk = wk(P, k), l = P.L[kk];
  const l1 = { ...l, dirty: true, src: l.src, design: undefined }, l2 = { ...l, dirty: true, src: undefined, design: undefined };
  if (l.lens != null) { l1.set = Math.round(l.lens * t * 1000) / 1000; l2.set = Math.round((l.lens - l1.set) * 1000) / 1000; }
  P.V.splice(kk + 1, 0, q);
  P.L.splice(kk, 1, l1, l2);
  return kk + 1;
}
/** новая стена после стены k: направление (абс., °) и длина; дальше всё «растягивается» */
function opInsert(P, k, dirDeg, Lw, measured) {
  const kk = wk(P, k), j = kk + 1, base = P.V[vi(P, j)], L = Lw / A.unitM();
  const Q = add(base, mul([Math.cos((dirDeg * Math.PI) / 180), Math.sin((dirDeg * Math.PI) / 180)], L));
  const lastOpen = !P.closed && kk === wcount(P) - 1;
  const nextDir = !lastOpen && hasW(P, kk + 1) ? dirv(P, kk + 1) : null;
  const after = !lastOpen && hasW(P, kk + 2) && wcount(P) >= 3 ? wp(P, kk + 2) : null;
  P.V.splice(j + 1, 0, Q);
  P.L.splice(kk + 1, 0, { dirty: true, set: measured ? Lw : undefined });
  if (lastOpen) return kk + 1;
  // бывшая следующая стена теперь начинается в Q, направление сохраняем
  dirty(P, kk + 2);
  if (nextDir && after) {
    const X = inter(Q, nextDir, after[0], sub(after[1], after[0]));
    if (X && wcount(P) >= 5) moveV(P, kk + 3, X);
  }
  return kk + 1;
}
/** выступ/ниша на стене k: отступ s от начала, ширина w, глубина d (м); inward — в комнату */
function opBump(P, k, s, w, d, inward) {
  const u = A.unitM(), kk = wk(P, k), [a, b] = wp(P, k), dir = unit(sub(b, a));
  const Lw = len(sub(b, a)) * u;
  if (s < 0 || w <= 0 || s + w > Lw + 1e-6) return false;
  let n = [-dir[1], dir[0]]; // слева
  if (P.closed) { const ccw = area(P.V) > 0; if (ccw !== inward) n = mul(n, -1); } else if (!inward) n = mul(n, -1);
  const p1 = add(a, mul(dir, s / u)), p2 = add(p1, mul(n, d / u)), p4 = add(a, mul(dir, (s + w) / u)), p3 = add(p4, mul(n, d / u));
  const l = P.L[kk], rest = (l.lens ?? Lw) - s - w;
  P.V.splice(kk + 1, 0, p1, p2, p3, p4);
  P.L.splice(kk, 1, { dirty: true, set: s, src: l.src }, { dirty: true, set: d }, { dirty: true, set: w }, { dirty: true, set: d }, { dirty: true, set: Math.round(rest * 1000) / 1000 });
  if (s < 1e-4) { P.V.splice(kk + 1, 1); P.L.splice(kk, 1); P.L[kk].src = l.src; }
  return true;
}
/** удалить стену: соседи сходятся в угол */
function opDelete(P, k) {
  const W = wcount(P), kk = wk(P, k);
  if (P.closed && W <= 3) return false;
  if (!P.closed) {
    if (W <= 1) return false;
    if (kk === 0) { P.V.splice(0, 1); P.L.splice(0, 1); return true; }
    if (kk === W - 1) { P.V.splice(W, 1); P.L.splice(W - 1, 1); return true; }
  }
  const [p0, p1] = wp(P, k - 1), [n0, n1] = wp(P, k + 1);
  const X = inter(p0, sub(p1, p0), n0, sub(n1, n0));
  const span = len(sub(n1, p0)) + len(sub(p1, p0)) + len(sub(n1, n0));
  const i1 = vi(P, kk), i2 = vi(P, kk + 1);
  if (X && len(sub(X, p1)) < span * 2) {
    P.V[i1][0] = X[0]; P.V[i1][1] = X[1]; dirty(P, kk - 1); dirty(P, kk + 1);
    P.V.splice(i2, 1); P.L.splice(kk, 1);
  } else {
    P.V.splice(i2, 1); P.L.splice(kk, 1); dirty(P, kk);
  }
  return true;
}

/** замкнутая комната: временно «повернуть» список так, чтобы стена k была 2-й (без перехода через начало) */
function rotP(P, r) { P.V = P.V.slice(r).concat(P.V.slice(0, r)); P.L = P.L.slice(r).concat(P.L.slice(0, r)); }
function withRot(P, k, fn) {
  if (!P.closed || P.V.length < 3) return fn(P, k);
  const n = P.V.length, r = (((k - 2) % n) + n) % n, v0 = P.V[0];
  rotP(P, r);
  let res = fn(P, 2);
  const i = P.V.indexOf(v0);
  if (i > 0) { rotP(P, i); if (typeof res === 'number') res = (((res - i) % P.V.length) + P.V.length) % P.V.length; }
  // новая стена встала первой (между последней и первой) — пусть будет последней: номера остальных стен не сдвигаются
  if (typeof res === 'number' && res === 0 && i >= 0 && P.L.length > n) { rotP(P, 1); res = P.V.length - 1; }
  return res;
}

/* ---------- «только эта стена»: отсоединить ---------- */
/** разбить комнату/линию на открытые части; parts: [{V, L}]; want — индекс части, где наша стена; возвращает её item */
function splitParts(it, parts, want) {
  parts = parts.map((q, i) => ({ ...q, i })).filter((q) => q.V.length >= 2);
  if (!parts.length) { A.S.items = A.S.items.filter((x) => x !== it); return null; }
  const keepIdx = parts.findIndex((q) => q.i === want) >= 0 ? want : parts[0].i;
  let res = null;
  for (const q of parts) {
    if (q.i === keepIdx) continue;
    const nb = { id: A.uid(), kind: 'sketch', start: q.V[0].slice(), block: it.block, floor: it.floor, t: Date.now(), closed: false, noDims: it.noDims };
    if (it.dirs) { nb.dirs = []; nb.lens = []; nb.dlens = []; }
    const srcs = new Set(q.L.map((l) => l.src).filter((x) => x != null));
    for (const o of A.S.items) if (o.kind === 'open' && o.key?.startsWith(`sk:${it.id}:`) && srcs.has(+o.key.split(':')[2])) o.key = `sk:${nb.id}:${o.key.split(':')[2]}`;
    commit(nb, { V: q.V, L: q.L, closed: false });
    A.S.items.push(nb);
    if (q.i === want) res = nb;
  }
  const kq = parts.find((q) => q.i === keepIdx);
  commit(it, { V: kq.V, L: kq.L, closed: false });
  if (keepIdx === want) res = it;
  return res;
}
/** освободить конец стены k (mode 'a' / 'b') или всю стену ('m'): соседи больше не тянутся */
function detach(it, k, mode) {
  const P = poly(it), n = P.V.length, W = wcount(P);
  if (mode === 'm') {
    const w1 = { V: [P.V[vi(P, k)].slice(), P.V[vi(P, k + 1)].slice()], L: [{ ...P.L[k], dirty: false }] };
    if (P.closed) {
      const V = [], L = [];
      for (let j = 1; j <= n; j++) V.push(P.V[(k + j) % n]);
      for (let j = 1; j <= n - 1; j++) L.push(P.L[(k + j) % n]);
      const it2 = splitParts(it, [{ V, L }, w1], 1);
      return { it: it2, k: 0 };
    }
    const it2 = splitParts(it, [{ V: P.V.slice(0, k + 1), L: P.L.slice(0, k) }, w1, { V: P.V.slice(k + 1), L: P.L.slice(k + 1, W) }], 1);
    return { it: it2, k: 0 };
  }
  const j = mode === 'a' ? k : k + 1;
  if (P.closed) {
    const jj = j % n;
    const V = P.V.slice(jj).concat(P.V.slice(0, jj)); V.push(P.V[jj].slice());
    const L = P.L.slice(jj).concat(P.L.slice(0, jj));
    commit(it, { V, L, closed: false });
    return { it, k: (((k - jj) % n) + n) % n };
  }
  if (j === 0 || j === n - 1) return { it, k };
  const it2 = splitParts(it, [{ V: P.V.slice(0, j + 1), L: P.L.slice(0, j) }, { V: [P.V[j].slice()].concat(P.V.slice(j + 1)), L: P.L.slice(j, W) }], mode === 'b' ? 0 : 1);
  return { it: it2, k: mode === 'b' ? k : k - j };
}

/* ---------- врезать линию в комнату: от стены до стены, лишнее убрать ---------- */
/** стены замкнутых комнат рядом с точкой экрана: комната → ближайшая её стена */
function roomWallsAt(sx, sy, tol) {
  const m = new Map();
  const consider = (room, r, a, b) => {
    const pa = A.w2s(a[0], a[1]), pb = A.w2s(b[0], b[1]);
    const d = A.distSeg(sx, sy, pa.x, pa.y, pb.x, pb.y);
    if (d < tol && !(m.get(room)?.d <= d)) m.set(room, { r, a, b, room, d });
  };
  for (const it of items()) if (it.kind === 'sketch' && it.closed && it.pts?.length >= 6) { const P = poly(it); for (let k = 0; k < wcount(P); k++) { const [a, b] = wp(P, k); consider('sk:' + it.id, { t: 'sk', id: it.id, k }, a, b); } }
  if (A.hasDrawing()) for (const rm of A.wallsOf().rooms) if (rm.closed) for (const q of rm.segs) consider('dw:' + rm.no, { t: 'dw', key: q.key }, [q.ax, q.ay], [q.bx, q.by]);
  return m;
}
/** стены у начала и конца линии; если есть комната, общая для обоих концов, — берём её (стены соседних комнат идут рядом) */
function endWalls(p0, p1, tol = 34) {
  const m0 = roomWallsAt(p0.x, p0.y, tol), m1 = roomWallsAt(p1.x, p1.y, tol);
  let best = null, bd = Infinity;
  for (const [room, w] of m0) { const u = m1.get(room); if (u && w.d + u.d < bd) { bd = w.d + u.d; best = [w, u]; } }
  const near = (m) => [...m.values()].sort((x, y) => x.d - y.d)[0] || null;
  return best || [near(m0), near(m1)];
}
/** углы комнат рядом с точкой экрана, ближние — первыми; own — только этой комнаты */
function cornersAt(sx, sy, tol, own) {
  if (!A.S.settings.snap) return []; // «ПРИВ» выключена
  const out = [];
  const consider = (room, q) => {
    if (own && room !== own) return;
    const c = A.w2s(q[0], q[1]), d = Math.hypot(c.x - sx, c.y - sy);
    if (d <= tol) out.push({ q: q.slice(), d, room });
  };
  for (const it of items()) if (it.kind === 'sketch' && it.pts?.length >= 4) for (const q of poly(it).V) consider('sk:' + it.id, q);
  if (A.hasDrawing()) for (const rm of A.wallsOf().rooms) for (const q of rm.segs) { consider('dw:' + rm.no, [q.ax, q.ay]); if (!rm.closed) consider('dw:' + rm.no, [q.bx, q.by]); }
  return out.sort((x, y) => x.d - y.d);
}
const CORNER_PX = 24; // как близко к углу палец «прилипает»
/** положение точки на контуре: стена и доля */
function locate(P, pt) {
  let best = null, bd = Infinity;
  for (let k = 0; k < wcount(P); k++) {
    const [a, b] = wp(P, k), t = Math.max(0, Math.min(1, projT(pt, a, b))), q = add(a, mul(sub(b, a), t)), d = len(sub(q, pt));
    if (d < bd) { bd = d; best = { k, t, q }; }
  }
  return best;
}
function arcLen(P, A0, B0) { // вперёд по контуру от A до B
  const n = P.V.length, L = (k) => len(dirv(P, k));
  if (A0.k === B0.k && B0.t >= A0.t) return (B0.t - A0.t) * L(A0.k);
  let s = (1 - A0.t) * L(A0.k);
  for (let k = (A0.k + 1) % n; k !== B0.k; k = (k + 1) % n) s += L(k);
  return s + B0.t * L(B0.k);
}
/** кусок контура вперёд от A0 до B0: точки между ними и стены (нетронутые стены сохраняют замер) */
function keepArc(P, A0, B0) {
  const n = P.V.length, V = [], L = [], whole0 = A0.t < 1e-6, whole1 = B0.t > 1 - 1e-6;
  const part = (k, whole) => (whole ? P.L[k] : { dirty: true, src: k });
  if (A0.k === B0.k && B0.t >= A0.t) return { V, L: [part(A0.k, whole0 && whole1)] };
  L.push(part(A0.k, whole0));
  for (let k = (A0.k + 1) % n; ; k = (k + 1) % n) {
    V.push(P.V[k].slice());
    if (k === B0.k) break;
    L.push(P.L[k]);
  }
  L.push(part(B0.k, whole1));
  return { V, L };
}
/** вставить путь path (мировые точки от стены до стены) в замкнутую комнату; убрать короткую часть контура (flip — другую) */
function spliceRoom(it, path, flip, meas) {
  const P = poly(it);
  const A0 = locate(P, path[0]), B0 = locate(P, path[path.length - 1]);
  const inner = path.slice(1, -1).map((q) => q.slice());
  let removeFwd = arcLen(P, A0, B0) <= arcLen(P, B0, A0); if (flip) removeFwd = !removeFwd;
  const NEW = inner.concat([0]).map((_, i) => ({ dirty: true, set: meas?.[i] ?? undefined }));
  let V, L;
  if (removeFwd) { const K = keepArc(P, B0, A0); V = [A0.q.slice(), ...inner, B0.q.slice(), ...K.V]; L = [...NEW, ...K.L]; }
  else { const K = keepArc(P, A0, B0); V = [A0.q.slice(), ...K.V, B0.q.slice(), ...inner.reverse()]; L = [...K.L, ...NEW.reverse()]; }
  // точки, совпавшие с углами, — убрать (стена нулевой длины): точку i вместе с её стеной i → i+1
  const eps = 0.001 / A.unitM();
  for (let i = 0; i < V.length && V.length > 3;) {
    if (len(sub(V[i], V[(i + 1) % V.length])) < eps) { V.splice(i, 1); L.splice(i, 1); } else i++;
  }
  const hasOpen = (l) => l.src != null && A.S.items.some((o) => o.kind === 'open' && o.key === `sk:${it.id}:${l.src}`);
  // соседние стены на одной прямой и обе без замера — в одну стену
  for (let i = 0; V.length > 3 && i < V.length;) {
    const h = (i - 1 + V.length) % V.length, j = (i + 1) % V.length;
    const d1 = sub(V[i], V[h]), d2 = sub(V[j], V[i]);
    const free = (l) => l.set == null && (l.dirty || l.lens == null);
    if (Math.abs(crs(unit(d1), unit(d2))) < 0.01 && dot(d1, d2) > 0 && free(L[h]) && free(L[i]) && !hasOpen(L[i])) { V.splice(i, 1); L.splice(i, 1); L[(i - 1 + L.length) % L.length] = { dirty: true, src: L[h]?.src }; }
    else i++;
  }
  if (V.length !== L.length) return false;
  commit(it, { V, L, closed: true });
  return true;
}
/** готовый путь: если оба конца на стенах одной комнаты — врезать, иначе отдельная линия */
function placePath(path, meas, ends, flip) {
  const [sa, sb] = ends;
  if (sa && sb && sa.room === sb.room && path.length >= 2) {
    const ok = change(() => {
      const e = editable(sa.r); if (!e) return false;
      if (!spliceRoom(e.it, path, !!flip, meas)) return false;
      E.last = e.it.id; E.sel = [];
      E.post = { path, meas, ends, flip: !!flip };
      return true;
    }, 'Врезано в комнату, лишнее убрано · новые стены — замерьте');
    if (ok) return;
  }
  change(() => {
    const it = { id: A.uid(), kind: 'sketch', start: path[0].slice(), dirs: [], lens: [], dlens: [], block: A.S.block, floor: A.S.floor, t: Date.now(), closed: false };
    commit(it, { V: path.map((q) => q.slice()), L: path.slice(1).map((_, i) => ({ dirty: true, set: meas?.[i] ?? undefined })), closed: false });
    A.S.items.push(it); E.last = it.id; E.sel = [];
    return true;
  }, 'Линия готова');
}
/** рисунок пальцем → ровные стены (90° / 45°), концы — на стены */
function freehand(spts) {
  if (spts.length < 2) return;
  let tot = 0; for (let i = 1; i < spts.length; i++) tot += Math.hypot(spts[i].x - spts[i - 1].x, spts[i].y - spts[i - 1].y);
  if (tot < 24) return;
  const rdp = (pts, eps) => {
    if (pts.length < 3) return pts;
    const a = pts[0], b = pts[pts.length - 1]; let idx = 0, dm = 0;
    for (let i = 1; i < pts.length - 1; i++) { const d = A.distSeg(pts[i].x, pts[i].y, a.x, a.y, b.x, b.y); if (d > dm) { dm = d; idx = i; } }
    if (dm < eps) return [a, b];
    return rdp(pts.slice(0, idx + 1), eps).slice(0, -1).concat(rdp(pts.slice(idx), eps));
  };
  let [sa, sb] = endWalls(spts[0], spts[spts.length - 1]);
  // прошли через угол комнаты и увели палец дальше, не к стене, — линия заканчивается (или начинается) в этом углу
  const cutAt = (pts, room) => {
    let bi = -1, bd = CORNER_PX;
    for (let i = pts.length - 1; i > 0; i--) {
      if (Math.hypot(pts[i].x - pts[0].x, pts[i].y - pts[0].y) < CORNER_PX * 2) continue;
      const c = cornersAt(pts[i].x, pts[i].y, CORNER_PX, room)[0];
      if (c && c.d < bd) { bd = c.d; bi = i; } else if (bi >= 0 && !c) break;
    }
    return bi > 0 ? pts.slice(0, bi + 1) : null;
  };
  if (!(sa && sb && sa.room === sb.room)) {
    const q = sa && cutAt(spts, sa.room), r = !q && sb && cutAt(spts.slice().reverse(), sb.room);
    if (q) spts = q; else if (r) spts = r.reverse();
  }
  [sa, sb] = endWalls(spts[0], spts[spts.length - 1]);
  const sp = rdp(spts, 16);
  const W = sp.map((q) => { const w = A.screenToWorld(q.x, q.y); return [w.x, w.y]; });
  const ref = sa ? angDeg(sub(sa.b, sa.a)) : sb ? angDeg(sub(sb.b, sb.a)) : 0;
  const snapAng = (ang) => { const rel = normA(ang - ref), r90 = Math.round(rel / 90) * 90; return ref + (Math.abs(rel - r90) <= 22 ? r90 : Math.round(rel / 45) * 45); };
  // отрезки: направление выпрямлено, одинаковые подряд — в один
  const segs = [];
  for (let i = 1; i < W.length; i++) {
    const d = snapAng(angDeg(sub(W[i], W[i - 1]))), mid = mul(add(W[i], W[i - 1]), 0.5), l = len(sub(W[i], W[i - 1]));
    const last = segs[segs.length - 1];
    if (last && Math.abs(normA(last.d - d)) < 1) { const tl = last.l + l; last.mid = add(mul(last.mid, last.l / tl), mul(mid, l / tl)); last.l = tl; last.v = add(last.v, sub(W[i], W[i - 1])); continue; }
    segs.push({ d, mid, l, v: sub(W[i], W[i - 1]), p: sp[i - 1] }); // p — где палец повернул
  }
  const dir = (d) => [Math.cos((d * Math.PI) / 180), Math.sin((d * Math.PI) / 180)];
  const onWall = (w, p0, d) => { const X = inter(w.a, sub(w.b, w.a), p0, d); if (!X) return null; const t = Math.max(0, Math.min(1, projT(X, w.a, w.b))); return add(w.a, mul(sub(w.b, w.a), t)); };
  const proj = (w, q) => { const t = Math.max(0, Math.min(1, projT(q, w.a, w.b))); return add(w.a, mul(sub(w.b, w.a), t)); };
  // крайний отрезок идёт вдоль стены (продолжение стены) — кладём его точно на линию стены
  const along = (w, sg) => Math.abs(Math.sin(((sg.d - angDeg(sub(w.b, w.a))) * Math.PI) / 180)) < 0.2;
  if (sa && along(sa, segs[0])) { const t = projT(segs[0].mid, sa.a, sa.b); segs[0].mid = add(sa.a, mul(sub(sa.b, sa.a), t)); }
  if (sb && along(sb, segs[segs.length - 1])) { const g = segs[segs.length - 1], t = projT(g.mid, sb.a, sb.b); g.mid = add(sb.a, mul(sub(sb.b, sb.a), t)); }
  const build = () => {
    const N = segs.length, ls = segs[N - 1], path = [];
    path.push((sa && (onWall(sa, segs[0].mid, dir(segs[0].d)) || proj(sa, W[0]))) || W[0]);
    for (let i = 1; i < N; i++) path.push(inter(segs[i - 1].mid, dir(segs[i - 1].d), segs[i].mid, dir(segs[i].d)) || segs[i].mid);
    path.push((sb && (onWall(sb, ls.mid, dir(ls.d)) || proj(sb, W[W.length - 1]))) || W[W.length - 1]);
    return path;
  };
  let path = build();
  // привязка к углам: повороты и концы рядом с углом комнаты встают точно в угол, стены проходят через него
  const own = sa && sb && sa.room === sb.room ? sa.room : null, last = path.length - 1;
  const cand = path.map((q, i) => {
    const s = A.w2s(q[0], q[1]), end = i === 0 ? sa : i === last ? sb : null;
    if (i === 0 || i === last) { // конец: сначала — где был палец, потом — куда пришла выпрямленная стена
      const f = i === 0 ? spts[0] : spts[spts.length - 1], l = cornersAt(f.x, f.y, CORNER_PX, end?.room);
      return l.length ? l : cornersAt(s.x, s.y, CORNER_PX, end?.room);
    }
    const t = segs[i].p, mine = own ? cornersAt(t.x, t.y, CORNER_PX, own) : [];
    return mine.length ? mine : cornersAt(t.x, t.y, 10); // чужие углы — только если попали почти точно
  });
  const C = cand.map((l) => l[0]?.q || null);
  segs.forEach((g, i) => {
    const dev = (a, b) => Math.abs(normA(angDeg(sub(b, a)) - g.d));
    if (C[i] && C[i + 1]) {
      if (len(sub(C[i + 1], C[i])) * A.unitM() < 0.001) return;
      if (dev(C[i], C[i + 1]) > 0.5) { const alt = cand[i + 1].find((c) => dev(C[i], c.q) <= 0.5); if (alt) C[i + 1] = alt.q; } // из соседних углов — тот, до которого стена ровная
      g.mid = C[i]; g.d = angDeg(sub(C[i + 1], C[i]));
    } else if (C[i] || C[i + 1]) {
      g.mid = C[i] || C[i + 1];
      // наискось к углу: угол наклона — как нарисовано, а не ровно 45°
      const raw = angDeg(g.v), skew = Math.abs(((((g.d - ref) % 90) + 90) % 90) - 45) < 1;
      if (skew && Math.abs(normA(raw - g.d)) > 8) g.d = raw;
    }
    else if (own) { // стена прошла через угол серединой
      const a = A.w2s(path[i][0], path[i][1]), b = A.w2s(path[i + 1][0], path[i + 1][1]), m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, half = Math.hypot(b.x - a.x, b.y - a.y) / 2;
      let bd = 14, hit = null;
      for (const c of cornersAt(m.x, m.y, half, own)) { const q = A.w2s(c.q[0], c.q[1]), d = A.distSeg(q.x, q.y, a.x, a.y, b.x, b.y); if (d < bd) { bd = d; hit = c.q; } }
      if (hit) g.mid = hit;
    }
  });
  path = build().map((q, i) => (C[i] ? C[i].slice() : q));
  path = path.filter((q, i) => i === 0 || len(sub(q, path[i - 1])) * A.unitM() >= 0.001);
  if (path.length < 2) { A.toast('Слишком коротко — нарисуйте от стены до стены', true); return; }
  placePath(path, null, [sa, sb]);
}

/* ---------- выбор ---------- */
const items = () => A.curItems();
const byId = (id) => A.S.items.find((i) => i.id === id);
function refWall(r) {
  if (r.t === 'sk') { const it = byId(r.id); if (!it || !it.pts) return null; const P = poly(it); if (!hasW(P, r.k) || r.k >= wcount(P)) return null; const [a, b] = wp(P, r.k); return { a, b, it, P }; }
  if (r.t === 'dw') { const s = A.wallsOf().byKey.get(r.key); return s ? { a: [s.ax, s.ay], b: [s.bx, s.by], s } : null; }
  if (r.t === 'ln') { const it = byId(r.id); return it ? { a: [it.x, it.y], b: [it.x2, it.y2], it } : null; }
  return null;
}
const sameRef = (x, y) => x.t === y.t && x.id === y.id && x.k === y.k && x.key === y.key;
function pickAt(sx, sy, tol = 22) {
  let best = null, bd = tol;
  const consider = (r, a, b) => {
    const pa = A.w2s(a[0], a[1]), pb = A.w2s(b[0], b[1]);
    const d = A.distSeg(sx, sy, pa.x, pa.y, pb.x, pb.y);
    if (d < bd) { bd = d; best = r; }
  };
  for (const it of items()) {
    if (it.kind === 'sketch' && it.pts?.length >= 4) { const P = poly(it); for (let k = 0; k < wcount(P); k++) { const [a, b] = wp(P, k); consider({ t: 'sk', id: it.id, k }, a, b); } }
    else if (it.kind === 'line') consider({ t: 'ln', id: it.id }, [it.x, it.y], [it.x2, it.y2]);
  }
  if (!best && A.hasDrawing()) { const s = A.pickSeg(sx, sy) || A.pickRoomWall(sx, sy); if (s) best = { t: 'dw', key: s.key }; }
  return best;
}
/** стена чертежа → своя редактируемая комната (замеры, двери и окна переносятся) */
function convertRoom(key) {
  const S = A.S, W = A.wallsOf(), sg = W.byKey.get(key); if (!sg) return null;
  const room = W.rooms.find((r) => r.no === sg.room); if (!room) return null;
  const sp = A.roomAsBuilt(room).segPts, m = A.floorSegMap(), u = A.unitM();
  const it = { id: A.uid(), kind: 'sketch', start: [sp[0].sx, sp[0].sy], dirs: [], lens: [], dlens: [], designs: [], block: S.block, floor: S.floor, t: Date.now(), replaces: room.pi, roomNo: room.no, closed: !!room.closed };
  const keyIdx = new Map();
  sp.forEach((q, i) => {
    it.dirs.push(angDeg([q.ex - q.sx, q.ey - q.sy]));
    it.dlens.push(Math.hypot(q.ex - q.sx, q.ey - q.sy) * u);
    const v = m.get(q.seg.key)?.value; it.lens.push(v != null ? v : null);
    it.designs.push(q.seg.len); // длина по проекту — для цвета «совпало»
    keyIdx.set(q.seg.key, i);
  });
  A.rebuildSketch(it);
  S.items.push(it);
  for (const o of S.items) if (o.kind === 'open' && o.block === S.block && o.floor === S.floor && keyIdx.has(o.key)) o.key = `sk:${it.id}:${keyIdx.get(o.key)}`;
  // выбор этой комнаты — уже на новые стены
  E.sel = E.sel.map((r) => (r.t === 'dw' && keyIdx.has(r.key) ? { t: 'sk', id: it.id, k: keyIdx.get(r.key) } : r));
  return { it, k: keyIdx.get(key), map: keyIdx };
}
/** все выбранные стены чертежа → свои комнаты (по одной на комнату) */
function convertSel() {
  for (let guard = 0; guard < 200; guard++) {
    const r = E.sel.find((q) => q.t === 'dw' && A.wallsOf().byKey.get(q.key));
    if (!r) break;
    convertRoom(r.key);
  }
  E.sel = E.sel.filter((q) => q.t !== 'dw' || A.wallsOf().byKey.get(q.key));
}
/** ссылка на стену, которую можно менять (чертёж превращается в свою комнату) */
function editable(r) {
  if (r.t === 'sk') { const it = byId(r.id); return it ? { it, k: r.k } : null; }
  if (r.t === 'dw') return convertRoom(r.key);
  return null;
}
function sel1() { return E.sel.length === 1 ? E.sel[0] : null; }
function cleanSel() { E.sel = E.sel.filter((r) => refWall(r)); }

/* ---------- изменение с отменой ---------- */
function change(fn, msg) {
  A.pushUndo();
  const ok = fn();
  if (ok === false) { A.S.undo.pop(); return false; }
  cleanSel();
  A.save(); A.refreshSheet?.(); A.draw(); sync();
  if (msg) A.toast(msg, true);
  A.feedback('edit');
  return true;
}
/** операция над выбранной стеной (одной) */
function wallOp(fn, msg) {
  const r = sel1(); if (!r || r.t === 'ln') { A.toast('Выберите одну стену', true); return; }
  return change(() => {
    const e = editable(sel1()); if (!e) return false;
    const P = poly(e.it); const res = withRot(P, e.k, (Q, kk) => fn(Q, kk, e.it));
    if (res === false) return false;
    commit(e.it, P); E.last = e.it.id;
    if (typeof res === 'number') E.sel = [{ t: 'sk', id: e.it.id, k: res }];
    return true;
  }, msg);
}

/* ---------- объекты для перенести/копировать/повернуть/зеркало ---------- */
function selObjects() {
  convertSel();
  const out = new Set();
  for (const r of E.sel) { const it = byId(r.id); if (it) out.add(it); }
  return [...out];
}
function xform(it, f, mirror) {
  if (it.kind === 'line') { const a = f([it.x, it.y]), b = f([it.x2, it.y2]); it.x = a[0]; it.y = a[1]; it.x2 = b[0]; it.y2 = b[1]; return; }
  if (it.kind !== 'sketch') return;
  const P = poly(it);
  P.V = P.V.map(f);
  if (it.dirs) P.L.forEach((l) => { l.dirty = true; if (l.lens != null) l.set = l.lens; });
  commit(it, P);
  if (mirror && it.dirs) A.rebuildSketch(it);
}
function cloneItem(it) {
  const c = JSON.parse(JSON.stringify(it)); c.id = A.uid(); c.t = Date.now();
  delete c.replaces; delete c.roomNo;
  if (c.dirs) { c.lens = c.lens.map(() => null); }
  if (c.kind === 'line') c.value = null;
  return c;
}

/* ---------- все отрезки этажа (для обрезать / удлинить) ---------- */
function allSegs(skip) {
  const out = [];
  for (const it of items()) {
    if (it.kind === 'sketch' && it.pts?.length >= 4) { const P = poly(it); for (let k = 0; k < wcount(P); k++) { if (skip && skip.t === 'sk' && skip.id === it.id && skip.k === k) continue; out.push(wp(P, k)); } }
    else if (it.kind === 'line' && !(skip && skip.t === 'ln' && skip.id === it.id)) out.push([[it.x, it.y], [it.x2, it.y2]]);
  }
  if (A.hasDrawing()) for (const s of A.wallsOf().segs) if (!(skip && skip.t === 'dw' && skip.key === s.key)) out.push([[s.ax, s.ay], [s.bx, s.by]]);
  return out;
}

/* ---------- команды ---------- */
const CMDS = {
  draw: { t: 'Дорисовать', p: 'Нарисуйте пальцем от стены до стены (как маркером) — стены выпрямятся, лишнее уберётся. Двигать план — двумя пальцами' },
  line: { t: 'Линия', p: ['Начальная точка — нажмите (на стене, в углу — где угодно)', 'Следующая точка — нажмите, или стрелка + длина (лазер / ⌨)'] },
  frame: { t: 'Рамка', p: 'Проведите рамку пальцем: вправо — то, что целиком внутри; влево — всё, что задето' },
  move: { t: 'Перенести', p: ['Базовая точка — нажмите (привязка к углам)', 'Куда — нажмите, или стрелка + длина (лазер / ⌨)'] },
  copy: { t: 'Копировать', p: ['Базовая точка — нажмите', 'Куда поставить копию — нажмите, или стрелка + длина. Ещё раз — ещё копия'] },
  rotate: { t: 'Повернуть', p: ['Центр поворота — нажмите', 'Угол: кнопка или ⌨ (против часовой +)'] },
  mirror: { t: 'Зеркало', p: ['Первая точка оси — нажмите', 'Вторая точка оси — нажмите (ОРТО помогает)'] },
  trim: { t: 'Обрезать', p: 'Нажмите на кусок линии, который отрезать (до пересечения)' },
  extend: { t: 'Удлинить', p: 'Нажмите у конца линии — дотянется до ближайшей стены' },
  fillet: { t: 'Сопряжение', p: ['Первая стена — нажмите', 'Вторая стена — нажмите: сойдутся в угол'] },
  offset: { t: 'Подобие', p: ['Расстояние: лазер, ⌨ или кнопка', 'Выберите стену или комнату', 'Нажмите, с какой стороны'] },
  split: { t: 'Разбить', p: 'Нажмите на стене, где разбить' },
  insert: { t: 'Новая стена', p: ['Куда повернуть новую стену (от конца выбранной)', 'Длина: лазер или ⌨'] },
  bump: { t: 'Выступ / ниша', p: ['Нажмите на стене, где начинается выступ', 'Ширина выступа: лазер или ⌨', 'Глубина: лазер или ⌨'] },
  len: { t: 'Длина', p: 'Длина стены: лазер или ⌨' },
  angle: { t: 'Угол', p: 'Тяните палец — стена поворачивается вокруг якоря (ОРТО / ∠5° помогают). Отпустили — готово' },
};
const cmdFrom = (c) => c && (c.base || c.a || (c.pts?.length ? c.pts[c.pts.length - 1] : null));
function startCmd(name, extra = {}) {
  E.post = null;
  if (['move', 'copy', 'rotate', 'mirror'].includes(name) && !E.sel.length) { A.toast('Сначала выберите стены или комнату (нажмите / «Рамка»)', true); return; }
  if (['split', 'insert', 'bump', 'len', 'angle'].includes(name) && !(sel1() && sel1().t !== 'ln')) { A.toast('Сначала выберите одну стену', true); return; }
  E.cmd = { name, step: 0, pts: [], meas: [], ...extra };
  E.hover = null;
  sync(); A.draw();
}
function endCmd(msg) { E.cmd = null; E.hover = null; E.frame = null; if (msg) A.toast(msg, true); sync(); A.draw(); }
function cmdPrompt() {
  const c = E.cmd; if (!c) return '';
  const p = CMDS[c.name].p;
  return Array.isArray(p) ? p[Math.min(c.step, p.length - 1)] : p;
}
/** точка от пальца (привязка; ОРТО — от предыдущей точки) */
function snapPt(sx, sy, from) {
  A.S.snapSkip = null;
  const w = A.snap(sx, sy, from ? { x: from[0], y: from[1] } : null);
  return [w.x, w.y];
}
/** точка для команды: на стене (разбить/выступ) — без привязки к углам */
function aimPt(p) {
  const c = E.cmd;
  if (c && (c.name === 'split' || c.name === 'bump')) { const w = A.screenToWorld(p.x, p.y); return [w.x, w.y]; }
  return snapPt(p.x, p.y, cmdFrom(c));
}
function needsAim() {
  const c = E.cmd; if (!c) return false;
  return (['move', 'copy', 'rotate', 'mirror'].includes(c.name) && c.step <= 1 && !(c.name === 'rotate' && c.step === 1)) || (c.name === 'bump' && c.step === 0) || c.name === 'split' || c.name === 'line';
}
function cmdPoint(p) {
  const c = E.cmd;
  if (c.name === 'line') {
    if (c.pts.length) c.meas.push(null);
    c.pts.push(p); c.step = 1;
    // дошли до стены той же комнаты, откуда начали, — врезаем сразу
    if (c.pts.length >= 2) {
      const s0 = A.w2s(c.pts[0][0], c.pts[0][1]), s1 = A.w2s(p[0], p[1]);
      const [sa, sb] = endWalls(s0, s1, 8);
      if (sa && sb && sa.room === sb.room) { const pts = c.pts.map((q) => q.slice()), meas = c.meas.slice(); endCmd(); placePath(pts, meas, [sa, sb]); return; }
    }
    sync(); A.draw(); return;
  }
  if (c.name === 'move' || c.name === 'copy') {
    if (c.step === 0) { c.base = p; c.step = 1; sync(); return; }
    applyMove(sub(p, c.base)); return;
  }
  if (c.name === 'rotate') { c.base = p; c.step = 1; sync(); return; }
  if (c.name === 'mirror') {
    if (c.step === 0) { c.a = p; c.step = 1; sync(); return; }
    applyMirror(c.a, p); return;
  }
  if (c.name === 'split') {
    const w = refWall(sel1()); if (!w) return endCmd();
    const t = projT(p, w.a, w.b);
    if (t <= 0.01 || t >= 0.99) { A.toast('Нажмите на саму стену, не на угол', true); return; }
    endCmd(); wallOp((P, k) => { opSplit(P, k, t); return k + 1; }, 'Стена разбита на две — тяните новую точку ручкой');
    return;
  }
  if (c.name === 'bump') {
    const w = refWall(sel1()); if (!w) return endCmd();
    const t = Math.max(0, Math.min(1, projT(p, w.a, w.b)));
    c.s = Math.round(t * len(sub(w.b, w.a)) * A.unitM() * 1000) / 1000; c.step = 1; sync(); return;
  }
}
function finishLine(closed) {
  const c = E.cmd;
  if (!c || c.pts.length < 2) { endCmd(); return; }
  if (!closed) {
    const s0 = A.w2s(c.pts[0][0], c.pts[0][1]), l = c.pts[c.pts.length - 1], s1 = A.w2s(l[0], l[1]);
    const ends = endWalls(s0, s1, 8);
    const pts = c.pts.map((q) => q.slice()), meas = c.meas.slice();
    endCmd(); placePath(pts, meas, ends); return;
  }
  if (closed && c.pts.length < 3) { A.toast('Для замыкания нужно 3 точки', true); return; }
  change(() => {
    const it = { id: A.uid(), kind: 'sketch', start: c.pts[0].slice(), dirs: [], lens: [], dlens: [], block: A.S.block, floor: A.S.floor, t: Date.now(), closed: !!closed };
    const L = c.meas.map((m) => ({ dirty: true, set: m ?? undefined }));
    if (closed) L.push({ dirty: true });
    commit(it, { V: c.pts.map((q) => q.slice()), L, closed: !!closed });
    A.S.items.push(it); E.last = it.id; E.sel = [];
    return true;
  }, closed ? 'Замкнутая линия готова' : 'Линия готова');
  endCmd();
}
function applyMove(d) {
  const c = E.cmd;
  change(() => {
    const objs = selObjects();
    if (c.name === 'copy') {
      const sel = [];
      for (const it of objs) { const n = cloneItem(it); xform(n, (q) => add(q, d)); A.S.items.push(n); if (n.kind === 'line') sel.push({ t: 'ln', id: n.id }); }
      return true;
    }
    for (const it of objs) xform(it, (q) => add(q, d));
    return true;
  }, c.name === 'copy' ? 'Копия поставлена · ещё нажатие — ещё копия' : 'Перенесено');
  if (c.name === 'move') endCmd(); else { E.cmd = c; c.dirv = null; sync(); }
}
function applyRotate(deg) {
  const c = E.cmd;
  change(() => { for (const it of selObjects()) xform(it, (q) => add(c.base, rot(sub(q, c.base), deg))); return true; }, `Повернуто на ${fmtA(deg)}°`);
  endCmd();
}
function applyMirror(a, b) {
  const d = unit(sub(b, a));
  if (!len(sub(b, a))) return;
  const f = (q) => { const v = sub(q, a), t = dot(v, d); return add(a, sub(mul(d, 2 * t), v)); };
  change(() => {
    for (const it of selObjects()) {
      if (E.mirrorKeep) { const n = cloneItem(it); xform(n, f, true); A.S.items.push(n); }
      else xform(it, f, true);
    }
    return true;
  }, E.mirrorKeep ? 'Зеркальная копия готова' : 'Отражено');
  endCmd();
}
const fmtA = (a) => (Math.round(a * 10) / 10).toString().replace('.', ',');

/** число (лазер / клавиатура) для текущей команды или выбранной стены */
function takeNumber(m) {
  const c = E.cmd;
  if (c) {
    if ((c.name === 'move' || c.name === 'copy') && c.step === 1) {
      if (!c.dirv) { A.toast('Сначала стрелка — куда двигать', true); return true; }
      applyMove(mul(c.dirv, m / A.unitM())); return true;
    }
    if (c.name === 'rotate' && c.step === 1) { applyRotate(m * (c.sign || 1)); return true; }
    if (c.name === 'line') {
      if (!c.pts.length) { A.toast('Сначала нажмите начальную точку', true); return true; }
      if (!c.dirv) { A.toast('Сначала стрелка — куда идёт линия', true); return true; }
      c.pts.push(add(c.pts[c.pts.length - 1], mul(c.dirv, m / A.unitM()))); c.meas.push(m);
      A.feedback(); sync(); A.draw(); return true;
    }
    if (c.name === 'offset' && c.step === 0) { E.offsetD = m; c.step = 1; sync(); A.toast(`Подобие: ${A.fmt(m)} м — выберите стену или комнату`, true); return true; }
    if (c.name === 'insert' && c.step === 1) { const dir = c.dir; endCmd(); wallOp((P, k) => opInsert(P, k, dir(P, k), m, true), `Новая стена ${A.fmt(m)} м`); return true; }
    if (c.name === 'bump' && c.step === 1) { c.w = m; c.step = 2; sync(); return true; }
    if (c.name === 'bump' && c.step === 2) {
      const { s, w } = c; endCmd();
      const ok = wallOp((P, k) => (opBump(P, k, s, w, m, E.inward) ? k + 1 : false), E.inward ? 'Выступ в комнату готов' : 'Ниша готова');
      if (!ok) A.toast(`Не помещается: отступ ${A.fmt(s)} + ширина ${A.fmt(w)} больше стены`, true);
      return true;
    }
    if (c.name === 'len') endCmd();
    else { A.toast('Сейчас нужна точка — нажмите на план', true); return true; }
  }
  const r = sel1();
  if (r && r.t !== 'ln') { wallOp((P, k) => { opLen(P, k, m, E.anchor, true); }, `Стена ${A.fmt(m)} м${E.anchor === 'end' ? ' (якорь — конец)' : ''}`); return true; }
  if (r && r.t === 'ln') { change(() => { const it = byId(r.id); it.value = m; A.autoDesign?.(it); }, 'Записано'); return true; }
  A.toast(`${A.fmt(m)} м — выберите стену, потом меряйте`, true);
  return true;
}

/* ---------- обрезать / удлинить / сопряжение / подобие ---------- */
function doTrim(p, sx, sy) {
  const r = pickAt(sx, sy); if (!r) return;
  const w = refWall(r); if (!w) return;
  const ts = allSegs(r).map(([c, d]) => segInter(w.a, w.b, c, d)).filter((q) => q && q.u >= -1e-6 && q.u <= 1 + 1e-6 && q.t > 1e-4 && q.t < 1 - 1e-4).map((q) => q.t).sort((x, y) => x - y);
  if (!ts.length && r.t === 'ln') { A.toast('Здесь линия ничего не пересекает', true); return; }
  const t = projT(p, w.a, w.b);
  let lo = 0, hi = 1; for (const x of ts) { if (x < t) lo = x; else { hi = x; break; } }
  const at = (x) => add(w.a, mul(sub(w.b, w.a), x));
  if (r.t === 'ln') {
    change(() => {
      const it = byId(r.id), A0 = [it.x, it.y], B0 = [it.x2, it.y2];
      if (lo === 0) { const q = at(hi); it.x = q[0]; it.y = q[1]; }
      else if (hi === 1) { const q = at(lo); it.x2 = q[0]; it.y2 = q[1]; }
      else { const q1 = at(lo), q2 = at(hi); const n = { ...JSON.parse(JSON.stringify(it)), id: A.uid(), x: q2[0], y: q2[1], x2: B0[0], y2: B0[1] }; it.x2 = q1[0]; it.y2 = q1[1]; A.S.items.push(n); A.autoDesign?.(n); }
      it.value = null; A.autoDesign?.(it); void A0; return true;
    }, 'Обрезано');
    return;
  }
  change(() => { const e = editable(r); if (!e) return false; cutWall(e.it, e.k, p); E.last = e.it.id; E.sel = []; return true; }, 'Обрезано');
}
/** вырезать кусок стены k между ближайшими пересечениями вокруг точки p (замкнутая комната размыкается, линия делится на две) */
function cutWall(it, k, p) {
  const P = poly(it), W = wcount(P), [a, b] = wp(P, k);
  const ts = allSegs({ t: 'sk', id: it.id, k }).map(([c, d]) => segInter(a, b, c, d))
    .filter((q) => q && q.u >= -1e-6 && q.u <= 1 + 1e-6 && q.t > 1e-4 && q.t < 1 - 1e-4).map((q) => q.t).sort((x, y) => x - y);
  const t = Math.max(0, Math.min(1, projT(p, a, b)));
  let lo = 0, hi = 1; for (const x of ts) { if (x < t) lo = x; else { hi = x; break; } }
  const at = (x) => add(a, mul(sub(b, a), x));
  const Lk = P.L[k];
  if (P.closed) {
    const n = P.V.length, V = [], L = [];
    if (hi < 1) { V.push(at(hi)); L.push({ dirty: true, src: Lk.src }); }
    for (let j = 1; j <= n; j++) V.push(P.V[(k + j) % n]);
    for (let j = 1; j <= n - 1; j++) L.push(P.L[(k + j) % n]);
    if (lo > 0) { V.push(at(lo)); L.push({ dirty: true }); }
    commit(it, { V, L, closed: false });
    return;
  }
  const AV = P.V.slice(0, k + 1), AL = P.L.slice(0, k);
  if (lo > 0) { AV.push(at(lo)); AL.push({ dirty: true, src: Lk.src }); }
  const BV = (hi < 1 ? [at(hi)] : []).concat(P.V.slice(k + 1)), BL = (hi < 1 ? [{ dirty: true }] : []).concat(P.L.slice(k + 1, W));
  const okA = AV.length >= 2, okB = BV.length >= 2;
  if (!okA && !okB) { A.S.items = A.S.items.filter((i) => i !== it); return; }
  if (okA && okB) {
    const nb = { id: A.uid(), kind: 'sketch', start: BV[0].slice(), block: it.block, floor: it.floor, t: Date.now(), closed: false, noDims: it.noDims };
    if (it.dirs) { nb.dirs = []; nb.lens = []; nb.dlens = []; }
    const srcB = new Set(BL.map((l) => l.src).filter((x) => x != null));
    for (const o of A.S.items) if (o.kind === 'open' && o.key?.startsWith(`sk:${it.id}:`) && srcB.has(+o.key.split(':')[2])) o.key = `sk:${nb.id}:${o.key.split(':')[2]}`;
    commit(nb, { V: BV, L: BL, closed: false });
    A.S.items.push(nb);
  }
  commit(it, okA ? { V: AV, L: AL, closed: false } : { V: BV, L: BL, closed: false });
}
function doExtend(p, sx, sy) {
  const r = pickAt(sx, sy); if (!r) return;
  const w = refWall(r); if (!w) return;
  const t = projT(p, w.a, w.b), atEnd = t > 0.5;
  let canEnd = true;
  let P, it;
  if (r.t === 'sk') { it = byId(r.id); P = poly(it); const W = wcount(P); if (P.closed || !((atEnd && r.k === W - 1) || (!atEnd && r.k === 0))) canEnd = false; }
  else if (r.t !== 'ln') canEnd = false;
  if (!canEnd) { A.toast('Удлинить можно свободный конец линии', true); return; }
  const from = atEnd ? w.b : w.a, dir = atEnd ? sub(w.b, w.a) : sub(w.a, w.b);
  let best = null;
  for (const [c, d] of allSegs(r)) {
    const q = segInter(from, add(from, dir), c, d);
    if (q && q.t > 1e-4 && q.u >= -1e-6 && q.u <= 1 + 1e-6 && (!best || q.t < best.t)) best = q;
  }
  if (!best) { A.toast('Впереди нет стены, до которой дотянуть', true); return; }
  change(() => {
    if (r.t === 'ln') { if (atEnd) { it = byId(r.id); it.x2 = best.p[0]; it.y2 = best.p[1]; } else { it = byId(r.id); it.x = best.p[0]; it.y = best.p[1]; } it.value = null; A.autoDesign?.(it); return true; }
    moveV(P, atEnd ? P.V.length - 1 : 0, best.p); commit(it, P); return true;
  }, 'Удлинено');
}
function doFillet(r1, r2) {
  if (sameRef(r1, r2)) { A.toast('Нужны две разные стены', true); return; }
  const w1 = refWall(r1), w2 = refWall(r2); if (!w1 || !w2) return;
  const X = inter(w1.a, sub(w1.b, w1.a), w2.a, sub(w2.b, w2.a));
  if (!X) { A.toast('Стены параллельны — угла нет', true); return; }
  // две линии «Размер»
  if (r1.t === 'ln' && r2.t === 'ln') {
    change(() => {
      for (const r of [r1, r2]) { const it = byId(r.id), a = [it.x, it.y], b = [it.x2, it.y2]; if (len(sub(a, X)) < len(sub(b, X))) { it.x = X[0]; it.y = X[1]; } else { it.x2 = X[0]; it.y2 = X[1]; } it.value = null; A.autoDesign?.(it); }
      return true;
    }, 'Сошлись в угол');
    return;
  }
  if (r1.t === 'ln' || r2.t === 'ln') { A.toast('Сопряжение: две стены или две линии', true); return; }
  change(() => {
    const e1 = editable(r1);
    const e2 = r2.t === 'dw' && e1?.map?.has(r2.key) ? { it: e1.it, k: e1.map.get(r2.key) } : editable(r2);
    if (!e1 || !e2) return false;
    if (e1.it === e2.it) {
      const P = poly(e1.it), W = wcount(P), k1 = e1.k, k2 = e2.k;
      if (wk(P, k1 + 1) === wk(P, k2) || (P.closed && wk(P, k2 + 1) === wk(P, k1))) {
        const j = wk(P, k1 + 1) === wk(P, k2) ? k2 : k1; moveV(P, j, X); commit(e1.it, P); return true;
      }
      if (!P.closed && ((k1 === 0 && k2 === W - 1) || (k2 === 0 && k1 === W - 1))) {
        P.V[0][0] = X[0]; P.V[0][1] = X[1]; P.V.pop(); P.closed = true; dirty(P, 0); dirty(P, W - 1); commit(e1.it, P); return true;
      }
      A.toast('Эти стены не соседние — выберите соседние или концы одной линии', true); return false;
    }
    // концы двух разных линий — в одну
    const P1 = poly(e1.it), P2 = poly(e2.it);
    if (P1.closed || P2.closed) { A.toast('Комната замкнута — соединять можно концы открытых линий', true); return false; }
    const W1 = wcount(P1), W2 = wcount(P2);
    const rev = (P) => { P.V.reverse(); P.L.reverse(); P.L.forEach((l) => { l.dirty = true; if (l.lens != null) l.set = l.lens; }); };
    if (e1.k === 0 && W1 > 1) rev(P1); else if (e1.k !== W1 - 1 && e1.k !== 0) { A.toast('Выберите крайнюю стену линии', true); return false; }
    if (e2.k === W2 - 1 && W2 > 1) rev(P2); else if (e2.k !== 0 && e2.k !== W2 - 1) { A.toast('Выберите крайнюю стену линии', true); return false; }
    if (W1 === 1 && len(sub(P1.V[0], X)) < len(sub(P1.V[1], X))) rev(P1);
    if (W2 === 1 && len(sub(P2.V[1], X)) < len(sub(P2.V[0], X))) rev(P2);
    const P = { V: [...P1.V.slice(0, -1), X, ...P2.V.slice(1)], L: [...P1.L, ...P2.L], closed: false };
    P.L[W1 - 1].dirty = true; P.L[W1].dirty = true;
    if (!e1.it.dirs && e2.it.dirs) { e1.it.dirs = []; e1.it.lens = []; e1.it.dlens = []; }
    commit(e1.it, P);
    A.S.items.splice(A.S.items.indexOf(e2.it), 1);
    E.sel = [];
    return true;
  }, 'Сошлись в угол');
}
function doOffset(r, p) {
  const d = E.offsetD / A.unitM();
  change(() => {
    let V, closed;
    if (r.t === 'ln') { const it = byId(r.id); V = [[it.x, it.y], [it.x2, it.y2]]; closed = false; }
    else {
      const e = r.t === 'sk' ? { it: byId(r.id) } : null;
      if (r.t === 'dw') { const W = A.wallsOf(), s = W.byKey.get(r.key), room = W.rooms.find((q) => q.no === s.room); V = A.roomAsBuilt(room).segPts.map((q) => [q.sx, q.sy]); closed = !!room.closed; }
      else { const P = poly(e.it); V = P.V; closed = P.closed; }
    }
    let side;
    if (closed) { const inside = pointInPoly(p, V); const ccw = area(V) > 0; side = inside === ccw ? 1 : -1; } // +1 = влево от направления
    else { const [a, b] = V.length === 2 ? V : [V[0], V[1]]; side = crs(sub(b, a), sub(p, a)) > 0 ? 1 : -1; }
    const n = (a, b) => { const u = unit(sub(b, a)); return mul([-u[1], u[0]], side * d); };
    const W = closed ? V.length : V.length - 1;
    const lines = []; for (let k = 0; k < W; k++) { const a = V[k], b = V[(k + 1) % V.length], o = n(a, b); lines.push([add(a, o), sub(b, a)]); }
    const NV = [];
    if (closed) for (let k = 0; k < W; k++) { const l1 = lines[(k - 1 + W) % W], l2 = lines[k]; NV.push(inter(l1[0], l1[1], l2[0], l2[1]) || l2[0]); }
    else {
      NV.push(lines[0][0]);
      for (let k = 1; k < W; k++) NV.push(inter(lines[k - 1][0], lines[k - 1][1], lines[k][0], lines[k][1]) || lines[k][0]);
      NV.push(add(lines[W - 1][0], lines[W - 1][1]));
    }
    const it = { id: A.uid(), kind: 'sketch', start: NV[0].slice(), dirs: [], lens: [], dlens: [], block: A.S.block, floor: A.S.floor, t: Date.now(), closed, noDims: true };
    const P = { V: NV, L: Array.from({ length: W }, () => ({ dirty: true })), closed };
    commit(it, P);
    A.S.items.push(it);
    return true;
  }, `Подобие ${A.fmt(E.offsetD)} м`);
}

/* ---------- касания ---------- */
function tap(p, opts = {}) {
  const S = A.S, c = E.cmd, w = A.screenToWorld(p.x, p.y), wpnt = [w.x, w.y];
  if (c) {
    if (needsAim()) { cmdPoint(aimPt(p)); A.draw(); return; }
    if (c.name === 'trim') { doTrim(wpnt, p.x, p.y); return; }
    if (c.name === 'extend') { doExtend(wpnt, p.x, p.y); return; }
    if (c.name === 'fillet') {
      const r = pickAt(p.x, p.y); if (!r) return;
      if (c.step === 0) { c.r1 = r; c.step = 1; E.sel = [r]; sync(); A.draw(); return; }
      const r1 = c.r1; c.step = 0; c.r1 = null; E.sel = [];
      doFillet(r1, r); sync(); return;
    }
    if (c.name === 'offset') {
      if (c.step === 0) { A.toast('Сначала расстояние: лазер, ⌨ или кнопка', true); return; }
      if (c.step === 1) { const r = pickAt(p.x, p.y) || (A.hasDrawing() ? (() => { const s = A.pickRoomWall(p.x, p.y); return s ? { t: 'dw', key: s.key } : null; })() : null); if (!r) return; c.r = r; E.sel = [r]; c.step = 2; sync(); A.draw(); return; }
      doOffset(c.r, wpnt); c.step = 1; E.sel = []; sync(); return;
    }
    return;
  }
  E.post = null;
  const r = pickAt(p.x, p.y);
  if (!r) {
    // пустое место: в полноэкранном (или когда ничего не выбрано) — обратно к замеру стен
    if (A.isFocus() || !E.sel.length) { exitToMeasure(); return; }
    E.sel = []; sync(); A.draw(); return;
  }
  if (opts.add) {
    const i = E.sel.findIndex((q) => sameRef(q, r));
    if (i >= 0) E.sel.splice(i, 1); else E.sel.push(r);
  } else E.sel = [r];
  sync(); A.draw();
}
/** нажатие пальцем: ручки, рамка, прицел для точки команды, угол */
function down(p) {
  const c = E.cmd;
  if (c?.name === 'frame') { E.drag = { type: 'frame', start: p, cur: p }; return true; }
  if (c?.name === 'draw') { E.drag = { type: 'free', pts: [p] }; return true; }
  if (c?.name === 'angle') { const r = sel1(); if (!r) return false; E.drag = { type: 'angle', start: p, moved: false }; return true; }
  if (c && needsAim()) { E.drag = { type: 'aim', start: p }; E.hover = aimPt(p); A.requestDraw(); return true; }
  if (c) return false;
  const g = gripAt(p.x, p.y);
  if (g) { E.drag = { type: 'grip', g, start: p, moved: false }; return true; }
  return false;
}
function gripAt(sx, sy) {
  let best = null, bd = 24;
  for (const r of E.sel) {
    const w = refWall(r); if (!w) continue;
    const pts = [['a', w.a], ['b', w.b], ['m', mul(add(w.a, w.b), 0.5)]];
    for (const [type, q] of pts) { const s = A.w2s(q[0], q[1]); const d = Math.hypot(s.x - sx, s.y - sy); if (d < bd) { bd = d; best = { r, type }; } }
  }
  return best;
}
function move(p) {
  const d = E.drag; if (!d) return false;
  if (d.type === 'frame') { d.cur = p; A.requestDraw(); return true; }
  if (d.type === 'free') { const l = d.pts[d.pts.length - 1]; if (Math.hypot(p.x - l.x, p.y - l.y) > 3) d.pts.push(p); A.requestDraw(); return true; }
  if (d.type === 'aim') { E.hover = aimPt(p); d.last = p; A.requestDraw(); return true; }
  if (!d.moved && Math.hypot(p.x - d.start.x, p.y - d.start.y) < 6) return true;
  if (!d.moved) {
    d.moved = true;
    A.pushUndo();
    const r = d.type === 'angle' ? sel1() : d.g.r;
    if (r.t === 'ln') { d.ln = byId(r.id); d.orig = { ...d.ln }; }
    else {
      let e = editable(r); if (!e) { E.drag = null; return true; }
      // «только эта стена»: отсоединяем — соседние стены не тянутся
      if (E.single && d.type === 'grip') { const x = detach(e.it, e.k, d.g.type); if (!x?.it) { E.drag = null; return true; } e = x; }
      d.it = e.it; d.k = e.k; d.P0 = poly(e.it);
      if (d.type === 'grip') { d.g.r = { t: 'sk', id: e.it.id, k: e.k }; E.sel = [d.g.r]; }
    }
  }
  if (d.ln) { // линия «Размер»: концы / целиком
    const o = d.orig, w = snapPt(p.x, p.y);
    if (d.g.type === 'a') { d.ln.x = w[0]; d.ln.y = w[1]; } else if (d.g.type === 'b') { d.ln.x2 = w[0]; d.ln.y2 = w[1]; }
    else { const w0 = A.screenToWorld(d.start.x, d.start.y), dd = sub(w, [w0.x, w0.y]); d.ln.x = o.x + dd[0]; d.ln.y = o.y + dd[1]; d.ln.x2 = o.x2 + dd[0]; d.ln.y2 = o.y2 + dd[1]; }
    A.autoDesign?.(d.ln); A.requestDraw(); return true;
  }
  const P = cloneP(d.P0), k = d.k, [a, b] = wp(P, k);
  A.S.snapSkip = d.it.id;
  if (d.type === 'angle') {
    const piv = E.anchor === 'end' ? b : a, other = E.anchor === 'end' ? a : b;
    const w = A.screenToWorld(p.x, p.y);
    let ang = angDeg(sub([w.x, w.y], piv));
    if (A.S.settings.polar) ang = Math.round(ang / 5) * 5; else if (A.S.settings.ortho) ang = Math.round(ang / 90) * 90;
    const cur = angDeg(sub(other, piv));
    opRot(P, k, normA(ang - cur), E.anchor);
    E.dyn = { at: piv, text: `${fmtA(normA(ang))}°` };
  } else if (d.g.type === 'm' && E.single) { // одна стена — двигается целиком, куда тянете
    const w0 = A.screenToWorld(d.start.x, d.start.y), w = A.snap(p.x, p.y, null);
    const dd = sub([w.x, w.y], [w0.x, w0.y]);
    P.V = P.V.map((q) => add(q, dd)); P.L.forEach((l) => { l.dirty = true; if (l.lens != null) l.set = l.lens; });
    E.dyn = { at: mul(add(P.V[0], P.V[1]), 0.5), text: `сдвиг ${A.fmt(len(dd) * A.unitM())} м` };
  } else if (d.g.type === 'm') {
    const m0 = mul(add(a, b), 0.5);
    const w = A.snap(p.x, p.y, null); A.S.snapSkip = null;
    const n = unit([-(b[1] - a[1]), b[0] - a[0]]);
    const w0 = A.screenToWorld(d.start.x, d.start.y);
    const grab = dot(sub([w0.x, w0.y], m0), n);
    const off = dot(sub([w.x, w.y], m0), n) - (A.snapMark() ? 0 : grab);
    opOffsetWall(P, k, mul(n, off));
    E.dyn = { at: add(m0, mul(n, off)), text: `сдвиг ${A.fmt(Math.abs(off) * A.unitM())} м` };
  } else {
    const j = d.g.type === 'a' ? k : k + 1, from = d.g.type === 'a' ? b : a;
    const q = A.snap(p.x, p.y, { x: from[0], y: from[1] });
    moveV(P, j, [q.x, q.y]);
    const [na, nb] = wp(P, k);
    E.dyn = { at: [q.x, q.y], text: `${A.fmt(len(sub(nb, na)) * A.unitM())} м · ${fmtA(normA(angDeg(sub(nb, na))))}°` };
  }
  A.S.snapSkip = null;
  commit(d.it, P);
  d.P0 = d.P0; // исходник остаётся для следующего движения
  A.requestDraw();
  return true;
}
function up(p) {
  const d = E.drag; E.drag = null; E.dyn = null;
  if (!d) return false;
  if (d.type === 'frame') {
    const x0 = Math.min(d.start.x, d.cur.x), x1 = Math.max(d.start.x, d.cur.x), y0 = Math.min(d.start.y, d.cur.y), y1 = Math.max(d.start.y, d.cur.y);
    if (x1 - x0 < 8 && y1 - y0 < 8) { endCmd(); tap(p); return true; }
    frameSelect(x0, y0, x1, y1, d.cur.x < d.start.x);
    endCmd(`Выбрано: ${E.sel.length}`);
    return true;
  }
  if (d.type === 'aim') { const c = E.cmd; if (c) cmdPoint(aimPt(p)); E.hover = null; A.draw(); return true; }
  if (d.type === 'free') { d.pts.push(p); freehand(d.pts); sync(); A.draw(); return true; }
  if (!d.moved) { if (d.type === 'angle') return true; tap(p); return true; }
  if (d.type === 'angle') endCmd();
  if (d.it) E.last = d.it.id;
  cleanSel(); A.save(); A.refreshSheet?.(); A.feedback('edit'); A.draw(); sync();
  return true;
}
function frameSelect(x0, y0, x1, y1, crossing) {
  const inR = (s) => s.x >= x0 && s.x <= x1 && s.y >= y0 && s.y <= y1;
  const hitSeg = (a, b) => {
    if (inR(a) || inR(b)) return true;
    const r = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    for (let i = 0; i < 4; i++) { const q = segInter([a.x, a.y], [b.x, b.y], r[i], r[(i + 1) % 4]); if (q && q.t >= 0 && q.t <= 1 && q.u >= 0 && q.u <= 1) return true; }
    return false;
  };
  const test = (A0, B0) => { const a = A.w2s(A0[0], A0[1]), b = A.w2s(B0[0], B0[1]); return crossing ? hitSeg(a, b) : inR(a) && inR(b); };
  const out = [];
  for (const it of items()) {
    if (it.kind === 'sketch' && it.pts?.length >= 4) { const P = poly(it); for (let k = 0; k < wcount(P); k++) { const [a, b] = wp(P, k); if (test(a, b)) out.push({ t: 'sk', id: it.id, k }); } }
    else if (it.kind === 'line' && test([it.x, it.y], [it.x2, it.y2])) out.push({ t: 'ln', id: it.id });
  }
  if (A.hasDrawing()) for (const s of A.wallsOf().segs) if (test([s.ax, s.ay], [s.bx, s.by])) out.push({ t: 'dw', key: s.key });
  E.sel = out;
}

/* ---------- рисование поверх плана ---------- */
function drawOverlay(c, v, pal) {
  const S = A.S;
  c.save();
  for (const r of E.sel) {
    const w = refWall(r); if (!w) continue;
    const a = A.w2s(w.a[0], w.a[1], v), b = A.w2s(w.b[0], w.b[1], v);
    c.strokeStyle = 'rgba(37,99,235,.35)'; c.lineWidth = 12; c.lineCap = 'round';
    c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
    c.strokeStyle = '#2563eb'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
    if (E.sel.length <= 6) {
      const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      grip(c, a, 'sq', E.anchor === 'start' && r.t !== 'ln'); grip(c, b, 'sq', E.anchor === 'end' && r.t !== 'ln'); grip(c, m, 'tri');
      if (E.sel.length === 1) {
        const L = len(sub(w.b, w.a)) * A.unitM();
        let txt = `${A.fmt(L)} м`;
        if (r.t === 'sk') { const it = w.it; if (it.dirs) { const lv = it.lens[r.k]; txt = lv != null ? `${A.fmt(lv)} м ✓` : `${A.fmt(L)} м ?`; } }
        pill(c, m.x, m.y - 24, txt);
      }
    }
  }
  if (E.dyn) { const q = A.w2s(E.dyn.at[0], E.dyn.at[1], v); pill(c, q.x, q.y - 34, E.dyn.text, '#0f172a'); }
  const cmd = E.cmd;
  if (cmd?.name === 'line' && cmd.pts.length) {
    c.strokeStyle = '#16a34a'; c.lineWidth = 3; c.beginPath();
    cmd.pts.forEach((q, i) => { const s = A.w2s(q[0], q[1], v); if (i) c.lineTo(s.x, s.y); else c.moveTo(s.x, s.y); });
    c.stroke();
    for (let i = 1; i < cmd.pts.length; i++) {
      const a = A.w2s(cmd.pts[i - 1][0], cmd.pts[i - 1][1], v), b = A.w2s(cmd.pts[i][0], cmd.pts[i][1], v);
      const L = len(sub(cmd.pts[i], cmd.pts[i - 1])) * A.unitM();
      pill(c, (a.x + b.x) / 2, (a.y + b.y) / 2 - 14, (cmd.meas[i - 1] != null ? '' : '≈') + A.fmt(L), cmd.meas[i - 1] != null ? '#16a34a' : '#64748b');
    }
  }
  if (cmdFrom(cmd)) { const q = cmdFrom(cmd), s = A.w2s(q[0], q[1], v); c.fillStyle = '#e8590c'; c.beginPath(); c.arc(s.x, s.y, 6, 0, 7); c.fill(); }
  if (cmd && E.hover) {
    const s = A.w2s(E.hover[0], E.hover[1], v);
    c.strokeStyle = '#e8590c'; c.lineWidth = 1.5; c.setLineDash([6, 5]);
    const from = cmdFrom(cmd);
    if (from) { const f = A.w2s(from[0], from[1], v); c.beginPath(); c.moveTo(f.x, f.y); c.lineTo(s.x, s.y); c.stroke(); pill(c, s.x, s.y - 30, `${A.fmt(len(sub(E.hover, from)) * A.unitM())} м`, '#e8590c'); }
    c.setLineDash([]);
    c.beginPath(); c.moveTo(s.x - 14, s.y); c.lineTo(s.x + 14, s.y); c.moveTo(s.x, s.y - 14); c.lineTo(s.x, s.y + 14); c.stroke();
    if ((cmd.name === 'split' || cmd.name === 'bump') && sel1()) { const w = refWall(sel1()); if (w) { const t = Math.max(0, Math.min(1, projT(E.hover, w.a, w.b))); pill(c, s.x, s.y - 30, `от начала ${A.fmt(t * len(sub(w.b, w.a)) * A.unitM())} м`, '#e8590c'); } }
    // призрак переноса
    if ((cmd.name === 'move' || cmd.name === 'copy') && cmd.base) ghost(c, v, sub(E.hover, cmd.base));
  }
  if (E.drag?.type === 'free') {
    c.strokeStyle = '#e11d48'; c.lineWidth = 5; c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath();
    E.drag.pts.forEach((q, i) => (i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y))); c.stroke();
    // угол, к которому сейчас прилипнет линия
    const dp = E.drag.pts, home = [...roomWallsAt(dp[0].x, dp[0].y, 34).values()].sort((x, y) => x.d - y.d)[0]?.room;
    for (const q of dp.length > 1 ? [dp[0], dp[dp.length - 1]] : dp) {
      const k = cornersAt(q.x, q.y, CORNER_PX, home)[0]; if (!k) continue;
      const m = A.w2s(k.q[0], k.q[1], v); c.strokeStyle = '#e8590c'; c.lineWidth = 3; c.strokeRect(m.x - 9, m.y - 9, 18, 18);
    }
  }
  const fr = E.drag?.type === 'frame' ? E.drag : null;
  if (fr) {
    const crossing = fr.cur.x < fr.start.x;
    c.fillStyle = crossing ? 'rgba(34,197,94,.12)' : 'rgba(37,99,235,.12)';
    c.strokeStyle = crossing ? '#16a34a' : '#2563eb'; c.lineWidth = 1.5; c.setLineDash(crossing ? [6, 4] : []);
    const x = Math.min(fr.start.x, fr.cur.x), y = Math.min(fr.start.y, fr.cur.y), w = Math.abs(fr.cur.x - fr.start.x), h = Math.abs(fr.cur.y - fr.start.y);
    c.fillRect(x, y, w, h); c.strokeRect(x, y, w, h); c.setLineDash([]);
  }
  c.restore();
  void S; void pal;
}
function ghost(c, v, d) {
  c.strokeStyle = 'rgba(232,89,12,.7)'; c.lineWidth = 2; c.setLineDash([4, 4]);
  for (const r of E.sel) {
    const w = refWall(r); if (!w) continue;
    const a = A.w2s(w.a[0] + d[0], w.a[1] + d[1], v), b = A.w2s(w.b[0] + d[0], w.b[1] + d[1], v);
    c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
  }
  c.setLineDash([]);
}
function grip(c, p, kind, anchor) {
  c.fillStyle = anchor ? '#e8590c' : '#2563eb'; c.strokeStyle = '#fff'; c.lineWidth = 2;
  c.beginPath();
  if (kind === 'sq') c.rect(p.x - 7, p.y - 7, 14, 14);
  else { c.moveTo(p.x, p.y - 9); c.lineTo(p.x + 8, p.y + 6); c.lineTo(p.x - 8, p.y + 6); c.closePath(); }
  c.fill(); c.stroke();
}
function pill(c, x, y, text, bg = '#2563eb') {
  c.font = '700 13px system-ui, sans-serif';
  const w = c.measureText(text).width + 14;
  c.fillStyle = bg; c.beginPath(); c.roundRect ? c.roundRect(x - w / 2, y - 11, w, 22, 11) : c.rect(x - w / 2, y - 11, w, 22); c.fill();
  c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, x, y + 1);
}

/* ---------- панель внизу: подсказка, свойства, команды ---------- */
const $ = (id) => document.getElementById(id);
function btn(label, fn, cls = '') { const b = document.createElement('button'); b.innerHTML = label; b.className = cls; b.onclick = (e) => { e.preventDefault(); fn(); }; return b; }
function props() {
  const r = sel1(); if (!r) return E.sel.length ? `Выбрано: ${E.sel.length} · тяните ручки или выберите команду` : 'Нажмите на стену (удержание — добавить к выбору) · «Рамка» — выбрать много';
  const w = refWall(r); if (!w) return '';
  const u = A.unitM(), L = len(sub(w.b, w.a)) * u, ang = angDeg(sub(w.b, w.a));
  if (r.t === 'ln') return `Линия «Размер» · ${A.fmt(L)} м`;
  let head = '', meas = null, proj = null, turn = null;
  if (r.t === 'dw') { const s = w.s; head = `К${s.room} · стена ${s.wall} из ${s.of} (чертёж)`; proj = s.len; meas = A.floorSegMap().get(s.key)?.value ?? null; }
  else {
    const it = w.it, P = w.P; head = `${it.roomNo ? 'К' + it.roomNo + ' · ' : ''}стена ${r.k + 1} из ${wcount(P)}`;
    if (it.dirs) { meas = it.lens[r.k]; proj = it.dlens?.[r.k]; }
    if (hasW(P, r.k - 1)) turn = normA(ang - angDeg(dirv(P, r.k - 1)));
  }
  const parts = [head, meas != null ? `замер ${A.fmt(meas)}` : 'не замерена', proj != null && meas == null ? `черт. ${A.fmt(proj)}` : null,
    meas != null && proj != null && Math.abs(meas - proj) >= 0.001 ? `Δ ${Math.round((meas - proj) * 1000)} мм` : null,
    turn != null ? (Math.abs(turn) < 0.05 ? 'прямо' : `${turn > 0 ? 'налево' : 'направо'} ${fmtA(Math.abs(turn))}°`) : null];
  return parts.filter(Boolean).join(' · ');
}
function sync() {
  const bar = $('edBar'); if (!bar) return;
  const on = A.S.tool === 'edit';
  bar.hidden = !on; document.body.classList.toggle('editing', on);
  if (!on) return;
  cleanSel();
  $('edPrompt').textContent = E.cmd ? `${CMDS[E.cmd.name].t}: ${cmdPrompt()}` : props();
  const opts = $('edOpts'); opts.innerHTML = '';
  const c = E.cmd;
  if (c) {
    if ((c.name === 'move' || c.name === 'copy') && c.step === 1) {
      for (const [l, d] of [['←', [-1, 0]], ['↑', [0, -1]], ['→', [1, 0]], ['↓', [0, 1]]]) opts.append(btn(l, () => { c.dirv = screenDir(d); A.toast('Теперь длина: лазер или ⌨', true); sync(); }, c.dirv && dot(c.dirv, screenDir(d)) > 0.99 ? 'on' : ''));
      opts.append(btn('⌨', () => A.keypad('м', (n) => takeNumber(n))));
    }
    if (c.name === 'rotate' && c.step === 1) {
      for (const a of [90, -90, 45, -45, 180]) opts.append(btn(`${a > 0 ? '⟲' : '⟳'}${Math.abs(a)}°`, () => applyRotate(a)));
      opts.append(btn('⌨ ⟲', () => { c.sign = 1; A.keypad('°', (n) => takeNumber(n)); }));
      opts.append(btn('⌨ ⟳', () => { c.sign = -1; A.keypad('°', (n) => takeNumber(n)); }));
    }
    if (c.name === 'line' && c.step === 1) {
      for (const [l, d] of [['←', [-1, 0]], ['↑', [0, -1]], ['→', [1, 0]], ['↓', [0, 1]]]) opts.append(btn(l, () => { c.dirv = screenDir(d); A.toast('Длина: лазер или ⌨', true); sync(); }, c.dirv && dot(c.dirv, screenDir(d)) > 0.99 ? 'on' : ''));
      opts.append(btn('⌨', () => A.keypad('м', (n) => takeNumber(n))));
      opts.append(btn('↶ Точка', () => { c.pts.pop(); c.meas.pop(); if (!c.pts.length) c.step = 0; sync(); A.draw(); }));
      if (c.pts.length >= 3) opts.append(btn('◯ Замкнуть', () => finishLine(true)));
      opts.append(btn('✓ Готово', () => finishLine(false), 'end'));
    }
    if (c.name === 'mirror') opts.append(btn(E.mirrorKeep ? '✓ Оставить исходный' : '✕ Исходный удалить', () => { E.mirrorKeep = !E.mirrorKeep; sync(); }, 'on'));
    if (c.name === 'offset' && c.step === 0) { for (const d of [0.1, 0.2, 0.3]) opts.append(btn(A.fmt(d), () => takeNumber(d))); opts.append(btn('⌨', () => A.keypad('м', (n) => takeNumber(n)))); }
    if (c.name === 'insert' && c.step === 0) {
      for (const [l, t] of [['↰ Налево', 90], ['↑ Прямо', 0], ['↱ Направо', -90]]) opts.append(btn(l, () => { c.dir = (P, k) => angDeg(dirv(P, k)) + t; c.step = 1; sync(); }));
    }
    if (c.name === 'insert' && c.step === 1) opts.append(btn('⌨', () => A.keypad('м', (n) => takeNumber(n))));
    if (c.name === 'bump') {
      opts.append(btn(E.inward ? '▣ В комнату' : '▢ Наружу (ниша)', () => { E.inward = !E.inward; sync(); }, 'on'));
      if (c.step >= 1) opts.append(btn('⌨', () => A.keypad('м', (n) => takeNumber(n))));
    }
    if (c.name === 'len') opts.append(btn('⌨', () => A.keypad('м', (n) => takeNumber(n))));
    if (!(c.name === 'line' && c.step === 1)) opts.append(btn(c.name === 'copy' || c.name === 'draw' || c.name === 'trim' || c.name === 'extend' || c.name === 'fillet' || c.name === 'offset' ? '✓ Готово' : '✕ Отмена', () => endCmd(), 'end'));
  }
  if ((!c || c.name === 'draw') && E.post) {
    const post = E.post;
    opts.append(btn('⇄ Другая сторона', () => { E.post = null; A.doUndo(); placePath(post.path, post.meas, post.ends, !post.flip); sync(); }));
    opts.append(btn('Отдельной линией', () => { E.post = null; A.doUndo(); placePath(post.path, post.meas, [null, null]); sync(); }));
    opts.append(btn('✓', () => { E.post = null; sync(); }, 'end'));
  }
  // действия с выбранной стеной
  const ops = $('edOps'); ops.innerHTML = '';
  const r = sel1(), wall = r && r.t !== 'ln';
  if (wall && !c) {
    ops.append(btn('<b>⚓</b>' + (E.anchor === 'end' ? 'конец' : 'начало'), () => { E.anchor = E.anchor === 'end' ? 'start' : 'end'; sync(); A.draw(); }, 'on'));
    ops.append(btn('<b>↔</b>Длина', () => { startCmd('len'); A.keypad('м', (n) => takeNumber(n)); }));
    ops.append(btn('<b>⟲</b>90°', () => wallOp((P, k) => opRot(P, k, 90, E.anchor), 'Повернуто налево на 90°')));
    ops.append(btn('<b>⟳</b>90°', () => wallOp((P, k) => opRot(P, k, -90, E.anchor), 'Повернуто направо на 90°')));
    ops.append(btn('<b>⟲</b>45°', () => wallOp((P, k) => opRot(P, k, 45, E.anchor), 'Повернуто на 45°')));
    ops.append(btn('<b>⟳</b>45°', () => wallOp((P, k) => opRot(P, k, -45, E.anchor), 'Повернуто на −45°')));
    ops.append(btn('<b>⇄</b>Налево↔', () => wallOp((P, k) => opFlip(P, k, E.anchor), 'Повернуто в другую сторону')));
    ops.append(btn('<b>∠</b>Угол', () => startCmd('angle')));
    ops.append(btn('<b>∠</b>Угол ⌨', () => A.keypad('°', (n, dir) => wallOp((P, k) => {
      const ref = hasW(P, k - 1) ? angDeg(dirv(P, k - 1)) : angDeg(dirv(P, k));
      const want = ref + (dir || 1) * n, cur = angDeg(dirv(P, k));
      opRot(P, k, normA(want - cur), E.anchor);
    }, `Угол к предыдущей стене ${fmtA(n)}°`), true)));
    ops.append(btn('<b>✂</b>Разбить', () => startCmd('split')));
    ops.append(btn('<b>＋</b>Стена', () => startCmd('insert')));
    ops.append(btn('<b>⊓</b>Выступ', () => startCmd('bump')));
    ops.append(btn('<b>🗑</b>Стену', () => wallOp((P, k) => (opDelete(P, k) ? undefined : false), 'Стена удалена, соседние сошлись в угол')));
    ops.append(btn('<b>⬚</b>Комната', () => selectRoom()));
    const it = r.t === 'sk' ? byId(r.id) : null;
    ops.append(btn(`<b>◯</b>${it && it.closed ? 'Разомкн.' : 'Замкнуть'}`, () => toggleClosed()));
    ops.append(btn('<b>✕</b>Комнату', () => deleteRoom(), 'danger'));
    if (r.t === 'dw') ops.append(btn('<b>↻</b>Заново', () => { const k = r.key; A.setTool('walls'); A.startEditDraw(k); }));
  } else if (E.sel.length > 1 && !c) {
    ops.append(btn('<b>🗑</b>Удалить', () => deleteSel(), 'danger'));
    ops.append(btn('<b>✕</b>Снять', () => { E.sel = []; sync(); A.draw(); }));
  }
  ops.hidden = !ops.children.length;
  document.documentElement.style.setProperty('--edH', bar.offsetHeight + 'px');
}
/** экранное направление → мировое (учитывает поворот плана) */
function screenDir(d) {
  const c = { x: 200, y: 200 }, a = A.screenToWorld(c.x, c.y), b = A.screenToWorld(c.x + d[0] * 100, c.y + d[1] * 100);
  return unit([b.x - a.x, b.y - a.y]);
}
function selectRoom() {
  const r = sel1(); if (!r) return;
  if (r.t === 'sk') { const it = byId(r.id), P = poly(it); E.sel = Array.from({ length: wcount(P) }, (_, k) => ({ t: 'sk', id: it.id, k })); }
  else if (r.t === 'dw') { const W = A.wallsOf(), s = W.byKey.get(r.key), room = W.rooms.find((q) => q.no === s.room); E.sel = room.segs.map((q) => ({ t: 'dw', key: q.key })); }
  sync(); A.draw();
}
function toggleClosed() {
  const r = sel1(); if (!r) return;
  change(() => {
    const e = editable(r); if (!e) return false;
    const P = poly(e.it);
    if (P.closed) { P.closed = false; P.V.push(P.V[0].slice()); }
    else if (P.V.length > 3 && len(sub(P.V[P.V.length - 1], P.V[0])) * A.unitM() < 0.02) { P.V.pop(); P.closed = true; dirty(P, wcount(P) - 1); }
    else { if (P.V.length < 3) return false; P.closed = true; P.L.push({ dirty: true }); }
    commit(e.it, P); return true;
  }, 'Готово');
}
function deleteRoom() {
  const r = sel1(); if (!r) return;
  change(() => {
    let it = null;
    if (r.t === 'dw') { const e = convertRoom(r.key); it = e?.it; } else it = byId(r.id);
    if (!it) return false;
    if (it.replaces != null) A.S.items.push({ id: A.uid(), kind: 'hide', pi: it.replaces, block: it.block, floor: it.floor, t: Date.now() });
    A.S.items = A.S.items.filter((i) => i !== it && !(i.kind === 'open' && i.key?.startsWith(`sk:${it.id}:`)));
    E.sel = []; return true;
  }, 'Комната удалена (вернуть — «Отменить»)');
}
function deleteSel() {
  change(() => {
    convertSel();
    const groups = new Map();
    for (const r of E.sel) {
      if (r.t === 'ln') { A.S.items = A.S.items.filter((i) => i.id !== r.id); continue; }
      const e = editable(r); if (!e) continue;
      if (!groups.has(e.it)) groups.set(e.it, []);
      groups.get(e.it).push(e.k);
    }
    for (const [it, ks] of groups) {
      let P = poly(it);
      if (ks.length >= wcount(P)) { if (it.replaces != null) A.S.items.push({ id: A.uid(), kind: 'hide', pi: it.replaces, block: it.block, floor: it.floor, t: Date.now() }); A.S.items = A.S.items.filter((i) => i !== it); continue; }
      ks.sort((x, y) => y - x);
      for (const k of ks) { const Q = poly(it); if (withRot(Q, k, (R, kk) => opDelete(R, kk))) commit(it, Q); }
      P = null;
    }
    E.sel = []; return true;
  }, 'Удалено');
}
function bindUI() {
  const cmds = $('edCmds'); if (!cmds) return;
  const list = [
    ['single', '🔗', 'Соседи'], ['draw', '✍', 'Дорисовать'], ['frame', '⬚', 'Рамка'], ['line', '╱', 'Линия'], ['move', '✥', 'Перенести'], ['copy', '⧉', 'Копия'], ['rotate', '⟳', 'Повернуть'],
    ['mirror', '⇋', 'Зеркало'], ['trim', '✂', 'Обрезать'], ['extend', '⇥', 'Удлинить'], ['fillet', '⌐', 'Сопряж.'], ['offset', '∥', 'Подобие'],
    ['dim', '↔', 'Размер'], ['all', '⛶', 'Всё'], ['undo', '↶', 'Отмена'], ['redo', '↷', 'Повтор'], ['exit', '✓', 'Выход'],
  ];
  for (const [name, ic, label] of list) {
    cmds.append(btn(`<b>${ic}</b>${label}`, () => {
      if (name === 'line') { if (E.cmd?.name === 'line') finishLine(false); else startCmd('line'); return; }
      if (name === 'dim') { exit('line'); return; }
      if (name === 'all') { $('btnFit').click(); return; }
      if (name === 'single') { E.single = !E.single; A.S.settings.edSingle = E.single; A.save(); syncSingle(); A.toast(E.single ? 'Тянется только эта стена — соседние стоят на месте' : 'Соседние стены тянутся вместе', true); return; }
      if (name === 'undo') { A.doUndo(); return; }
      if (name === 'redo') { A.doRedo(); return; }
      if (name === 'exit') { exit(); return; }
      if (E.cmd?.name === name) { endCmd(); return; }
      startCmd(name);
    }, name === 'exit' ? 'exit' : ''));
    cmds.lastChild.dataset.cmd = name;
  }
}
function syncSingle() {
  const b = [...$('edCmds').children].find((x) => x.dataset.cmd === 'single'); if (!b) return;
  b.innerHTML = E.single ? '<b>✂</b>Одна' : '<b>🔗</b>Соседи';
  b.classList.toggle('on', !!E.single);
}
let prevTool = 'walls';
function enter() {
  const S = A.S;
  if (S.tool === 'edit') { exit(); return; }
  prevTool = S.tool === 'edit' ? 'walls' : S.tool;
  const keep = S.tool === 'walls' && S.selSeg ? [{ t: 'dw', key: S.selSeg }] : [];
  A.setTool('edit');
  E.sel = keep; E.cmd = null;
  sync(); A.draw();
  A.hint('Правка: нажмите на стену — ручки ■ (угол) ▲ (сдвиг). Внизу команды, как в AutoCAD');
}
/** выйти из правки сразу в замер: изменённая комната с «?» — меряем её стены по очереди */
function exitToMeasure() {
  const it = E.last ? byId(E.last) : null;
  exit('walls');
  if (it && it.dirs && it.lens.some((l) => l == null)) { A.measureSketch(it, it.lens.findIndex((l) => l == null)); return; }
  A.hint('Замер стен: нажмите на комнату');
}
function exit(to) {
  E.cmd = null; E.sel = []; E.drag = null; E.last = null;
  A.setTool(to || (prevTool === 'edit' ? 'walls' : prevTool) || 'walls');
  sync();
}
export function initEditor(api) {
  A = api;
  bindUI();
  E.single = !!A.S.settings.edSingle; syncSingle();
  return { E, tap, down, move, up, measure: takeNumber, draw: drawOverlay, sync, enter, exit, cancelDrag: () => { E.drag = null; E.dyn = null; }, cleanSel: () => { cleanSel(); E.cmd = null; sync(); } };
}
