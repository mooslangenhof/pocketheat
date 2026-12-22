
// PocketHeat F2 heated lunch box — small WebGL2 renderer + procedural model (units: mm)
(function (root) {
'use strict';
// ---------------- math ----------------
const M = {
  I() { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; },
  mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; },
  T(x, y, z) { const m = M.I(); m[12] = x; m[13] = y; m[14] = z; return m; },
  S(x, y, z) { const m = M.I(); m[0] = x; m[5] = y; m[10] = z; return m; },
  RX(a) { const m = M.I(), c = Math.cos(a), s = Math.sin(a); m[5] = c; m[6] = s; m[9] = -s; m[10] = c; return m; },
  RY(a) { const m = M.I(), c = Math.cos(a), s = Math.sin(a); m[0] = c; m[2] = -s; m[8] = s; m[10] = c; return m; },
  RZ(a) { const m = M.I(), c = Math.cos(a), s = Math.sin(a); m[0] = c; m[1] = s; m[4] = -s; m[5] = c; return m; },
  persp(f, asp, n, fa) { const t = 1 / Math.tan(f / 2), m = new Float32Array(16); m[0] = t / asp; m[5] = t; m[10] = (fa + n) / (n - fa); m[11] = -1; m[14] = 2 * fa * n / (n - fa); return m; },
  ortho(l, r, b, t, n, f) { const m = M.I(); m[0] = 2 / (r - l); m[5] = 2 / (t - b); m[10] = -2 / (f - n); m[12] = -(r + l) / (r - l); m[13] = -(t + b) / (t - b); m[14] = -(f + n) / (f - n); return m; },
  lookAt(e, c, u) {
    let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2]; let l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
    let xx = u[1] * zz - u[2] * zy, xy = u[2] * zx - u[0] * zz, xz = u[0] * zy - u[1] * zx; l = Math.hypot(xx, xy, xz); xx /= l; xy /= l; xz /= l;
    const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    const m = M.I();
    m[0] = xx; m[4] = xy; m[8] = xz; m[1] = yx; m[5] = yy; m[9] = yz; m[2] = zx; m[6] = zy; m[10] = zz;
    m[12] = -(xx * e[0] + xy * e[1] + xz * e[2]); m[13] = -(yx * e[0] + yy * e[1] + yz * e[2]); m[14] = -(zx * e[0] + zy * e[1] + zz * e[2]);
    return m;
  },
  nrm(m) { // inverse-transpose of upper 3x3
    const a = m[0], b = m[4], c = m[8], d = m[1], e = m[5], f = m[9], g = m[2], h = m[6], i = m[10];
    const A = e * i - f * h, B = -(d * i - f * g), Cc = d * h - e * g, det = a * A + b * B + c * Cc;
    const id = 1 / det;
    return new Float32Array([A * id, B * id, Cc * id, -(b * i - c * h) * id, (a * i - c * g) * id, -(a * h - b * g) * id, (b * f - c * e) * id, -(a * f - c * d) * id, (a * e - b * d) * id]);
  },
  xf(m, p) { const x = p[0], y = p[1], z = p[2]; const w = m[3] * x + m[7] * y + m[11] * z + m[15]; return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w, (m[2] * x + m[6] * y + m[10] * z + m[14]) / w]; }
};
const lerp = (a, b, t) => a + (b - a) * t;
const FB = () => root.PH3D_FONT_B || 'PopB', FM = () => root.PH3D_FONT_M || 'PopM';
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const srgb = h => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => Math.pow(v / 255, 2.2)); };

// ---------------- geometry builders ----------------
function G() { return { p: [], n: [], c: [], i: [] }; }
function vtx(g, x, y, z, nx, ny, nz, col) { const l = Math.hypot(nx, ny, nz) || 1; g.p.push(x, y, z); g.n.push(nx / l, ny / l, nz / l); g.c.push(col[0], col[1], col[2], col[3] == null ? 1 : col[3]); return g.p.length / 3 - 1; }
function perim(a, b, R, nc, cx = 0, cz = 0) {
  const out = [], ax = a - R, bz = b - R;
  for (const [x, z, a0] of [[ax, bz, 0], [-ax, bz, Math.PI / 2], [-ax, -bz, Math.PI], [ax, -bz, 1.5 * Math.PI]])
    for (let i = 0; i <= nc; i++) { const t = a0 + i / nc * Math.PI / 2; out.push([cx + x, cz + z, Math.cos(t), Math.sin(t)]); }
  return out;
}
// prof entries: [r, y, nr, ny, color?]
function lathe(g, per, prof, col) {
  const base = g.p.length / 3, J = prof.length, P = per.length;
  for (const [px, pz, nx, nz] of per) for (const q of prof) vtx(g, px + nx * q[0], q[1], pz + nz * q[0], nx * q[2], q[3], nz * q[2], q[4] || col);
  for (let i = 0; i < P; i++) { const i2 = (i + 1) % P; for (let j = 0; j < J - 1; j++) { const a = base + i * J + j, b = base + i2 * J + j, c = base + i2 * J + j + 1, d = base + i * J + j + 1; g.i.push(a, b, c, a, c, d); } }
}
function coreCap(g, a, b, R, y, up, col, cx = 0, cz = 0) {
  const ax = a - R, bz = b - R; if (ax <= 0.01 && bz <= 0.01) return;
  const s = up ? 1 : -1, v = [[ax, bz], [-ax, bz], [-ax, -bz], [ax, -bz]].map(([x, z]) => vtx(g, cx + x, y, cz + z, 0, s, 0, col));
  g.i.push(v[0], v[1], v[2], v[0], v[2], v[3]);
}
const Pr = {
  line(pr, r0, y0, r1, y1, nr, ny, n = 1, col) { for (let i = 0; i <= n; i++) pr.push([lerp(r0, r1, i / n), lerp(y0, y1, i / n), nr, ny, col]); },
  arc(pr, cr, cy, rad, a0, a1, n, inv, col) { for (let i = 0; i <= n; i++) { const a = lerp(a0, a1, i / n), c = Math.cos(a), s = Math.sin(a); pr.push([cr + rad * c, cy + rad * s, inv ? -c : c, inv ? -s : s, col]); } }
};
function sdRR(x, z, a, b, R) { const qx = Math.abs(x) - a + R, qz = Math.abs(z) - b + R; return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - R; }
function rayHit(ox, oz, dx, dz, s) { let lo = 0, hi = 600; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (sdRR(ox + dx * m - s.cx, oz + dz * m - s.cz, s.a, s.b, s.R) < 0) lo = m; else hi = m; } return lo; }
function annulus(g, y, outer, hole, N, col) {
  const base = g.p.length / 3;
  for (let k = 0; k < N; k++) {
    const f = k / N * Math.PI * 2, dx = Math.cos(f), dz = Math.sin(f);
    const t1 = rayHit(hole.cx, hole.cz, dx, dz, hole), t2 = rayHit(hole.cx, hole.cz, dx, dz, outer);
    vtx(g, hole.cx + dx * t1, y, hole.cz + dz * t1, 0, 1, 0, col); vtx(g, hole.cx + dx * t2, y, hole.cz + dz * t2, 0, 1, 0, col);
  }
  for (let k = 0; k < N; k++) { const k2 = (k + 1) % N, a = base + k * 2, b = base + k * 2 + 1, c = base + k2 * 2 + 1, d = base + k2 * 2; g.i.push(a, b, c, a, c, d); }
}
// simple disc (feet)
function disc(g, cx, cz, r, y0, y1, col) {
  const per = perim(r, r, r, 6, cx, cz), pr = [];
  Pr.line(pr, 0, y0, r - 0.6, y0, 0, -1); Pr.arc(pr, r - 0.6, y0 + 0.6, 0.6, -Math.PI / 2, 0, 2); Pr.line(pr, r, y0 + 0.6, r, y1, 1, 0);
  lathe(g, per, pr, col);
}

