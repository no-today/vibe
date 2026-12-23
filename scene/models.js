// 用代码搭出的全部模型：电杆、铁路、列车、人物、鸟。只产出顶点数据，不碰 WebGL；每个顶点 7 个数：位置、法线、材质编号。
const Models = (() => {
const { clamp, smooth } = Ease;
// 哪根线、线上位置 (0 近杆 → 1 远杆)、朝左还是朝右、体型
const PERCH = [[0, .105, 1, 1.0], [0, .121, -1, .94], [0, .150, 1, 1.06], [0, .205, 1, .96], [0, .222, -1, 1.04], [1, .118, -1, 1.0], [1, .188, 1, 1.05]];
const GULLS = 9;   // 海鸥的只数，shaders/mesh.js 里 uGull 的长度是它的两倍
function buildMesh() {
  const v = [], thin = [];                      // thin：电线，排在索引的最后一段，画完实体再单独叠上去
  const tri = (a, b, c, na, nb, nc, m) => v.push(...a, ...na, m, ...b, ...nb, m, ...c, ...nc, m);
  const box = (x0, y0, z0, x1, y1, z1, m) => {
    const P = (i) => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0];
    for (const [a, b, c, d, n] of [[0, 1, 3, 2, [0, 0, -1]], [5, 4, 6, 7, [0, 0, 1]], [4, 0, 2, 6, [-1, 0, 0]], [1, 5, 7, 3, [1, 0, 0]], [2, 3, 7, 6, [0, 1, 0]], [4, 5, 1, 0, [0, -1, 0]]]) {
      tri(P(a), P(b), P(c), n, n, n, m); tri(P(a), P(c), P(d), n, n, n, m);
    }
  };
  const cyl = (x, y0, z, r0, y1, r1, m, seg = 14) => {
    for (let i = 0; i < seg; i++) {
      const a = i / seg * 6.28319, b = (i + 1) / seg * 6.28319, na = [Math.cos(a), 0, Math.sin(a)], nb = [Math.cos(b), 0, Math.sin(b)];
      const p = (n, r, y) => [x + n[0] * r, y, z + n[2] * r];
      tri(p(na, r0, y0), p(nb, r0, y0), p(nb, r1, y1), na, nb, nb, m); tri(p(na, r0, y0), p(nb, r1, y1), p(na, r1, y1), na, nb, na, m);
      tri(p(na, r1, y1), p(nb, r1, y1), [x, y1, z], [0, 1, 0], [0, 1, 0], [0, 1, 0], m);
    }
  };
  const lathe = (prof, m, T, seg = 20) => {
    for (let k = 0; k + 1 < prof.length; k++) for (let i = 0; i < seg; i++) {
      const [r0, y0] = prof[k], [r1, y1] = prof[k + 1], ny = (r0 - r1), nr = (y1 - y0), l = Math.hypot(ny, nr) || 1;
      const P = (a, r, y) => T(r * Math.cos(a), y, r * Math.sin(a)), N = (a) => [Math.cos(a) * nr / l, ny / l, Math.sin(a) * nr / l];
      const a = i / seg * 6.28319, b = (i + 1) / seg * 6.28319;
      tri(P(a, r0, y0), P(a, r1, y1), P(b, r1, y1), N(a), N(a), N(b), m); tri(P(a, r0, y0), P(b, r1, y1), P(b, r0, y0), N(a), N(b), N(b), m);
    }
  };
  const tube = (a, b, r0, r1, m) => {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d), w = d.map((x) => x / L);
    const u0 = Math.abs(w[2]) < .9 ? [w[1], -w[0], 0] : [0, w[2], -w[1]], ul = Math.hypot(...u0), u = u0.map((x) => x / ul);
    const q = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]];
    lathe([[r0, 0], [r1, L]], m, (x, y, z) => [0, 1, 2].map((i) => a[i] + u[i] * x + w[i] * y + q[i] * z), 10);
  };
  const ball = (c, rx, ry, rz, m) => lathe(Array.from({ length: 11 }, (_, i) => { const t = i / 10 * Math.PI; return [Math.sin(t), -Math.cos(t)]; }), m, (x, y, z) => [c[0] + x * rx, c[1] + y * ry, c[2] + z * rz], 18);
  const squash = (k, cz = 0) => (x, y, z) => [x, y, z * k + cz];
  const wire = (a, b, sag, r = 1, f = 0) => {
    const N = 32, at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
    // 法线的位置存切线，长度是粗细；相邻两段在接头处共用同一个切线，边缘才接得上
    const along = (t) => { const d = [b[0] - a[0], b[1] - a[1] - sag * 4 * (1 - 2 * t), b[2] - a[2]], l = Math.hypot(...d); return d.map((x) => x / l * r); };
    for (let i = 0; i < N; i++) {
      const p = at(i / N), q = at((i + 1) / N), n = along(i / N), k = along((i + 1) / N); if (p[2] < 1) continue;
      for (const [c, d, m] of [[p, n, 10], [p, n, 12], [q, k, 12], [p, n, 10], [q, k, 12], [q, k, 10]]) thin.push(...c, ...d, m + f);
    }
  };
  const curve = (pts, r, m) => { for (let i = 0; i + 1 < pts.length; i++) tube(pts[i], pts[i + 1], r, r, m); };
  const bend = (a, b, c, n = 7) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return [0, 1, 2].map((k) => a[k] * (1 - t) ** 2 + 2 * b[k] * t * (1 - t) + c[k] * t * t); });
  // 沿曲线放样：每行 [x, y, z, 横半径, 纵半径]，先做样条细分，四肢与发束才没有折角
  const limb = (rows, m, { T = (...p) => p, n = 3, seg = 10, ref = [0, 0, 1] } = {}) => {
    const R5 = rows.map((r) => r.length < 5 ? [...r, r[3]] : r), L = R5.length - 1, pts = [];
    for (let i = 0; i < L; i++) for (let j = 0; j < n + (i === L - 1); j++) {
      const t = j / n, q = [i - 1, i, i + 1, i + 2].map((k) => R5[clamp(k, 0, L)]);
      pts.push(q[0].map((_, k) => { const [a, b, c, d] = q.map((r) => r[k]), x = b + .5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a))); return k > 2 ? Math.max(x, 0) : x; }));
    }
    const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const rings = pts.map((c, i) => {
      const a = pts[Math.max(i - 1, 0)], b = pts[Math.min(i + 1, pts.length - 1)], t = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), u = unit(cross(t, ref)), w = cross(u, t), ru = Math.max(c[3], 1e-3), rw = Math.max(c[4], 1e-3);
      return Array.from({ length: seg + 1 }, (_, j) => { const f = j / seg * 6.28319, C = Math.cos(f), S = Math.sin(f); return [T(...[0, 1, 2].map((k) => c[k] + u[k] * C * c[3] + w[k] * S * c[4])), unit(u.map((x, k) => x * C / ru + w[k] * S / rw))]; });
    });
    for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < seg; j++) {
      const [A, B, C, D] = [rings[i][j], rings[i + 1][j], rings[i + 1][j + 1], rings[i][j + 1]];
      tri(A[0], B[0], C[0], A[1], B[1], C[1], m); tri(A[0], C[0], D[0], A[1], C[1], D[1], m);
    }
  };

  /* 日本乡间的配电杆：上层三相高压，中层低压，下层通信线 */
  const pole = (i) => [6.7 - i * 4.7, 9.2 + i * 24], H = 8.5;
  const HV = [[-1.0, H - .26], [-.38, H - .26], [1.0, H - .26]], LV = [[-.62, H - 1.62], [.34, H - 1.62], [.70, H - 1.62]];
  const insulator = (x, y, z, k = 1) => lathe([[.022, -.16], [.022, 0], [.075, 0], [.085, .03], [.05, .055], [.07, .075], [.066, .10], [.04, .13], [.045, .17], [.03, .20], [.0, .21]].map(([r, h]) => [r * k, h * k]), 1.2, (a, b, c) => [x + a, y + b, z + c], 14);
  for (let i = 0; i < 16; i++) {
    const [x, z] = pole(i), near = i < 4, f = z - .19;
    const ring = (y, r = .165) => { cyl(x, y, z, r, y + .07, r, 1.1, 22); if (near) box(x - .03, y + .01, z - r - .05, x + .03, y + .06, z - r + .02, 1.1); };
    cyl(x, -.07, z, .185, H, .12, 1, near ? 36 : 12); cyl(x, H, z, .128, H + .05, .10, 1.1, 20);
    for (const [y, w] of [[H - .50, 1.18], [H - 1.86, .86]]) {           // 方钢横担 + 斜撑 + 抱箍
      box(x - w, y, f - .04, x + w, y + .085, f + .045, 1.1); ring(y + .005);
      for (const s of [-1, 1]) { tube([x + s * w * .62, y + .01, f], [x + s * .13, y - .46, f + .04], .016, .016, 1.1); if (near) box(x + s * w - .012, y - .012, f - .052, x + s * w + .012, y + .097, f + .057, 1.1); }
      ring(y - .50);
    }
    for (const [dx, y] of HV) insulator(x + dx, y - .15, f, 1.12);
    for (const [dx, y] of LV) insulator(x + dx, y - .12, f, .8);
    if (i % 2 === 0) {                                                  // 柱上变压器：桶身、散热片、套管、引下线
      const tx = x - .52, y = H - 3.30, tz = z - .06;
      lathe([[0, 0], [.25, .0], [.27, .03], [.27, .86], [.295, .87], [.295, .92], [.20, .98], [0, 1.0]], 1.3, (a, b, c) => [tx + a, y + b, tz + c], 30);
      if (near) for (let k = 0; k < 14; k++) { const a = k / 14 * 6.283, c = Math.cos(a), s = Math.sin(a); tube([tx + c * .285, y + .12, tz + s * .285], [tx + c * .285, y + .76, tz + s * .285], .014, .014, 1.3); }
      for (const d of [-.11, .11]) { insulator(tx + d, y + .98, tz, .95); curve(bend([tx + d, y + 1.18, tz], [tx + d * 2, y + 1.6, tz - .12], [x + (d < 0 ? -1.0 : -.38), H - .32, f]), .009, 1.6); }
      curve(bend([tx + .2, y + .70, tz - .22], [x + .12, y + .3, tz - .34], [x + .34, H - 1.62, f]), .012, 1.6);
      box(x - .42, y + .16, z - .05, x - .1, y + .22, z + .05, 1.1); box(x - .42, y + .66, z - .05, x - .1, y + .72, z + .05, 1.1); ring(y + .155); ring(y + .655);
    } else if (near) { box(x + .14, H - 3.3, z - .14, x + .40, H - 2.8, z + .12, 1.3); ring(H - 3.1); }
    // 路灯
    curve(bend([x - .12, 4.42, z - .1], [x - .55, 4.80, z - .1], [x - .98, 4.74, z - .1]), .022, 1.1); ring(4.36);
    box(x - 1.46, 4.70, z - .17, x - .95, 4.78, z - .03, 1.1); box(x - 1.43, 4.655, z - .155, x - .99, 4.70, z - .045, 1.4);
    // 通信线、接线盒、脚踏钉、杆号牌、防撞护套
    ring(5.72 - .62); tube([x + .1, 5.14, z], [x + .30, 5.14, z], .018, .018, 1.1);
    for (let k = 0; k < 9; k++) { const s = k % 2 ? 1 : -1, y = 2.75 + k * .45; if (Math.abs(y - 4.5) > .2) { tube([x + s * .13, y, z], [x + s * .31, y, z], .011, .011, 1.1); if (near) tube([x + s * .31, y - .004, z], [x + s * .31, y + .035, z], .011, .011, 1.1); } }
    cyl(x, 1.02, z, .196, 2.32, .192, 1.5, 30);
    if (near) {
      const r = (y) => .185 - .065 * (y + .07) / 8.57 + .006;
      cyl(x, 2.42, z, r(2.42), 3.32, r(3.32), 1.65, 30);                  // 绕杆广告
      box(x - .07, 3.46, z - r(3.6) - .03, x + .07, 3.76, z - r(3.6) + .02, 1.2);   // 杆号牌
      tube([x + .165, .0, z - .09], [x + .15, 4.9, z - .08], .022, .022, 1.6);
      for (const y of [.9, 3.9, 4.7]) cyl(x + .158, y, z - .085, .034, y + .05, .034, 1.1, 8);   // 引下线的卡子
    }
  }
  for (let i = -1; i < 15; i++) {
    const [x0, z0] = pole(i), [x1, z1] = pole(i + 1), W = (dx, y, sag, r, dz = -.19, f = 0) => wire([x0 + dx, y, z0 + dz], [x1 + dx, y, z1 + dz], sag, r, f);
    for (const [dx, y] of HV) W(dx, y + .07, .42, .8);
    for (const [dx, y] of LV) W(dx, y + .03, .55, 1.0, -.19, i === 0 && dx === .70 ? .25 : 0);   // 停鸟那两根线的第一跨，材质号带小数 .25 / .5，好让着色器单独弹它
    W(.30, 5.14, .62, 2.1, 0); W(.30, 5.30, .50, .6, 0, i === 0 ? .5 : 0);
    if (i >= 0 && i < 3) {                                              // 通信线上的接头盒，离杆不远
      const at = (t) => [x0 + .30 + (x1 - x0) * t, 5.14 - .62 * 4 * t * (1 - t) - .02, z0 + (z1 - z0) * t];
      tube(at(.055), at(.085), .075, .075, 1.6); tube(at(.05), at(.055), .05, .075, 1.6); tube(at(.085), at(.09), .075, .05, 1.6);
    }
  }

  /* 铁路：道砟路基、枕木、双轨 */
  const Z = 45.4;
  { const prof = [[-2.6, -.07], [-1.7, .22], [1.7, .22], [2.6, -.07]];
    for (let k = 0; k < 3; k++) { const [a, ya] = prof[k], [b, yb] = prof[k + 1], l = Math.hypot(b - a, yb - ya), n = [0, (b - a) / l, -(yb - ya) / l];
      tri([-160, ya, Z + a], [160, ya, Z + a], [160, yb, Z + b], n, n, n, 5); tri([-160, ya, Z + a], [160, yb, Z + b], [-160, yb, Z + b], n, n, n, 5); }
    for (let x = -100; x < 100; x += .75) box(x, .2, Z - 1.1, x + .24, .29, Z + 1.1, 5.1);
    for (const d of [-.55, .55]) box(-160, .29, Z + d - .035, 160, .42, Z + d + .035, 5.2); }

  /* 两节编组的气动车 */
  const sec = [[-1.34, 1.13], [-1.42, 1.28], [-1.42, 3.22]];
  for (let k = 1; k <= 10; k++) { const a = k / 10 * Math.PI / 2; sec.push([-1.42 + 1.42 * (1 - Math.cos(a)) ** 1.0, 3.22 + .74 * Math.sin(a) ** .85]); }
  for (let k = sec.length - 2; k >= 0; k--) sec.push([-sec[k][0], sec[k][1]]);
  // 车轮：踏面、外侧轮缘和略微内凹的辐板；花纹与转动在着色器里
  const R = .52;
  const wheel = (x, z, out) => lathe([[0, .03], [.12, .05], [.37, .0], [.43, .045], [R, .04], [R, -.09], [R + .03, -.10], [R + .03, -.13]], 3.4, (a, b, c) => [x + a, .42 + R + c, z + b * out], 30);
  for (let c = 0; c < 2; c++) {
    const X = c * 20.6, L = X + 20;
    for (let k = 0; k + 1 < sec.length; k++) {
      const [a, ya] = sec[k], [b, yb] = sec[k + 1], l = Math.hypot(b - a, yb - ya), m = ya > 3.2 && yb > 3.2 ? 2.5 : 2;
      const nm = (q) => { const p = sec[Math.max(0, q - 1)], r = sec[Math.min(sec.length - 1, q + 1)], d = Math.hypot(r[0] - p[0], r[1] - p[1]); return [0, (r[0] - p[0]) / d, -(r[1] - p[1]) / d]; };
      const flat = [0, (b - a) / l, -(yb - ya) / l], n0 = m === 2 ? flat : nm(k), n1 = m === 2 ? flat : nm(k + 1);
      tri([X, ya, Z + a], [L, ya, Z + a], [L, yb, Z + b], n0, n0, n1, m); tri([X, ya, Z + a], [L, yb, Z + b], [X, yb, Z + b], n0, n1, n1, m);
      for (const [ex, nx] of [[X, -1], [L, 1]]) tri([ex, 2.2, Z], [ex, ya, Z + a], [ex, yb, Z + b], [nx, 0, 0], [nx, 0, 0], [nx, 0, 0], 2);
    }
    for (const [ex, nx] of [[X, -1], [L, 1]]) tri([ex, 2.2, Z], [ex, 1.13, Z + 1.34], [ex, 1.13, Z - 1.34], [nx, 0, 0], [nx, 0, 0], [nx, 0, 0], 2);   // 扇形补上底边，否则车头下部是个洞
    // 雨檐、车顶通风器、空调、排气管
    for (const s of [-1, 1]) box(X + .15, 3.20, Z + s * 1.45 - .03, L - .15, 3.245, Z + s * 1.45 + .03, 2.5);
    for (let k = 0; k < 5; k++) box(X + 4.2 + k * 2.7, 3.90, Z - .32, X + 4.95 + k * 2.7, 4.13, Z + .32, 2.5);
    box(X + 8.3, 3.88, Z - .75, X + 11.0, 4.22, Z + .75, 2.5); box(X + 8.45, 4.22, Z - .6, X + 10.85, 4.27, Z + .6, 3);
    cyl(X + 17.3, 3.85, Z - .4, .09, 4.28, .09, 3, 12); cyl(X + 1.7, 3.8, Z, .02, 4.75, .012, 3, 6);
    // 车底：油箱、发动机、散热器、气瓶、梁
    box(X + .3, 1.105, Z - .5, L - .3, 1.16, Z + .5, 3);
    for (const [a, b, h] of [[5.2, 6.9, .50], [7.1, 8.0, .58], [8.2, 11.0, .46], [11.2, 12.1, .60], [12.3, 14.4, .52]]) box(X + a, h, Z - 1.18, X + b, 1.12, Z + 1.18, 3);
    tube([X + 12.4, .56, Z - 1.25], [X + 14.2, .56, Z - 1.25], .13, .13, 3.2);
    // 转向架：远看时轮子要一眼可辨，所以整只露在外面、周围留空，让深色的轮子衬着亮背景；构架只留轴间一根细梁
    for (const bx of [3.0, 17.0]) {
      const B = X + bx, ay = .42 + R;
      for (const d of [-1.05, 1.05]) { wheel(B + d, Z - .72, -1); wheel(B + d, Z + .72, 1); tube([B + d, ay, Z - .7], [B + d, ay, Z + .7], .07, .07, 3); }
      box(B - 1.05, ay - .06, Z - .70, B + 1.05, ay + .07, Z - .60, 3); box(B - .22, ay - .12, Z - .80, B + .22, 1.12, Z - .55, 3);
      // 侧架只是轮心高度一根细梁，两端压着轴箱，轮子大半仍露在外面
      for (const d of [-1.05, 1.05]) { box(B + d - .14, ay - .13, Z - .99, B + d + .14, ay + .09, Z - .83, 3); box(B + d - .10, ay + .09, Z - .96, B + d + .10, 1.09, Z - .86, 3); }
      box(B - .95, ay - .03, Z - .95, B + .95, ay + .05, Z - .87, 3); box(B - .30, ay - .16, Z - .97, B + .30, ay + .06, Z - .85, 3);
      for (const d of [-.62, .62]) box(B + d - .05, ay - .30, Z - .93, B + d + .05, ay - .02, Z - .88, 3.2);   // 闸瓦吊
    }
    for (const [ex, s] of [[X, -1], [L, 1]]) { box(Math.min(ex, ex + s * .42), 1.09, Z - .12, Math.max(ex, ex + s * .42), 1.12, Z + .12, 3); box(Math.min(ex, ex + s * .03), .86, Z - 1.05, Math.max(ex, ex + s * .03), 1.12, Z + 1.05, 3); }
    // 车门两侧的扶手
    for (const dc of [3.05, 16.95]) for (const e of [-.62, .62]) tube([X + dc + e, 1.62, Z - 1.455], [X + dc + e, 2.62, Z - 1.455], .018, .018, 3.2);
  }
  // 车头：排障器、车钩、跨接线；连挂处只有车钩
  for (const [ex, s] of [[40.6, 1], [0, -1]]) {
    const o = (d) => ex + s * d, lo = (a, b) => [Math.min(o(a), o(b)), Math.max(o(a), o(b))];
    for (const zs of [-1, 1]) { const [a, b] = lo(.02, .16); box(a, .50, zs > 0 ? Z + .18 : Z - 1.02, b, .88, zs > 0 ? Z + 1.02 : Z - .18, 3); }
    { const [a, b] = lo(.0, .44); box(a, .70, Z - .10, b, .86, Z + .10, 3.2); }
    { const [a, b] = lo(.40, .52); box(a, .64, Z - .16, b, .92, Z + .16, 3.2); }
    for (const zz of [-.52, -.38, .44]) curve(bend([o(.02), 1.16, Z + zz], [o(.20), .90, Z + zz * 1.1], [o(.10), 1.05, Z + zz * 1.25]), .022, 3);
  }
  for (const zz of [-.38, .38]) curve(bend([20, 1.14, Z + zz], [20.3, .95, Z + zz], [20.6, 1.14, Z + zz]), .03, 3);
  box(20, 1.15, Z - .55, 20.6, 3.2, Z + .55, 3);                           // 风挡
  // 两端都有灯座：车头亮前照灯，车尾亮尾灯，另一组只是熄着的玻璃
  for (const [ex, s, head, tail] of [[40.6, 1, 4, 4.1], [0, -1, 4.3, 4.2]]) for (const d of [-1, 1]) {
    tube([ex, 1.66, Z + d * .95], [ex + s * .09, 1.66, Z + d * .95], .165, .155, 3.2); ball([ex + s * .09, 1.66, Z + d * .95], .05, .125, .125, head);
    tube([ex, 1.64, Z + d * .60], [ex + s * .06, 1.64, Z + d * .60], .095, .088, 3.2); ball([ex + s * .06, 1.64, Z + d * .60], .045, .07, .07, tail);
  }

  // 戴草帽的女人，侧后背影，面朝列车驶去的方向；原点在两脚之间。双脚按世界方向摆，水面着色器里的接触水线要对得上
  for (const s of [-1, 1]) limb([[s * .062, -.045, 0, .034], [s * .062, .06, 0, .033], [s * .064, .22, .004, .045], [s * .062, .42, .004, .046]], 6.1);
  const body0 = v.length;
  // 布料按一圈圈截面放样：每行 [高度, 横半径, 纵半径]，fold 给出褶子，越往下越开，下风一侧略微扬起
  const cloth = (rows, fold, m, S = 48) => {
    const at = (k, i) => { const [y, rx, rz] = rows[k], a = i / S * 6.28319, h = clamp((1.02 - y) / .74, 0, 1), f = 1 + fold(a, h, k / (rows.length - 1)), C = Math.cos(a);
      return [rx * f * C + .085 * h ** 1.7, y + .045 * h ** 3 * Math.max(C, 0), rz * f * Math.sin(a)]; };
    const nn = (k, i) => { const p = at(Math.max(k - 1, 0), i), q = at(Math.min(k + 1, rows.length - 1), i), a = at(k, i - 1), b = at(k, i + 1), d = [0, 1, 2].map((j) => p[j] - q[j]), e = [0, 1, 2].map((j) => b[j] - a[j]);
      const n = [d[1] * e[2] - d[2] * e[1], d[2] * e[0] - d[0] * e[2], d[0] * e[1] - d[1] * e[0]], l = Math.hypot(...n) || 1; return n.map((x) => x / l); };
    for (let k = 0; k + 1 < rows.length; k++) for (let i = 0; i < S; i++) {
      const A = at(k, i), B = at(k + 1, i), C = at(k + 1, i + 1), D = at(k, i + 1), a = nn(k, i), b = nn(k + 1, i), c = nn(k + 1, i + 1), d = nn(k, i + 1);
      tri(A, B, C, a, b, c, m); tri(A, C, D, a, c, d, m);
    } };
  // 白色吊带长裙：肩背露着，腰间一圈荷叶边，底下是打褶的长裙
  cloth([[1.390, .042, .042], [1.370, .086, .060], [1.345, .128, .078], [1.30, .150, .092], [1.20, .150, .098]], () => 0, 6.1, 24);
  cloth([[1.255, .155, .103], [1.20, .158, .107], [1.12, .151, .106], [1.04, .143, .104], [.97, .146, .108]], () => 0, 6.2, 32);
  cloth([[1.0, .144, .106], [.96, .168, .128], [.90, .202, .158], [.845, .226, .182], [.79, .244, .202]], (a, h, k) => k * (.085 * Math.cos(6 * a + .9) + .055 * Math.cos(11 * a - .7)), 6.2, 60);
  cloth([[.98, .142, .104], [.84, .172, .132], [.70, .206, .165], [.56, .238, .198], [.42, .270, .230], [.25, .306, .262]], (a, h) => h * (.085 * Math.cos(6 * a + .6 + h * .7) + .050 * Math.cos(11 * a - 1.1)), 6.2, 60);
  for (const s of [-1, 1]) limb([[s * .080, 1.235, -.104, .010], [s * .088, 1.315, -.086, .010], [s * .092, 1.372, -.030, .010], [s * .090, 1.345, .060, .010], [s * .080, 1.25, .100, .010]], 6.2, { seg: 6 });
  // 双臂自然垂下，右手拎着凉鞋
  limb([[-.100, 1.335, 0, .030], [-.152, 1.318, 0, .041], [-.190, 1.235, 0, .037], [-.216, 1.12, -.004, .032], [-.240, 1.00, .004, .029], [-.262, .88, .022, .023], [-.270, .815, .030, .025, .017], [-.268, .755, .034, .010]], 6.13, { seg: 8, n: 5 });   // 左臂单独编号，会抬起来扶帽子
  limb([[.100, 1.335, 0, .030], [.152, 1.318, 0, .041], [.188, 1.240, 0, .037], [.212, 1.14, .002, .033], [.232, 1.04, .004, .030], [.252, .92, .014, .026], [.268, .80, .030, .021], [.274, .755, .034, .024, .018], [.278, .71, .034, .010]], 6.1, { seg: 8 });
  for (const [x, z, y] of [[.285, -.01, .60], [.350, .06, .575]]) { ball([x, y, z], .034, .105, .013, 6.7); limb([[.276, .73, .034, .007], [x - .012, y + .10, z - .02, .008], [x, y + .04, z - .028, .008]], 6.7, { n: 2, seg: 5 }); }
  limb([[0, 1.35, 0, .042], [0, 1.47, 0, .040]], 6.1); ball([0, 1.54, .012], .084, .108, .094, 6.1);
  // 及腰的长发：一层底，加一束束带着波浪、被风带向一侧的发绺
  limb([[0, 1.63, -.030, .082, .062], [0, 1.53, -.050, .102, .066], [.006, 1.42, -.080, .104, .050], [.022, 1.31, -.106, .096, .036], [.048, 1.20, -.122, .076, .026], [.082, 1.10, -.132, .046, .016], [.118, 1.02, -.134, 0]], 6.4, { seg: 14 });
  // 每绺：[起点横向, 末端横向, 末端高度, 波幅, 粗细]
  for (const [x0, x1, y1, wv, r] of [[-.092, -.066, 1.07, .010, .022], [-.070, -.016, .99, .014, .028], [-.042, .030, .95, .016, .032], [-.012, .078, .935, .018, .034], [.018, .128, .95, .020, .034], [.044, .180, .985, .022, .033], [.066, .232, 1.035, .024, .031], [.080, .285, 1.10, .024, .028], [.088, .330, 1.18, .022, .022], [.060, .150, 1.06, .016, .034]]) {
    const n = 7, rows = []; for (let i = 0; i <= n; i++) { const t = i / n, e = t ** 1.75, w = wv * Math.sin(t * 6.4 + x0 * 5) * t ** .7;
      rows.push([x0 + (x1 - x0) * e + w * .8, 1.47 + (y1 - 1.47) * t ** .92 + w * .5, -.075 - .062 * Math.sin(Math.min(t * 1.9, 1.57)) - .012 * Math.cos(x0 * 30), i === n ? 0 : r * (.80 + .5 * t - 1.0 * t ** 3), r * .6 * (1 - .6 * t)]); }
    limb(rows, 6.4, { seg: 6 });
  }
  // 宽檐草帽略向后仰：镜头与帽子同高，不仰就只剩一条线；帽檐软，自己带着波浪
  const hat = (x, y, z) => { const c = Math.cos(.34), s = Math.sin(.34); return [x, 1.612 + y * c + z * s + x * .07, -.012 + z * c - y * s]; };
  lathe([[.108, -.01], [.110, .035], [.105, .078], [.088, .114], [.056, .136], [.022, .143], [0, .144]], 6.5, hat, 28); lathe([[.114, -.002], [.114, .036]], 6.6, hat, 28);
  { const S = 48, at = (q, i) => { const a = i / S * 6.28319, r = .102 + .192 * q; return hat(r * Math.cos(a), q * q * (-.040 + .026 * Math.sin(2 * a + .9) + .012 * Math.sin(3 * a + 2.2)), r * Math.sin(a) * .96); };
    for (let k = 0; k < 5; k++) for (let i = 0; i < S; i++) { const A = at(k / 5, i), B = at(k / 5 + .2, i), C = at(k / 5 + .2, i + 1), D = at(k / 5, i + 1), n = (j) => { const a = j / S * 6.28319; return [Math.cos(a) * .24 + .10 * Math.cos(2 * a + .9), .93, Math.sin(a) * .22 - .33]; }; tri(A, B, C, n(i), n(i), n(i + 1), 6.5); tri(A, C, D, n(i), n(i + 1), n(i + 1), 6.5); } }
  // 帽后系一只蝴蝶结，两条尾搭过帽檐再飘向下风
  for (const [x, y] of [[-.062, .030], [.070, .022]]) limb([[.004, 1.600, -.132, .010, .006], [x * .55, 1.600 + y * 1.1, -.150, .022, .010], [x, 1.600 + y, -.150, .024, .010], [x * 1.18, 1.600 + y * .5, -.142, .010, .006]], 6.6, { seg: 8 });
  ball([.004, 1.600, -.140], .013, .014, .012, 6.6);
  limb([[.012, 1.595, -.140, .012, .003], [.045, 1.545, -.262, .017, .003], [.090, 1.490, -.300, .019, .003], [.165, 1.440, -.296, .020, .003], [.265, 1.425, -.270, .018, .003]], 6.3, { seg: 6 });
  limb([[.002, 1.595, -.140, .012, .003], [.012, 1.540, -.262, .016, .003], [.035, 1.465, -.302, .018, .003], [.085, 1.385, -.302, .016, .003]], 6.3, { seg: 6 });
  // 重心落在一条腿上：胯往一侧送，肩往另一侧斜，头再轻轻歪回来
  for (let j = body0; j < v.length; j += 7) { const y = v[j + 1], x = v[j], u = smooth(1.0, 1.34, y); v[j] += -.022 * Math.exp(-(((y - .90) / .26) ** 2)) + .012 * u + .030 * smooth(1.42, 1.62, y); v[j + 1] += x * .07 * u * (1 - 1.9 * smooth(1.42, 1.5, y)); }
  { const C = Math.cos(.40), N = Math.sin(.40);                            // 整个上身转成侧后背影
    for (let j = body0; j < v.length; j += 7) for (const o of [0, 3]) { const x = v[j + o], z = v[j + o + 2]; v[j + o] = x * C + z * N; v[j + o + 2] = z * C - x * N; } }
  // 海鸥：细长双翼（内翼上扬、外翼后掠收尖）加一个小小的身体；整体朝镜头略倾，才看得见翼面
  let seed = 3; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647); rnd();
  const wing = [[.05, .15, -.13], [.24, .20, -.09], [.44, .22, -.03], [.62, .13, -.09], [.80, .00, -.17], [.92, -.10, -.22], [1.04, -.24, -.25]];
  for (let i = 0; i < GULLS; i++) {
    const k = .8 + rnd() * .4, ox = (i + 1) * 10;      // 本地坐标，编号藏在 x 的整十位；位置与朝向由着色器按 uGull 摆
    const at = (x, y, z) => [ox + x * k, y * k, z * k];
    const put = (x, y, z, w) => v.push(...at(x, y, z), w, 0, 0, 8);
    for (const s of [-1, 1]) for (let j = 0; j < 6; j++) { const [a, f0, b0] = wing[j], [b, f1, b1] = wing[j + 1]; put(s * a, .02, f0, s * a); put(s * a, .02, b0, s * a); put(s * b, .02, f1, s * b); put(s * a, .02, b0, s * a); put(s * b, .02, f1, s * b); put(s * b, .02, b1, s * b); }
    const start = v.length; limb([[0, .01, -.42, .065, .006], [0, .005, -.24, .045, .035], [0, 0, 0, .075, .075], [0, .015, .22, .060, .062], [0, .035, .33, .042, .045], [0, .02, .42, 0]], 8, { T: at, n: 1, seg: 6, ref: [0, 1, 0] });
    for (let j = start; j < v.length; j += 7) v[j + 3] = v[j + 4] = v[j + 5] = 0;
  }
  // 电线上的小鸟：原点在爪心，头朝 +x；编号藏在 x 的整十位里。翅膀存两份形状，位置是收拢的，法线通道是张开的
  for (let i = 0; i < PERCH.length; i++) {
    const ox = (i + 1) * 10, o = { T: (x, y, z) => [x + ox, y, z], seg: 8, n: 2 };
    limb([[-.150, -.040, 0, .006, .020], [-.095, .008, 0, .011, .015], [-.058, .042, 0, .026, .027], [-.016, .076, 0, .047, .045], [.022, .108, 0, .046, .044], [.042, .136, 0, .034, .034], [.048, .156, 0, .012]], 8.6, o);
    lathe(Array.from({ length: 7 }, (_, k) => [Math.sin(k / 6 * Math.PI), -Math.cos(k / 6 * Math.PI)]), 8.7, (x, y, z) => [ox + .050 + x * .038, .160 + y * .035, z * .034], 10);
    limb([[.078, .160, 0, .012, .011], [.110, .152, 0, 0]], 8.7, { ...o, n: 1, seg: 5 });
    for (const d of [-.015, .015]) limb([[-.004, .050, d, .006], [.004, .010, d, .004], [.004, -.004, d, .013, .007], [.004, -.012, d, 0]], 8.9, { ...o, n: 1, seg: 5 });
    const W = [[.022, .044, .050, -.045], [.027, .050, .062, -.045], [.025, .048, .052, -.042], [.017, .034, .016, -.046], [.003, .018, -.040, -.050]];
    const put = (k, q, d) => { const t = k / 4, [w, z, lead, trail] = W[k]; v.push(ox + .018 - .112 * t + (q ? -.55 : .55) * w, .114 - .084 * t + (q ? -.80 : .80) * w * -1, z * d, q ? trail : lead, 0, d * (.02 + .21 * t), 8.8); };
    for (const d of [-1, 1]) for (let k = 0; k < 4; k++) for (const [a, q] of [[k, 0], [k, 1], [k + 1, 1], [k, 0], [k + 1, 1], [k + 1, 0]]) put(a, q, d);
  }
  // 前照灯光束的底板，着色器里画成柔光
  for (const [x, y] of [[39, 0], [56, 0], [56, 3.6], [39, 0], [56, 3.6], [39, 3.6]]) v.push(x, y, Z, 0, 0, -1, 4.4);
  // 相邻三角形共用的顶点只留一份，显卡就不必反复算同一个点
  const solid = v.length / 7; for (const x of thin) v.push(x);
  const raw = new Float32Array(v), bits = new Uint32Array(raw.buffer), n = raw.length / 7, index = new Uint32Array(n), pack = new Uint32Array(raw.length);
  const slots = new Int32Array(1 << 20).fill(-1); let used = 0;
  for (let i = 0; i < n; i++) {
    let h = 0; for (let k = 0; k < 7; k++) h = Math.imul(h ^ bits[i * 7 + k], 0x9e3779b1) ^ h >>> 15;
    for (h &= 0xfffff; ; h = h + 1 & 0xfffff) {
      const s = slots[h]; if (s < 0) { slots[h] = used; pack.set(bits.subarray(i * 7, i * 7 + 7), used * 7); index[i] = used++; break; }
      let same = true; for (let k = 0; k < 7 && same; k++) same = pack[s * 7 + k] === bits[i * 7 + k];
      if (same) { index[i] = s; break; }
    }
  }
  // 停鸟的两根线，与上面 wire 同一条抛物线：低压最右一根、通信吊线
  const perch = [[.70, H - 1.59, .55, 1, -.19], [.30, 5.30, .50, .6, 0]].map(([dx, y, sag, r, dz]) => (t) => [pole(0)[0] + dx + (pole(1)[0] - pole(0)[0]) * t, y - sag * 4 * t * (1 - t) + .010 * r, pole(0)[1] + dz + 24 * t]);
  return { data: pack.subarray(0, used * 7), index, solid, perch };
}
return { PERCH, GULLS, buildMesh };
})();