// ---------------- model ----------------
const D = {
  L: 240, W: 125, R: 26,
  baseTop: 40, seamTop: 43, deck: 60, lidTop: 72,
  well: { cx: -24, cz: 0, a: 86, b: 48, R: 18 }, floorY: 8,
  pot: { cx: -24, cz: 0, a: 81, b: 43, R: 15 },
  pod: { cx: 84, cz: 23, a: 17, b: 25, R: 17 },
  win: { cx: 66, cz: 23, sx: 76, sz: 58 }
};
const WHITE = [1, 1, 1, 1];
function buildModel() {
  const a = D.L / 2, b = D.W / 2, R = D.R;
  const parts = {};
  // gray base shell
  { const g = G(), per = perim(a, b, R, 24), pr = [];
    Pr.line(pr, 0, 0, R - 9, 0, 0, -1); Pr.arc(pr, R - 9, 9, 9, -Math.PI / 2, 0, 8); Pr.line(pr, R, 9, R, D.baseTop, 1, 0, 2);
    pr.push([R, D.baseTop, 0, 1]); Pr.line(pr, R, D.baseTop, R - 3, D.baseTop, 0, 1);
    lathe(g, per, pr, WHITE); coreCap(g, a, b, R, 0, false, WHITE);
    for (const [x, z] of [[-86, -40], [86, -40], [-86, 40], [86, 40]]) disc(g, x, z, 8, -2.2, 0.2, [0.25, 0.25, 0.25, 1]);
    parts.base = g; }
  // white insert: seam ring + walls + deck edge fillet
  { const g = G(), per = perim(a, b, R, 24), pr = [];
    Pr.line(pr, R - 3, D.baseTop, R, D.baseTop, 0, -1); pr.push([R, D.baseTop, 1, 0]); Pr.line(pr, R, D.baseTop, R, D.seamTop, 1, 0);
    pr.push([R, D.seamTop, 0, 1]); Pr.line(pr, R, D.seamTop, R - 3, D.seamTop, 0, 1); pr.push([R - 3, D.seamTop, 1, 0]);
    Pr.line(pr, R - 3, D.seamTop, R - 3, D.deck - 3, 1, 0, 2); Pr.arc(pr, R - 6, D.deck - 3, 3, 0, Math.PI / 2, 5);
    lathe(g, per, pr, WHITE);
    annulus(g, D.deck, { cx: 0, cz: 0, a: a - 6, b: b - 6, R: R - 6 }, D.well, 360, WHITE);
    // well walls
    const w = D.well, wp = perim(w.a, w.b, w.R, 20, w.cx, w.cz), wr = [];
    Pr.arc(wr, w.R - 2, D.deck - 2, 2, 0, Math.PI / 2, 4, false); wr.reverse();
    wr.length = 0; wr.push([w.R, D.deck, -1, 0]); Pr.line(wr, w.R, D.deck, w.R, D.floorY + 5, -1, 0, 3);
    Pr.arc(wr, w.R - 5, D.floorY + 5, 5, 0, -Math.PI / 2, 6, true);
    lathe(g, wp, wr, WHITE);
    parts.insert = g; }
  // heating plate (well floor)
  { const g = G(), w = D.well, wp = perim(w.a, w.b, w.R, 20, w.cx, w.cz), pr = [];
    Pr.line(pr, 0, D.floorY, w.R - 5, D.floorY, 0, 1); lathe(g, wp, pr, WHITE); coreCap(g, w.a, w.b, w.R, D.floorY, true, WHITE, w.cx, w.cz);
    parts.plate = g; }
  // control pod (rim + glass)
  { const p = D.pod, per = perim(p.a, p.b, p.R, 18, p.cx, p.cz);
    const g = G(), pr = []; Pr.line(pr, p.R - 2.2, D.deck + 10.5, p.R - 1.2, D.deck + 10.5, 0, 1); Pr.arc(pr, p.R - 1.2, D.deck + 9.3, 1.2, Math.PI / 2, 0, 3); Pr.line(pr, p.R, D.deck + 9.3, p.R, D.deck - 0.5, 1, 0, 2);
    lathe(g, per, pr, WHITE); parts.podRim = g;
    const g2 = G(), pr2 = []; Pr.line(pr2, 0, D.deck + 10.6, p.R - 2, D.deck + 10.6, 0, 1); lathe(g2, per, pr2, WHITE); coreCap(g2, p.a, p.b, p.R, D.deck + 10.6, true, WHITE, p.cx, p.cz); parts.podGlass = g2; }
  // stainless pot
  { const p = D.pot, per = perim(p.a, p.b, p.R, 20, p.cx, p.cz), pr = [], Rr = p.R, t = 1.5, top = 57.5, fl = 11, bot = 9.5;
    Pr.line(pr, 0, fl, Rr - t - 5, fl, 0, 1); Pr.arc(pr, Rr - t - 5, fl + 5, 5, -Math.PI / 2, 0, 6, true);
    Pr.line(pr, Rr - t, fl + 5, Rr - t, top, -1, 0, 3); Pr.arc(pr, Rr - t / 2, top, t / 2, Math.PI, Math.PI / 2, 3);
    Pr.line(pr, Rr - t / 2, top + t / 2, Rr + 2.4, top + t / 2, 0, 1); Pr.arc(pr, Rr + 2.4, top, t / 2, Math.PI / 2, -Math.PI / 2, 4);
    Pr.line(pr, Rr + 2.4, top - t / 2, Rr, top - t / 2, 0, -1); pr.push([Rr, top - t / 2, 1, 0]);
    Pr.line(pr, Rr, top - t / 2, Rr, bot + 6, 1, 0, 3); Pr.arc(pr, Rr - 6, bot + 6, 6, 0, -Math.PI / 2, 6); Pr.line(pr, Rr - 6, bot, 0, bot, 0, -1);
    const g = G(); lathe(g, per, pr, WHITE); coreCap(g, p.a, p.b, p.R, fl, true, WHITE, p.cx, p.cz); coreCap(g, p.a, p.b, p.R, bot, false, WHITE, p.cx, p.cz);
    parts.pot = g; }
  // inner (seal) lid with orange slider
  { const p = D.pot, A = p.a + 3, B = p.b + 3, Rr = p.R + 2, per = perim(A, B, Rr, 20, p.cx, p.cz), pr = [], y0 = 58.2, y1 = 64.5;
    Pr.line(pr, 0, y1, Rr - 3, y1, 0, 1); Pr.arc(pr, Rr - 3, y1 - 3, 3, Math.PI / 2, 0, 5); Pr.line(pr, Rr, y1 - 3, Rr, y0, 1, 0); pr.push([Rr, y0, 0, -1]); Pr.line(pr, Rr, y0, 0, y0, 0, -1);
    const g = G(); lathe(g, per, pr, WHITE); coreCap(g, A, B, Rr, y1, true, WHITE, p.cx, p.cz); coreCap(g, A, B, Rr, y0, false, WHITE, p.cx, p.cz);
    parts.seal = g;
    const sp = perim(8, 23, 8, 10, p.cx - 62, p.cz), sr = [], g2 = G();
    Pr.line(sr, 0, y1 + 3, 6.5, y1 + 3, 0, 1); Pr.arc(sr, 6.5, y1 + 1.5, 1.5, Math.PI / 2, 0, 3); Pr.line(sr, 8, y1 + 1.5, 8, y1 - 0.5, 1, 0);
    lathe(g2, sp, sr, WHITE); coreCap(g2, 8, 23, 8, y1 + 3, true, WHITE, p.cx - 62, p.cz); parts.sealTab = g2; }
  // gray outer lid (hollow shell) + clips + slider
  { const g = G(), per = perim(a, b, R, 24), pr = [], t = 2.5, top = D.lidTop, y0 = D.seamTop;
    Pr.line(pr, 0, top, R - 9, top, 0, 1, 2); Pr.arc(pr, R - 9, top - 9, 9, Math.PI / 2, 0, 9); Pr.line(pr, R, top - 9, R, y0, 1, 0, 2);
    pr.push([R, y0, 0, -1]); Pr.line(pr, R, y0, R - t, y0, 0, -1); pr.push([R - t, y0, -1, 0]);
    Pr.line(pr, R - t, y0, R - t, top - 9, -1, 0, 2); Pr.arc(pr, R - 9, top - 9, 9 - t, 0, Math.PI / 2, 6, true); Pr.line(pr, R - 9, top - t, 0, top - t, 0, -1);
    lathe(g, per, pr, WHITE); coreCap(g, a, b, R, top, true, WHITE); coreCap(g, a, b, R, top - t, false, WHITE);
    parts.lid = g;
    const c = G();
    for (const sx of [-1, 1]) { const cp = perim(4.5, 25, 4.4, 8, sx * (a + 2.5), 0), cr = [];
      Pr.line(cr, 0, 64, 2.4, 64, 0, 1); Pr.arc(cr, 2.4, 62, 2, Math.PI / 2, 0, 3); Pr.line(cr, 4.4, 62, 4.4, 33, 1, 0, 2); Pr.arc(cr, 2.4, 33, 2, 0, -Math.PI / 2, 3); Pr.line(cr, 2.4, 31, 0, 31, 0, -1);
      lathe(c, cp, cr, WHITE); coreCap(c, 4.5, 25, 4.4, 64, true, WHITE, sx * (a + 2.5), 0); coreCap(c, 4.5, 25, 4.4, 31, false, WHITE, sx * (a + 2.5), 0); }
    parts.clips = c;
    const s = G(), sp = perim(19, 28, 12, 12, 0, D.win.cz), sr = [];
    Pr.line(sr, 0, top + 2.6, 10.5, top + 2.6, 0, 1); Pr.arc(sr, 10.5, top + 1.1, 1.5, Math.PI / 2, 0, 3); Pr.line(sr, 12, top + 1.1, 12, top - 0.6, 1, 0);
    lathe(s, sp, sr, WHITE); coreCap(s, 19, 28, 12, top + 2.6, true, WHITE, 0, D.win.cz); parts.slider = s; }
  return parts;
}

// food height-field that sits inside the pot
function buildFood() {
  const p = D.pot, A = p.a - 1.5, B = p.b - 1.5, Rr = p.R - 1.5, NX = 210, NZ = 116;
  const h = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };
  const noise = (x, z) => Math.sin(x * 0.9 + Math.sin(z * 0.7)) * Math.cos(z * 1.1 + x * 0.3) * 0.5 + 0.5;
  const balls = [[16, -10, 12.5], [40, 12, 12], [12, 19, 11]];
  const broc = []; for (let k = 0; k < 9; k++) broc.push([56 + Math.cos(k * 2.4) * (k ? 7 + k % 3 * 2 : 0), -20 + Math.sin(k * 2.4) * (k ? 7 + k % 3 * 2 : 0), 6.5 + (k % 3)]);
  const carrots = [[56, 22, 9], [72, 30, 8.5], [68, 6, 8]];
  const C = { rice: [0.86, 0.82, 0.70, 0.75], rice2: [0.74, 0.69, 0.56, 0.8], meat: [0.17, 0.07, 0.03, 0.5], sauce: [0.26, 0.04, 0.018, 0.22], broc: [0.07, 0.24, 0.05, 0.7], broc2: [0.15, 0.38, 0.08, 0.7], car: [0.78, 0.25, 0.03, 0.5], carL: [0.95, 0.5, 0.15, 0.5] };
  function sample(x, z) {
    // rice bed everywhere, domed toward the left
    const m = Math.max(0, 1 - Math.pow((x + 30) / 70, 2) - Math.pow(z / 46, 2));
    const grain = Math.abs(Math.sin(x * 2.3 + Math.sin(z * 2.9))) * Math.abs(Math.cos(z * 2.1 - x * 0.7));
    let y = 45 + 7 * Math.pow(m, 0.7) + 0.9 * grain + 0.9 * noise(x * 0.45, z * 0.45);
    const gc = clamp(grain * 1.3 + 0.1 * noise(x * 3, z * 3), 0, 1);
    let col = [lerp(C.rice2[0], C.rice[0], gc), lerp(C.rice2[1], C.rice[1], gc), lerp(C.rice2[2], C.rice[2], gc), 0.8];
    const mixc = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t)];
    const ss = (e0, e1, v) => { const t = clamp((v - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
    const feat = (yy, c) => { const t = ss(-0.7, 0.7, yy - y); const k = 1.6, h = Math.max(k - Math.abs(yy - y), 0) / k; y = Math.max(y, yy) + h * h * k * 0.25; col = mixc(col, c, t); };
    for (const [bx, bz, r] of balls) { const d = Math.hypot(x - bx, z - bz); col = mixc(col, C.sauce, ss(r + 4.5, r + 1, d) * 0.9); feat(46 + Math.sqrt(Math.max(0, r * r - d * d)) * 0.95 - (d > r ? (d - r) * 2 : 0), mixc(C.sauce, C.meat, ss(r * 0.9, r * 0.5, d))); }
    for (const [bx, bz, r] of broc) { const d = Math.hypot(x - bx, z - bz); feat(50.5 + Math.sqrt(Math.max(0, r * r - d * d)) * 0.9 - (d > r ? (d - r) * 2 : 0) + 0.6 * Math.sin(x * 3) * Math.sin(z * 3), mixc(C.broc, C.broc2, ss(r, r * 0.4, d))); }
    for (const [bx, bz, r] of carrots) { const d = Math.hypot(x - bx, z - bz); feat(50 - Math.max(0, d - r + 1.2) * 2.2, mixc(C.car, C.carL, ss(r * 0.7, r * 0.3, d))); }
    return [y, col];
  }
  const g = G(), H = [], COL = [], XS = [], ZS = [];
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
    let x = lerp(-A, A, i / NX), z = lerp(-B, B, j / NZ);
    const sd = sdRR(x, z, A, B, Rr);
    if (sd > -0.2) { // pull onto the wall
      const e = 0.01, gx = (sdRR(x + e, z, A, B, Rr) - sdRR(x - e, z, A, B, Rr)) / (2 * e), gz = (sdRR(x, z + e, A, B, Rr) - sdRR(x, z - e, A, B, Rr)) / (2 * e);
      const gl = Math.hypot(gx, gz) || 1; x -= gx / gl * (sd + 0.2); z -= gz / gl * (sd + 0.2);
    }
    const [y, col] = sample(x, z); const edge = Math.max(0, 1 + sdRR(x, z, A, B, Rr) / 6);
    XS.push(x); ZS.push(z); H.push(lerp(y, 43.5, Math.min(1, edge * edge))); COL.push(col);
  }
  const idx = (i, j) => j * (NX + 1) + i;
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
    const i0 = Math.max(0, i - 1), i1 = Math.min(NX, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(NZ, j + 1);
    const dx = XS[idx(i1, j)] - XS[idx(i0, j)], dz = ZS[idx(i, j1)] - ZS[idx(i, j0)];
    const hx = (H[idx(i1, j)] - H[idx(i0, j)]) / (dx || 1), hz = (H[idx(i, j1)] - H[idx(i, j0)]) / (dz || 1);
    vtx(g, XS[idx(i, j)] + p.cx, H[idx(i, j)], ZS[idx(i, j)] + p.cz, -hx, 1, -hz, COL[idx(i, j)]);
  }
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const a = idx(i, j), b = idx(i + 1, j), c = idx(i + 1, j + 1), d = idx(i, j + 1); g.i.push(a, b, c, a, c, d); }
  return g;
}

// ---------------- textures (2D canvas) ----------------
function rr(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }
function drawPanel(c, x, y, w, h, on, emissive) {
  // stadium-shaped black glass panel; long axis = canvas y
  c.save();
  if (!emissive) {
    rr(c, x, y, w, h, w / 2); c.fillStyle = '#0B0D11'; c.fill();
    const gl = c.createLinearGradient(x, y, x + w, y + h); gl.addColorStop(0, 'rgba(255,255,255,0.10)'); gl.addColorStop(0.5, 'rgba(255,255,255,0)'); c.fillStyle = gl; c.fill();
    c.strokeStyle = 'rgba(200,205,215,0.85)'; c.lineWidth = w * 0.035; c.lineCap = 'round';
    const ic = (cx, cy) => { c.beginPath(); c.arc(cx, cy, w * 0.11, -Math.PI / 2 + 0.75, -Math.PI / 2 - 0.75 + Math.PI * 2); c.stroke(); c.beginPath(); c.moveTo(cx, cy - w * 0.15); c.lineTo(cx, cy - w * 0.02); c.stroke(); };
    ic(x + w * 0.32, y + h * 0.73);
    const mc = [x + w * 0.68, y + h * 0.73]; c.beginPath(); c.arc(mc[0], mc[1], w * 0.12, 0, Math.PI * 2); c.stroke();
    for (let k = -1; k <= 1; k++) { c.beginPath(); c.moveTo(mc[0] - w * 0.06, mc[1] + k * w * 0.05); c.lineTo(mc[0] + w * 0.06, mc[1] + k * w * 0.05); c.stroke(); }
  }
  // LEDs + display
  for (let k = 0; k < 4; k++) { c.beginPath(); c.arc(x + w * (0.2 + k * 0.2), y + h * 0.47, w * 0.035, 0, Math.PI * 2); c.fillStyle = emissive ? (on ? '#FF4A1C' : '#000') : (on ? '#FF6A3C' : '#1B2130'); c.fill(); }
  rr(c, x + w * 0.3, y + h * 0.13, w * 0.4, h * 0.2, w * 0.03); c.fillStyle = emissive ? '#000' : '#111620'; c.fill();
  if (on && root.PH3D_DISPLAY) { c.font = `700 ${Math.round(h * 0.17)}px ${FB()}, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = emissive ? '#BFD4FF' : '#DDE6FF'; c.fillText(root.PH3D_DISPLAY, x + w * 0.5, y + h * 0.235); }
  c.restore();
}
function makeLidTex(on, emissive) {
  const S = 8, cv = document.createElement('canvas'); cv.width = D.L * S; cv.height = D.W * S; const c = cv.getContext('2d');
  const X = x => (x + D.L / 2) * S, Z = z => (z + D.W / 2) * S;
  const w = D.win;
  if (!emissive) {
    // logo print
    c.save(); c.translate(X(-46), Z(5)); c.textBaseline = 'middle'; c.font = `700 ${26 * S}px ${FB()}, sans-serif`;
    const w1 = c.measureText('Pocket').width, w2 = c.measureText('Heat').width, tot = w1 + w2, sc = Math.min(1, 128 * S / tot); c.scale(sc, sc);
    c.fillStyle = 'rgba(244,244,242,0.96)'; c.fillText('Pocket', -tot / 2, 0); c.fillStyle = '#F07A2A'; c.fillText('Heat', -tot / 2 + w1, 0);
    c.restore();
    // window recess
    rr(c, X(w.cx - w.sx / 2), Z(w.cz - w.sz / 2), w.sx * S, w.sz * S, 26 * S); c.fillStyle = '#3A3D40'; c.fill();
    c.lineWidth = 1.6 * S; c.strokeStyle = 'rgba(20,20,22,0.55)'; c.stroke();
    c.save(); c.clip(); const ig = c.createLinearGradient(0, Z(w.cz - w.sz / 2), 0, Z(w.cz - w.sz / 2) + 8 * S); ig.addColorStop(0, 'rgba(0,0,0,0.45)'); ig.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = ig; c.fillRect(0, 0, cv.width, cv.height); c.restore();
  } else { c.fillStyle = '#000'; c.fillRect(0, 0, cv.width, cv.height); }
  const p = D.pod;
  drawPanel(c, X(p.cx - p.a + 1.5), Z(p.cz - p.b + 1.5), (p.a - 1.5) * 2 * S, (p.b - 1.5) * 2 * S, on, emissive);
  return cv;
}
function makePodTex(on, emissive) {
  const p = D.pod, S = 16, cv = document.createElement('canvas'); cv.width = p.a * 2 * S; cv.height = p.b * 2 * S; const c = cv.getContext('2d');
  c.fillStyle = emissive ? '#000' : '#0B0D11'; c.fillRect(0, 0, cv.width, cv.height);
  drawPanel(c, 1.5 * S, 1.5 * S, (p.a - 1.5) * 2 * S, (p.b - 1.5) * 2 * S, on, emissive);
  return cv;
}
function makePotTex() {
  const p = D.pot, S = 6, cv = document.createElement('canvas'); cv.width = p.a * 2 * S; cv.height = p.b * 2 * S; const c = cv.getContext('2d');
  c.font = `500 ${15 * S}px ${FM()}, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = 'rgba(205,190,160,0.55)'; c.fillText('SUS304', cv.width / 2, cv.height / 2);
  return cv;
}
function makeBottomTex() {
  const S = 6, cv = document.createElement('canvas'); cv.width = D.L * S; cv.height = D.W * S; const c = cv.getContext('2d');
  c.translate(cv.width / 2, cv.height / 2); c.scale(-1, 1);
  c.beginPath(); c.arc(0, 0, 18 * S, 0, Math.PI * 2); c.fillStyle = '#F2F2EE'; c.fill();
  c.fillStyle = '#2A2A2A'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = `700 ${3.6 * S}px ${FB()}, sans-serif`; c.fillText('PocketHeat', 0, -8 * S);
  c.font = `500 ${2.4 * S}px ${FM()}, sans-serif`;
  ['Model: F2', 'Rated power: 40W', 'Rated voltage: 7.4V', 'Battery: 7200mAh', 'Capacity: 700mL'].forEach((t, i) => c.fillText(t, 0, (-3.5 + i * 3.2) * S));
  return cv;
}

// ---------------- shaders ----------------
const VS = `#version 300 es
in vec3 aPos; in vec3 aNrm; in vec4 aCol;
uniform mat4 uModel, uView, uProj, uLVP; uniform mat3 uNM;
out vec3 vW; out vec3 vN; out vec4 vC; out vec3 vL; out vec3 vLN; out vec4 vS;
void main(){ vec4 w = uModel*vec4(aPos,1.); vW=w.xyz; vN=uNM*aNrm; vC=aCol; vL=aPos; vLN=aNrm; vS=uLVP*w; gl_Position=uProj*uView*w; }`;
const FS = `#version 300 es
precision highp float; precision highp sampler2DShadow;
in vec3 vW; in vec3 vN; in vec4 vC; in vec3 vL; in vec3 vLN; in vec4 vS; out vec4 o;
uniform vec3 uBase, uCam, uKey, uKeyC, uFill, uFillC, uRim, uRimC, uEmis; uniform float uRough, uMetal, uVR, uExpo, uEnvK, uAlpha, uSheen;
uniform sampler2D uDec, uDecE; uniform vec4 uDR; uniform float uDS, uDEK; uniform sampler2DShadow uShadow; uniform float uShadowOn;
vec3 env(vec3 d, float r){
  float w = 0.04 + r*0.55;
  vec3 c = mix(vec3(0.08,0.075,0.07), vec3(0.62,0.60,0.57), smoothstep(-0.25-w, 0.5+w, d.y));
  c += vec3(3.0,2.95,2.85) * smoothstep(0.82-w, 0.95, d.y);
  vec2 h = normalize(d.xz + 1e-5);
  float side = smoothstep(-0.35-w, 0.0, d.y) * (1. - smoothstep(0.45, 0.7+w, d.y));
  c += vec3(2.2,2.15,2.1) * smoothstep(0.80-w, 0.97, dot(h, normalize(vec2(-1.0, 0.55)))) * side;
  c += vec3(1.6,1.35,1.1) * smoothstep(0.85-w, 0.98, dot(h, normalize(vec2(1.0, 0.25)))) * side;
  c += vec3(0.9) * smoothstep(0.9-w, 0.99, dot(h, normalize(vec2(0.2, -1.0)))) * side;
  return c;
}
float D_GGX(float NdH, float a){ float a2=a*a; float d=NdH*NdH*(a2-1.)+1.; return a2/(3.14159*d*d); }
float V_SG(float NdL, float NdV, float a){ float k=a*0.5; return 0.25/((NdL*(1.-k)+k)*(NdV*(1.-k)+k)); }
vec3 envBRDF(vec3 F0, float r, float NdV){ vec4 c0=vec4(-1,-0.0275,-0.572,0.022); vec4 c1=vec4(1,0.0425,1.04,-0.04); vec4 rr=r*c0+c1; float a004=min(rr.x*rr.x, exp2(-9.28*NdV))*rr.x+rr.y; vec2 AB=vec2(-1.04,1.04)*a004+rr.zw; return F0*AB.x+AB.y; }
vec3 light(vec3 N, vec3 V, vec3 L, vec3 col, vec3 alb, float rough, float metal, vec3 F0){
  float NdL = max(dot(N,L),0.); if(NdL<=0.) return vec3(0.);
  vec3 H = normalize(L+V); float NdH=max(dot(N,H),0.), NdV=max(dot(N,V),1e-3), VdH=max(dot(V,H),0.);
  float a = max(rough*rough, 0.002); vec3 F = F0 + (1.-F0)*pow(1.-VdH,5.);
  vec3 spec = D_GGX(NdH,a)*V_SG(NdL,NdV,a)*F; vec3 kd = (1.-F)*(1.-metal);
  return (kd*alb/3.14159 + spec)*col*NdL;
}
float shadow(){
  vec3 p = vS.xyz/vS.w*0.5+0.5; if(p.x<0.||p.x>1.||p.y<0.||p.y>1.||uShadowOn<0.5) return 1.;
  float s=0.; vec2 ts=vec2(1./2048.); p.z -= 0.0012;
  for(int i=-2;i<=2;i++) for(int j=-2;j<=2;j++) s += texture(uShadow, vec3(p.xy+vec2(i,j)*ts*1.3, p.z));
  return s/25.;
}
void main(){
  vec3 alb = uBase*vC.rgb; float rough = uRough*mix(1., vC.a, uVR); float metal = uMetal;
  vec3 emis = uEmis;
  if(uDS != 0. && vLN.y*uDS > 0.8){
    vec2 uv = (vL.xz - uDR.xy)/uDR.zw + 0.5;
    if(uv.x>=0.&&uv.x<=1.&&uv.y>=0.&&uv.y<=1.){ vec4 d = texture(uDec, uv); alb = mix(alb, pow(d.rgb,vec3(2.2)), d.a); rough = mix(rough, 0.35, d.a*0.5); emis += pow(texture(uDecE, uv).rgb, vec3(2.2))*uDEK; }
  }
  vec3 N = normalize(vN); vec3 V = normalize(uCam - vW); if(dot(N,V)<0.) N = normalize(N - V*dot(N,V)*1.01);
  vec3 F0 = mix(vec3(0.04), alb, metal);
  float sh = shadow();
  vec3 c = light(N,V,normalize(uKey),uKeyC,alb,rough,metal,F0)*sh + light(N,V,normalize(uFill),uFillC,alb,rough,metal,F0) + light(N,V,normalize(uRim),uRimC,alb,rough,metal,F0);
  float NdV = max(dot(N,V),1e-3); vec3 R = reflect(-V,N);
  vec3 irr = mix(vec3(0.16,0.15,0.14), vec3(0.62,0.61,0.6), N.y*0.5+0.5);
  vec3 spE = env(R, rough) * envBRDF(F0, rough, NdV);
  float ao = mix(0.55, 1.0, sh*0.5+0.5);
  c += (irr*alb*(1.-metal) + spE*uEnvK) * ao;
  c += uSheen * pow(1.-NdV, 3.) * vec3(0.25) * (1.-metal);
  c += emis;
  c *= uExpo;
  c = (c*(2.51*c+0.03))/(c*(2.43*c+0.59)+0.14);
  o = vec4(pow(clamp(c,0.,1.), vec3(1./2.2))*uAlpha, uAlpha);
}`;
const SVS = `#version 300 es
in vec3 aPos; uniform mat4 uModel, uLVP; void main(){ gl_Position = uLVP*uModel*vec4(aPos,1.); }`;
const SFS = `#version 300 es
precision highp float; out vec4 o; void main(){ o = vec4(1.); }`;
const GVS = `#version 300 es
in vec3 aPos; uniform mat4 uView, uProj, uLVP; uniform float uGY; out vec3 vW; out vec4 vS;
void main(){ vec3 p = vec3(aPos.x, uGY, aPos.z); vW=p; vS=uLVP*vec4(p,1.); gl_Position=uProj*uView*vec4(p,1.); }`;
const GFS = `#version 300 es
precision highp float; precision highp sampler2DShadow;
in vec3 vW; in vec4 vS; out vec4 o; uniform sampler2DShadow uShadow; uniform float uGA; uniform mat4 uPM; uniform vec3 uGCol;
float sdRR(vec2 p, vec2 b, float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
void main(){
  vec3 lp = (inverse(uPM)*vec4(vW,1.)).xyz;
  float d = sdRR(lp.xz, vec2(120.,62.5), 26.); if(d>329.) discard;
  vec3 p = vS.xyz/vS.w*0.5+0.5; float s=0.; vec2 ts=vec2(1./2048.); p.z -= 0.002;
  if(p.x<0.02||p.x>0.98||p.y<0.02||p.y>0.98) s=1.; else {
  for(int i=-3;i<=3;i++) for(int j=-3;j<=3;j++) s += texture(uShadow, vec3(p.xy+vec2(i,j)*ts*2.2, p.z));
  s/=49.; }
  float ao = (1.-smoothstep(-6., 26., d))*0.75 + (1.-smoothstep(0., 70., d))*0.25;
  float fall = 1.-smoothstep(90., 330., d);
  float a = clamp((1.-s)*0.55*fall + ao*0.55, 0., 0.85) * uGA;
  o = vec4(uGCol*a, a);
}`;

function compile(gl, vs, fs) {
  const mk = (t, s) => { const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh); if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh)); return sh; };
  const p = gl.createProgram(); gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
  gl.bindAttribLocation(p, 0, 'aPos'); gl.bindAttribLocation(p, 1, 'aNrm'); gl.bindAttribLocation(p, 2, 'aCol');
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i); u[info.name] = gl.getUniformLocation(p, info.name); }
  return { p, u };
}
function upload(gl, g) {
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  const buf = (data, loc, size) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0); };
  buf(g.p, 0, 3); buf(g.n, 1, 3); buf(g.c, 2, 4);
  const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(g.i), gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return { vao, count: g.i.length };
}
function tex(gl, cv) {
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
  gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const ext = gl.getExtension('EXT_texture_filter_anisotropic'); if (ext) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  return t;
}
function blankTex(gl) { const cv = document.createElement('canvas'); cv.width = cv.height = 2; const c = cv.getContext('2d'); c.fillStyle = 'rgba(0,0,0,0)'; c.fillRect(0, 0, 2, 2); return tex(gl, cv); }

// ---------------- renderer ----------------
// perspective with an optional sideways/upward shift of the picture (cam.shift, in half-screens)
function lens(cam, asp) { const m = M.persp(cam.fov || 0.6, asp, 20, 5000); if (cam.shift) { m[8] = -cam.shift[0]; m[9] = -cam.shift[1]; } return m; }
function create(canvas, opts = {}) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: !!opts.preserve });
  if (!gl) throw new Error('WebGL2 not available');
  const prog = compile(gl, VS, FS), sprog = compile(gl, SVS, SFS), gprog = compile(gl, GVS, GFS);
  const parts = buildModel(), food = buildFood();
  const mesh = {}; for (const k in parts) mesh[k] = upload(gl, parts[k]); mesh.food = upload(gl, food);
  const plane = upload(gl, { p: [-460, 0, -400, 460, 0, -400, 460, 0, 400, -460, 0, 400], n: [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], c: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1], i: [0, 1, 2, 0, 2, 3] });
  const T = {
    lidOff: tex(gl, makeLidTex(false, false)), lidOn: tex(gl, makeLidTex(true, false)), lidE: tex(gl, makeLidTex(true, true)),
    podOff: tex(gl, makePodTex(false, false)), podOn: tex(gl, makePodTex(true, false)), podE: tex(gl, makePodTex(true, true)),
    pot: tex(gl, makePotTex()), bottom: tex(gl, makeBottomTex()), blank: blankTex(gl)
  };
  // shadow map
  const SM = 2048, sdt = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, sdt);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SM, SM);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const sfb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, sfb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, sdt, 0); gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  const MAT = {
    shell: { c: srgb('#505457'), r: 0.6, m: 0, sheen: 0.7 }, white: { c: srgb('#EDEFF0'), r: 0.42, m: 0 }, deck: { c: srgb('#F1F2F3'), r: 0.5, m: 0 },
    glass: { c: srgb('#0B0D11'), r: 0.07, m: 0 }, steel: { c: srgb('#D3D6DA'), r: 0.26, m: 1 }, plate: { c: srgb('#BFC3C8'), r: 0.18, m: 1 },
    seal: { c: srgb('#F5F5F3'), r: 0.6, m: 0 }, tab: { c: srgb('#F2A23A'), r: 0.45, m: 0 }, food: { c: [1, 1, 1], r: 1, m: 0, vr: 1 }
  };
  function stateMats(s) {
    // returns draw list [mesh, model matrix, material, decal]
    const P = s.prod || M.I();
    const lidM = M.mul(P, M.mul(M.T(s.lidX || 0, s.lidLift || 0, s.lidZ || 0), M.mul(M.T(0, 55, 0), M.mul(M.RZ(s.lidTilt || 0), M.mul(M.RX(s.lidRoll || 0), M.T(0, -55, 0))))));
    const potM = M.mul(P, M.T(0, s.potLift || 0, 0));
    const sealM = M.mul(P, M.mul(M.T(0, s.sealLift || 0, s.sealZ || 0), M.mul(M.T(-24, 61, 0), M.mul(M.RX(s.sealRoll || 0), M.T(24, -61, 0)))));
    const on = (s.power || 0) > 0.5;
    const list = [];
    const decLid = { t: on ? T.lidOn : T.lidOff, e: T.lidE, ek: on ? (s.power * 1.6) : 0, r: [0, 0, D.L, D.W], side: 1 };
    const decPod = { t: on ? T.podOn : T.podOff, e: T.podE, ek: on ? (s.power * 1.6) : 0, r: [D.pod.cx, D.pod.cz, D.pod.a * 2, D.pod.b * 2], side: 1 };
    list.push([mesh.base, P, MAT.shell, { t: T.bottom, e: T.blank, ek: 0, r: [0, 0, D.L, D.W], side: -1 }]);
    list.push([mesh.insert, P, MAT.deck]); list.push([mesh.plate, P, MAT.plate]);
    list.push([mesh.podRim, P, MAT.white]); list.push([mesh.podGlass, P, MAT.glass, decPod]);
    if (!s.hidePot) { list.push([mesh.pot, potM, MAT.steel, { t: T.pot, e: T.blank, ek: 0, r: [D.pot.cx, D.pot.cz, D.pot.a * 2, D.pot.b * 2], side: 1 }]); if ((s.food || 0) > 0.02) list.push([mesh.food, M.mul(potM, M.T(0, -(1 - Math.min(1, +s.food)) * 47, 0)), MAT.food]); }
    if (!s.hideSeal) { list.push([mesh.seal, sealM, MAT.seal]); list.push([mesh.sealTab, sealM, MAT.tab]); }
    if (!s.hideLid) {
      list.push([mesh.lid, lidM, MAT.shell, decLid]); list.push([mesh.clips, lidM, MAT.white]);
      const sx = lerp(D.pod.cx, D.win.cx - D.win.sx / 2 + 19 + 1, clamp(s.slider || 0, 0, 1));
      list.push([mesh.slider, M.mul(lidM, M.T(sx, 0, 0)), MAT.white]);
    }
    return list;
  }
  const keyDir = [-0.55, 1.0, 0.62];
  function render(cam, s, o = {}) {
    const W = canvas.width, H = canvas.height;
    const list = stateMats(s);
    // light matrices
    const kl = Math.hypot(...keyDir), L = keyDir.map(v => v / kl);
    const lView = M.lookAt([L[0] * 700, L[1] * 700, L[2] * 700], [0, 40, 0], [0, 1, 0]);
    const lVP = M.mul(M.ortho(-330, 330, -330, 330, 100, 1600), lView);
    // shadow pass
    if (o.shadow !== false) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, sfb); gl.viewport(0, 0, SM, SM); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.colorMask(false, false, false, false);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2.0);
    gl.useProgram(sprog.p); gl.uniformMatrix4fv(sprog.u.uLVP, false, lVP);
    for (const [m, model] of list) { gl.uniformMatrix4fv(sprog.u.uModel, false, model); gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0); }
    gl.disable(gl.POLYGON_OFFSET_FILL); gl.colorMask(true, true, true, true);
    }
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
    const bg = o.clear || [0, 0, 0, 0]; gl.clearColor(bg[0], bg[1], bg[2], bg[3]); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const proj = lens(cam, W / H), view = M.lookAt(cam.eye, cam.target, [0, 1, 0]);
    // ground shadow catcher
    if (o.ground !== false) {
      gl.useProgram(gprog.p); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniformMatrix4fv(gprog.u.uView, false, view); gl.uniformMatrix4fv(gprog.u.uProj, false, proj); gl.uniformMatrix4fv(gprog.u.uLVP, false, lVP);
      gl.uniformMatrix4fv(gprog.u.uPM, false, s.prod || M.I()); gl.uniform1f(gprog.u.uGY, (o.groundY == null ? -2.2 : o.groundY)); gl.uniform1f(gprog.u.uGA, o.groundA == null ? 1 : o.groundA);
      gl.uniform3fv(gprog.u.uGCol, o.groundCol || [0.12, 0.08, 0.05]);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, sdt); gl.uniform1i(gprog.u.uShadow, 2);
      gl.bindVertexArray(plane.vao); gl.drawElements(gl.TRIANGLES, plane.count, gl.UNSIGNED_INT, 0);
      gl.depthMask(true); gl.disable(gl.BLEND);
    }
    gl.useProgram(prog.p);
    const u = prog.u;
    gl.uniformMatrix4fv(u.uView, false, view); gl.uniformMatrix4fv(u.uProj, false, proj); gl.uniformMatrix4fv(u.uLVP, false, lVP);
    gl.uniform3fv(u.uCam, cam.eye);
    gl.uniform3fv(u.uKey, keyDir); gl.uniform3fv(u.uKeyC, (o.key || [3.2, 3.1, 2.95]));
    gl.uniform3fv(u.uFill, [0.9, 0.35, 0.35]); gl.uniform3fv(u.uFillC, o.fill || [0.8, 0.82, 0.9]);
    gl.uniform3fv(u.uRim, [0.25, 0.55, -1.0]); gl.uniform3fv(u.uRimC, o.rim || [1.6, 1.4, 1.2]);
    gl.uniform1f(u.uExpo, o.expo || 1.0); gl.uniform1f(u.uEnvK, o.envK == null ? 1 : o.envK); gl.uniform1f(u.uShadowOn, 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, sdt); gl.uniform1i(u.uShadow, 2);
    gl.uniform1i(u.uDec, 0); gl.uniform1i(u.uDecE, 1);
    for (const [m, model, mat, dec] of list) {
      gl.uniformMatrix4fv(u.uModel, false, model); gl.uniformMatrix3fv(u.uNM, false, M.nrm(model));
      gl.uniform3fv(u.uBase, mat.c); gl.uniform1f(u.uRough, mat.r); gl.uniform1f(u.uMetal, mat.m); gl.uniform1f(u.uVR, mat.vr || 0); gl.uniform1f(u.uSheen, mat.sheen || 0);
      gl.uniform3fv(u.uEmis, [0, 0, 0]); gl.uniform1f(u.uAlpha, 1);
      if (dec) {
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, dec.t); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, dec.e);
        gl.uniform4fv(u.uDR, dec.r); gl.uniform1f(u.uDS, dec.side); gl.uniform1f(u.uDEK, dec.ek);
      } else gl.uniform1f(u.uDS, 0);
      gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_INT, 0);
    }
    gl.bindVertexArray(null);
    return { view, proj };
  }
  function project(cam, p) { // world point -> canvas pixels
    const W = canvas.width, H = canvas.height;
    const vp = M.mul(lens(cam, W / H), M.lookAt(cam.eye, cam.target, [0, 1, 0]));
    const q = M.xf(vp, p); return [(q[0] * 0.5 + 0.5) * W, (1 - (q[1] * 0.5 + 0.5)) * H, q[2]];
  }
  return { gl, render, project, D, M };
}
function orbit(yaw, pitch, dist, target) { const t = target || [0, 40, 0]; return { eye: [t[0] + dist * Math.cos(pitch) * Math.sin(yaw), t[1] + dist * Math.sin(pitch), t[2] + dist * Math.cos(pitch) * Math.cos(yaw)], target: t }; }
root.PH3D = { create, orbit, M, D };
})(window);
