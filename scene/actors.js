// 会自己动的角色：水边的人 (Her)、电线上的小鸟 (Birds)、随鸟弹动的电线 (WireSway) 和远处的海鸥 (Gulls)。main.js 每帧推进它们，再把姿态交给 shaders/mesh.js。
// project 由 main.js 提供，把场景里的一点换算成画面坐标（-1 到 1）
const Actors = ({ canvas, reduced, project }) => {
const { clamp, smooth } = Ease, { PERCH, GULLS } = Models;

/* ---------- 水边的人 ---------- */
// 列车开过带起一阵风；她有时抬手按住帽子，有时转头目送，有时什么也不做。没有车时，隔几分钟才偶尔动一下
const Her = (() => {
  const v = [0, 0, 0], sp = [0, 0];                                     // 风、抬手、转头
  let was = 0, first = true, holdAt = 1e9, holdTo = 0, watch = false, idle = 100 + Math.random() * 120;
  function update(time, dt, head, tail, mid) {                          // head、tail：车头车尾越过她身后多远；mid：车身中点相对她的横向距离
    if (reduced) return;
    const here = head > 0 && tail < 0;
    v[0] += ((here ? 1 : 0) - v[0]) * (1 - Math.exp(-dt * (here ? 2.2 : .55)));      // 风来得快，去得慢
    if (was <= 0 && head > 0 && head < 9) {
      const r = first ? 0 : Math.random(); first = false;
      if (r < .30) { holdAt = time + .25; holdTo = time + 4.6 + Math.random() * 1.6; } else watch = r < .62;
      idle = time + 120 + Math.random() * 180;
    }
    was = head;
    if (tail > 46) watch = false;                                       // 车走远了，慢慢转回来
    if (time > idle) { idle = time + 150 + Math.random() * 200; holdAt = time; holdTo = time + 3.2 + Math.random() * 1.5; }
    const aim = [time > holdAt && time < holdTo ? 1 : 0, watch ? clamp(Math.atan2(mid, 28) - .40, -.40, .55) : 0];
    for (const i of [0, 1]) { const k = i ? 4 : 9; sp[i] += ((aim[i] - v[i + 1]) * k - sp[i] * 2 * Math.sqrt(k)) * dt; v[i + 1] += sp[i] * dt; }   // 临界阻尼：起落都有缓冲
  }
  return { v, update };
})();

/* ---------- 电线上的小鸟 ---------- */
// 鸟落线、起飞时那一跨电线弹一下：每根线留最近 4 次 [拨点, 时刻, 振幅(米)]；起飞蹬得比落线重；位移与顶点着色器里同一个式子
const WireSway = (() => {
  const u = new Float32Array(32), n = [0, 0]; for (let i = 0; i < 8; i++) u[i * 4 + 1] = -99;
  const at = (w, t, time) => { let y = 0; for (let k = w * 16; k < w * 16 + 16; k += 4) { const x = u[k], e = time - u[k + 1]; if (e > 0 && e < 2.5) y -= u[k + 2] * Math.min(t / x, (1 - t) / (1 - x)) * Math.sin(e * 25) * Math.exp(-e * 2.5); } return y; };
  return { u, at, now: 0, pluck(w, t, a, time) { if (!reduced) u.set([t, time, .04 * a * a, 0], (w * 4 + n[w]++ % 4) * 4); } };
})();
const SPAN = [[.098, .232], [.108, .200]], GAP = .0135;                 // 每根线上能落的一段；两只之间至少隔多远
const Birds = (() => {
  const all = PERCH.map(([w, t, dir, k], i) => ({ w, t, home: t, k, i, yaw: .19 + (dir < 0 ? Math.PI : 0) + Math.sin(i * 5.1) * .3, mode: 'sit', since: -9, v: [(i % 2 ? -1 : 1) * (1.6 + i * .37), 1.6 + i * .61 % 1, 7.5 + i * .43 % 1 * 3], dawn: 4.6 + i * .61 % 1 * .8, eve: 20.2 + i * .38 % 1 * .9, act: 'look', at: -9, len: 0, next: 1 + i * .7, look: [0, 0], was: [0, 0], lookAt: -9, cue: null, plucked: true }));
  const uPerch = new Float32Array(all.length * 4), uPose = new Float32Array(all.length * 4), uTilt = new Float32Array(all.length * 4), hash = (x) => { x = Math.sin(x * 127.1) * 43758.5453; return x - Math.floor(x); }, LEAVE = 9, COME = 6.5;
  let wires, lastFront = 9, settled = -20, gate = 0, stirAt = 40 + Math.random() * 30, singAt = 6 + Math.random() * 8, wet = 0;
  const pos = (b) => wires[b.w](b.t), pan = (p) => clamp(project(...p)[0], -1, 1), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const taken = (w, t, me) => all.some((o) => o !== me && o.w === w && /sit|come|move/.test(o.mode) && Math.abs(o.t - t) < GAP);
  const spot = (w, me, pref) => { if (pref != null && !taken(w, pref, me)) return pref; for (let n = 0; n < 16; n++) { const t = SPAN[w][0] + Math.random() * (SPAN[w][1] - SPAN[w][0]); if (!taken(w, t, me)) return t; } return null; };
  // 掉头、挪步做到一半被打断，也按做完算
  const commit = (b) => { if (b.act === 'turn') b.yaw += b.side * Math.PI; if (b.act === 'shuffle') b.t = b.to; b.act = 'look'; };
  const go = (b, time, wait, rest) => { const side = hash(b.i * 3.3 + time) < .6 ? -1 : 1; commit(b); Object.assign(b, { mode: 'leave', at: time + wait, rest: time + rest, plucked: false, v: [side * (1.2 + hash(b.i + time) * 3), 1.3 + hash(b.i * 2 + time) * 1.5, 7 + hash(b.i * 7 + time) * 4] }); };
  // 换个地方：先蹲一下，飞一道弧落到另一处
  const hop = (b, time, w, t) => { commit(b); const from = pos(b), to = wires[w](t), d = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
    Object.assign(b, { mode: 'move', from, fw: b.w, ft: b.t, w, t, home: t, at: time + .25, dur: clamp(.8 + d * .22, 1, 2.2), y0: b.yaw, yaw: .19 + (Math.random() < .5 ? Math.PI : 0) + (Math.random() - .5) * .5, plucked: false }); };
  // 先飞被惊到的那只，其余按离它远近依次跟上
  function scare(time, src) {
    const sat = all.filter((b) => b.mode === 'sit'); if (reduced || !sat.length) return false;
    const a = src || sat[Math.floor(Math.random() * sat.length)], p = pos(a); SkyAudio.flutter?.(pan(p));
    sat.forEach((b) => { const q = pos(b); go(b, time, b === a ? 0 : .08 + Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) * .1 + Math.random() * .05, 14 + Math.random() * 8); }); return true;
  }
  // 点在停着的鸟附近（约 90 像素内）才算惊动，最近那只先飞
  const near = (cx, cy, time) => { if (!wires) return false; let hit = null, best = 90;
    for (const b of all) if (b.mode === 'sit') { const [x, y, z] = pos(b), [u, v] = project(x, y + .08, z), d = Math.hypot((u * .5 + .5) * innerWidth - cx, (.5 - v * .5) * canvas.clientHeight - cy); if (d < best) { best = d; hit = b; } }
    return !!hit && scare(time, hit); };
  // 让旁边那只等手上的动作做完，再接一个指定的动作
  const nudge = (o, time, cue) => { o.cue = cue; o.next = Math.min(o.next, Math.max(o.at + o.len, time + .15 + Math.random() * .35)); };
  // 同一根线上挨着的，有时跟着往同一个方向看
  const echo = (b, time) => { for (const o of all) if (o !== b && o.mode === 'sit' && o.w === b.w && Math.abs(o.t - b.t) < .04 && !o.cue && Math.random() < .35) nudge(o, time, { act: 'look', dir: b.yaw + b.look[0], nod: b.look[1] }); };
  // 有鸟落到身边：挨得太近就挪开半步，否则回头看它一眼
  function land(b, time) {
    WireSway.pluck(b.w, b.t, .7, time); b.home = b.t;
    let o = null; for (const c of all) if (c !== b && c.mode === 'sit' && c.w === b.w && Math.abs(c.t - b.t) < .03 && (!o || Math.abs(c.t - b.t) < Math.abs(o.t - b.t))) o = c;
    if (!o || o.cue) return;
    const to = o.t + Math.sign(o.t - b.t) * .004, p = pos(b), q = pos(o);
    if (Math.abs(o.t - b.t) < .02 && Math.random() < .6 && !taken(o.w, to, o) && to > SPAN[o.w][0] && to < SPAN[o.w][1]) nudge(o, time, { act: 'shuffle', to });
    else nudge(o, time, { act: 'look', dir: Math.atan2(p[2] - q[2], p[0] - q[0]), nod: .1 });
  }
  // 停着时一件接一件的小动作：张望最多，其次翘尾、挪步、点一下身子、梳毛、掉头、抖羽；[名字, 累计概率, 时长]
  const ACTS = [['look', .44], ['flick', .60, .42], ['shuffle', .71, .32], ['bob', .77, .3], ['preen', .85, 1.4], ['turn', .93, .4], ['shake', 1, .45]];
  function pick(b, time) {
    commit(b);
    const r = hash(b.i * 7.7 + time * 3.1) * (1 - .45 * wet), d = hash(b.i * 2.9 + time * 5.3), c = b.cue; b.cue = null;   // 下雨时只剩张望、翘尾
    let [act, , len = .1] = ACTS.find(([, p]) => r < p);
    if (wet > .3 && d < .1) [act, len] = ['shake', .45];                // 偶尔抖掉身上的雨
    if (c) [act, len] = [c.act, c.act === 'shuffle' ? .32 : .1];
    else if (wet < .05 && time > singAt && time - b.since > 3) { act = 'sing'; b.n = 2 + (d < .5); len = .3 + b.n * .17; singAt = time + 9 + Math.random() * 16; SkyAudio.chirp?.(pan(pos(b)), b.n); }
    Object.assign(b, { act, at: time, len: act === 'preen' ? len * (.6 + d) : len, side: d < .5 ? -1 : 1 });
    if (act === 'look') { b.was = b.look; b.lookAt = time; b.look = c ? [clamp(wrap(c.dir - b.yaw), -1.4, 1.4), c.nod] : [(d - .5) * 2.6, (hash(d * 9 + b.i) - .4) * .6]; if (!c) echo(b, time); }
    if (act === 'shuffle') b.to = c ? b.home = c.to : clamp(b.t + b.side * (.0028 + .0018 * d), b.home - .005, b.home + .005);
    b.next = time + b.len + (.2 + hash(b.i + time * 1.7) ** 2 * 2.8) * (1 + 2.5 * wet);   // 多数间隔很短，偶尔发一会儿呆；雨里懒得动
  }
  // 隔一阵出点事：一只飞走过会儿再来，或换到别处落下
  function stir(time) {
    const sat = all.filter((b) => b.mode === 'sit' && time - b.since > 8); if (sat.length < 3) return;
    const b = sat[Math.floor(Math.random() * sat.length)];
    if (Math.random() < .5) go(b, time, .3, 25 + Math.random() * 45);
    else { const w = Math.random() < .5 ? 1 - b.w : b.w, t = spot(w, b); if (t != null && (w !== b.w || Math.abs(t - b.t) > .03)) hop(b, time, w, t); }
  }
  function update(time, h, front, rain = 0) {
    // 刚落稳不久就不再被列车惊起，否则每趟车都飞，线上总是空的
    if (lastFront < 0 && front >= 0 && front < 9 && time - settled > 25) scare(time);
    lastFront = front; wet = rain;
    if (!reduced && time > stirAt) { stirAt = time + 35 + Math.random() * 50; if (wet < .05) stir(time); }
    const gust = Her.v[0];                                              // 列车带起的风
    for (const b of all) {
      const want = h > b.dawn && h < b.eve, ph = b.i * 2.37;
      if (b.mode === 'sit' && !want) { if (reduced || time < .5) Object.assign(b, { mode: 'gone', rest: 0 }); else go(b, time, hash(ph + time) * 4, 12); }
      if (b.mode === 'leave' && !b.plucked && time > b.at) { b.plucked = true; WireSway.pluck(b.w, b.t, 1, time); }
      if (b.mode === 'leave' && time - b.at > LEAVE) b.mode = 'gone';
      if (b.mode === 'gone' && want && time > b.rest) {                 // 一只一只陆续回来，各找空位
        if (reduced) b.mode = 'sit';
        else if (time > gate) { const t = spot(b.w, b, b.home), w = t == null ? 1 - b.w : b.w, s = t ?? spot(w, b), side = Math.random() < .5 ? -1 : 1;
          if (s == null) b.rest = time + 4; else { gate = time + 1.2 + Math.random() * 3.5; Object.assign(b, { mode: 'come', w, t: s, at: time, v: [side * (1.2 + Math.random() * 3), 1.3 + Math.random() * 1.5, 7 + Math.random() * 4] }); } }
      }
      if (b.mode === 'come' && time - b.at > COME) { Object.assign(b, { mode: 'sit', since: settled = time, next: time + .6 + hash(ph + time) * .8, look: [0, 0], was: [0, 0] }); land(b, time); }
      if (b.mode === 'move' && !b.plucked && time > b.at) { b.plucked = true; WireSway.pluck(b.fw, b.ft, 1, time); }
      if (b.mode === 'move' && time - b.at > b.dur) { Object.assign(b, { mode: 'sit', since: time, next: time + .6 + hash(ph + time) * .8, look: [0, 0], was: [0, 0] }); land(b, time); }
      let t = b.t, yaw = b.yaw, open = 0, flap = 0, size = b.k, head = 0, nod = 0, pitch = 0, roll = 0, tail = 0, off = null;
      const u = b.mode === 'leave' ? time - b.at : b.mode === 'come' ? COME - Math.max(time - b.at, 0) : 0, air = b.mode === 'come' || b.mode === 'leave' && u > 0;
      if (b.mode === 'move') {
        const v = time - b.at, k = clamp(v / b.dur, 0, 1), s = smooth(0, 1, k), to = wires[b.w](b.t), d = to.map((x, j) => x - b.from[j]);
        off = [b.from[0] + d[0] * s - to[0], b.from[1] + d[1] * s + (.18 + Math.hypot(...d) * .06) * Math.sin(Math.PI * k) - to[1], b.from[2] + d[2] * s - to[2]];
        const dir = Math.atan2(d[2], d[0]); yaw = b.y0 + wrap(dir - b.y0) * smooth(0, .25, k); yaw += wrap(b.yaw - yaw) * smooth(.75, 1, k);   // 起飞转向去处，落下前转回来
        if (v < 0) open = -.8 * smooth(-.25, 0, v);
        else { const q = time * 40 + ph; open = smooth(0, .12, v) * smooth(1, .9, k); flap = (.12 + .95 * Math.sin(q - .45 * Math.sin(q))) * smooth(1, .9, k); pitch = .3 * smooth(.4, 0, v) + .5 * smooth(.6, .9, k) * smooth(1, .95, k); }
      } else if (!air && !reduced) {
        if (b.mode === 'sit' && time > b.next) pick(b, time);
        const e = time - b.at, k = clamp(e / b.len, 0, 1), on = k < 1, bump = Math.sin(k * Math.PI), lk = smooth(0, .08, time - b.lookAt);
        head = b.was[0] + (b.look[0] - b.was[0]) * lk; nod = b.was[1] + (b.look[1] - b.was[1]) * lk;   // 鸟转头是一下子扭过去，然后定住
        if (on && b.act === 'flick') { tail = .55 * Math.sin(k * Math.PI * 2) ** 2; pitch = -tail * .15; }
        if (on && b.act === 'bob') open = -.6 * bump;
        if (on && b.act === 'shuffle') { t = b.t + (b.to - b.t) * smooth(.1, .9, k); off = [0, .035 * bump, 0]; open = .18 * bump; flap = .3; }
        if (on && b.act === 'turn') { yaw += b.side * Math.PI * smooth(.15, .85, k); off = [0, .055 * bump, 0]; open = .28 * bump; flap = .4 * Math.sin(e * 45); }
        if (on && b.act === 'preen') { const w = smooth(0, .18, e) * smooth(b.len, b.len - .18, e); head += (b.side * 2.3 - head) * w; nod += (.55 + .12 * Math.sin(e * 23) - nod) * w; }
        if (on && b.act === 'shake') { open = .22 * bump; flap = .35 * Math.sin(e * 70); roll = .09 * Math.sin(e * 52) * bump; }
        if (on && b.act === 'sing') { const w = smooth(0, .12, e) * smooth(b.len, b.len - .15, e), s = (e - .12) / .17;   // 仰头，每一声把嘴往上一抬
          nod += (-.4 - (s > 0 && s < b.n ? .3 * Math.sin(Math.PI * (s % 1)) : 0) - nod) * w; head *= 1 - .5 * w; pitch += .1 * w; tail -= .15 * w; }
        const l = time - b.since;                                       // 刚落下时蹲一下、翘一下尾巴稳住；起飞前先下蹲
        open += -Math.exp(-l * 4.5) * Math.sin(Math.min(l * 8, Math.PI)) - smooth(-.16, 0, u) * (b.mode === 'leave' ? .8 : 0);
        tail += .45 * Math.exp(-l * 3) * Math.sin(Math.min(l * 7, Math.PI));
        pitch += .03 * Math.sin(time * 1.3 + ph) * Math.sin(time * .41 + ph * 3); tail -= pitch;   // 站在线上随时在找平衡
        open -= .6 * wet + .55 * gust; size *= 1 + .1 * wet; nod += .25 * wet; tail -= .15 * wet;   // 雨里缩着、蓬起来；风里压低
        pitch += .26 * gust * Math.cos(yaw); roll += .26 * gust * Math.sin(yaw);                       // 向来风的一侧倾，稳住
      }
      if (air) {
        const L = b.mode === 'leave', g = u * u / (u + .7), hop = L ? .30 * (1 - Math.exp(-u * 5)) : .16 * smooth(0, .8, u);
        // 离线一段之后是小鸟特有的波浪式飞法：扇两三下、收起翅膀滑一截，身子跟着一起一伏
        const steady = smooth(.8, 1.5, u), c = (time + ph) / .58 % 1, fold = steady * smooth(.55, .63, c) * smooth(1, .93, c);
        const bob = steady * .05 * (c < .6 ? -Math.cos(Math.PI * c / .6) : Math.cos(Math.PI * (c - .6) / .4));
        off = [b.v[0] * g, b.v[1] * g + hop + bob, b.v[2] * g]; open = smooth(0, L ? .16 : .30, u) + fold;   // 超过 1 的部分表示翅膀收拢、腿仍收着
        const s = L ? 1 : -1, x = clamp(u / .9, 0, 1);
        let turn = Math.atan2(s * b.v[2], s * b.v[0]) - b.yaw; turn = Math.atan2(Math.sin(turn), Math.cos(turn)); yaw += turn * smooth(0, .9, u);
        roll = clamp(turn * 6 * x * (1 - x) / .9 * s * .12, -.6, .6) + .07 * steady * Math.sin(time * 2.3 + ph);   // 转弯时向内侧压翅
        pitch = L ? .3 * smooth(1.2, .15, u) : .55 * smooth(1, .35, u) * smooth(0, .3, u);                     // 起飞仰头爬升，落线前仰身刹车
        const q = time * 40 + ph; flap = .12 + (.95 - .2 * steady) * Math.sin(q - .45 * Math.sin(q));            // 下扑快、上抬慢
        size *= smooth(L ? LEAVE : COME, (L ? LEAVE : COME) - 2, u);
      }
      const p = b.mode === 'gone' ? [0, -99, 5] : wires[b.w](t);
      uPerch.set([p[0] + (off ? off[0] : 0), p[1] + (off ? off[1] : 0), p[2] + (off ? off[2] : 0), yaw], b.i * 4); uPose.set([open, flap, size, head], b.i * 4); uTilt.set([pitch, roll, tail, nod], b.i * 4);
    }
  }
  return { uPerch, uPose, uTilt, near, update, set wires(w) { wires = w.map((f, k) => (t) => { const p = f(t); p[1] += WireSway.at(k, t, WireSway.now); return p; }); } };
})();

/* ---------- 远处的海鸥 ---------- */
// 海鸥一拨一拨地路过：有的从近处掠过、越飞越小没入天边，有的从天边的小点飞到近前、侧身掠出画面，有的只是横穿。走了就不再回头；天空空一阵，再来只数、远近、高度都不同的另一拨。
// 一天里多半朝同一个方向去，偶尔有逆行的。傍晚最后一拨朝右远方归巢，清晨第一拨从远方飞回。
// 每只鸟在看不见的领头点周围有个位置，隔一阵慢慢挪一个；转向有惯性，朝向、侧倾、扇翅都由飞行本身得出
const Gulls = (() => {
  const uGull = new Float32Array(GULLS * 8), { RISE, SET } = daylight, GONE = 300, FAR = 190;   // GONE：不在场的鸟放到画面外的高处；FAR：远到看不见的距离，shaders/mesh.js 在那里把鸟缩没
  const span = (a, b) => a + Math.random() * (b - a), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), ease = (dt, rate) => 1 - Math.exp(-dt * rate);
  // flock：此刻在场的鸟，空的就是天上没有；nextAt：下一拨什么时候来；roost：该归巢了；whole：晨出或暮归的整群还没飞
  const lead = { dir: Math.random() < .5 ? -1 : 1 }; let flock = null, clock = 0, nextAt = 0, roost = false, whole = false;
  // 朝 (dx, dz) 的方向转：转弯的快慢也是慢慢变的，轨迹才圆
  function steer(o, dx, dz, dt, most, rate) {
    o.turn += (clamp(wrap(Math.atan2(dx, dz) - o.yaw) * .8, -most, most) - o.turn) * ease(dt, rate); o.yaw += o.turn * dt;
    o.p[0] += Math.sin(o.yaw) * o.speed * dt; o.p[2] += Math.cos(o.yaw) * o.speed * dt;
  }
  // 三种航线，x 是画面半宽与距离之比，dir 是去的那一侧。电线杆高 8.5、列车在 46，鸟都从上方过。
  // yaw：起步的朝向；bank：飞到这么近就侧身往画面外拐
  const outside = (x, z) => 1 + 18 / (x * z);                           // 整拨都在画面外的横向位置
  const ROUTES = {
    away(x, dir) { const z = span(30, 44); return { p: [-dir * x * z * outside(x, z), span(13, 17), z], to: [dir * x * 230 * span(.05, .6), span(24, 46), 230], yaw: dir * 1.4 }; },
    toward(x, dir) { return { p: [-dir * x * 198 * span(.05, .6), span(22, 42), 198], to: [dir * x * 30, span(13, 17), 30], bank: 58 }; },
    across(x, dir) { const z = span(58, 80), end = span(58, 110); return { p: [-dir * x * z * outside(x, z), z * span(.18, .34), z], to: [dir * (x * end + 60), end * span(.18, .34), end] }; },
  };
  // 来一拨：n 只，走 route 这条航线；skip 是先飞掉的秒数
  function spawn(baseX, X, route, n, dir, skip = 0) {
    const wide = Math.sqrt(n / GULLS), pace = span(4.2, 5.4);
    const place = () => { const far = Math.random() < .14 ? 1.9 : 1; return [8 * far, 3 * far, 5].map((r) => span(-r, r) * wide); };   // 偶尔有一只落得远些
    const { p, to, bank = 0, yaw = Math.atan2(to[0] - p[0], to[2] - p[2]) } = ROUTES[route](X, dir); p[0] += baseX; to[0] += baseX;
    Object.assign(lead, { p, to, bank, dir, yaw, turn: 0, speed: pace, place, sway: span(0, 6) });
    flock = Array.from({ length: n }, () => { const slot = place(); return { p: p.map((x, i) => x + slot[i]), slot, want: slot, yaw, aim: yaw, lag: span(.5, 1.6), sway: span(0, 6), turn: 0, speed: pace, pace: 1, climb: 0, until: clock + span(4, 20), shift: clock + span(0, 4), lazy: Math.random() < .5, glide: .5, beat: span(0, 6), rate: span(12.5, 15.5) }; });
    for (let t = 0; t < skip; t += .05) { clock += .05; step(.05); }
  }
  function arrive(baseX, X) {
    if (whole) { whole = false; spawn(baseX, X, roost ? 'away' : 'toward', GULLS, 1); return; }
    const r = Math.random(), n = r < .25 ? span(1, 3) : r < .75 ? span(3, 6) : span(6, GULLS + 1), k = Math.random();
    spawn(baseX, X, k < .42 ? 'away' : k < .8 ? 'toward' : 'across', Math.floor(n), Math.random() < .75 ? lead.dir : -lead.dir);
  }
  function step(dt) {
    const to = lead.to, weave = .16 * Math.sin(clock * .13 + lead.sway) + .07 * Math.sin(clock * .31 + lead.sway * 2);   // 航线带一点缓弧，不走直线
    lead.p[1] += clamp((to[1] - lead.p[1]) * .05, -.5, .5) * dt;
    const a = (lead.p[2] < lead.bank ? lead.dir * 1.5 : Math.atan2(to[0] - lead.p[0], to[2] - lead.p[2])) + weave; steer(lead, Math.sin(a), Math.cos(a), dt, .22, .5);
    for (const b of flock) {
      if (clock > b.until) { b.want = lead.place(); b.until = clock + span(8, 26); b.pace = span(.92, 1.1); }
      b.slot = b.slot.map((x, i) => x + (b.want[i] - x) * ease(dt, .12));
      const d = [0, 1, 2].map((i) => lead.p[i] + b.slot[i] - b.p[i]);
      d[1] = Math.max(d[1], 11 - b.p[1]); let dodge = 0;
      for (const o of flock) if (o !== b) {                             // 靠得太近就让开：转弯来不及，主要靠一只抬高、一只压低
        const e = [0, 1, 2].map((i) => b.p[i] - o.p[i]), r = Math.hypot(...e) + .01;
        if (r < 4) { for (const i of [0, 2]) d[i] += e[i] / r * (4 - r) * 3; dodge += Math.sign(e[1]) * (4 - r) * .5; }
      }
      // 各自慢半拍跟上领头点的方向，再带一点自己的偏摆，整群就不会像一块板子那样齐转。
      // 按差距补的速度永远小于前进的，所以只会快慢偏斜，不会为了归位绕圈
      b.aim += wrap(lead.yaw - b.aim) * ease(dt, b.lag);
      const pull = Math.min(.14, lead.speed * .5 / (Math.hypot(d[0], d[2]) + .01)), way = b.aim + .13 * Math.sin(clock * .42 + b.sway);
      const vx = Math.sin(way) * lead.speed + d[0] * pull, vz = Math.cos(way) * lead.speed + d[2] * pull;
      b.speed += (clamp(Math.hypot(vx, vz) * b.pace, 2.6, 7) - b.speed) * ease(dt, .6);
      steer(b, vx, vz, dt, .75, 1.3); b.p[2] = clamp(b.p[2], 24, 240);
      // 扇几下抬高一点，滑翔时缓缓沉下去；要爬升就扇翅，下滑就收住
      if (clock > b.shift) { b.lazy = !b.lazy; b.shift = clock + (b.lazy ? span(2, 7) : span(1.2, 3.5)); }
      b.climb += (clamp(d[1] * .25 + dodge + (b.lazy ? -.16 : .22), -1, 1) - b.climb) * ease(dt, .8); b.p[1] += b.climb * dt;
      b.glide += ((b.climb > .4 ? 0 : b.climb < -.3 || b.lazy ? 1 : 0) - b.glide) * ease(dt, 2.2);
      b.beat = (b.beat + dt * (b.rate + Math.max(b.climb, 0) * 2)) % (Math.PI * 2);
    }
  }
  const left = (baseX, X) => flock.every((b) => lead.to[2] > FAR && b.p[2] > FAR || (b.p[0] - baseX) * lead.dir > X * b.p[2] + 3);   // 全都飞没影了，或从前方出了画面
  function update(dt, h, baseX, X) {
    const was = roost; roost = h < RISE - .55 || h > SET - .9; clock += dt = Math.min(dt, .1);
    // 归巢本身要飞一会儿；拨时间轴直接拨进夜里时来不及飞，就整群升出画面
    const lift = h > 12 ? smooth(SET + .35, SET + .9, h) : smooth(RISE - .55, RISE - .95, h);
    if (!flock) {                                                       // 打开页面：白天从半路起步，一开场就看得见鸟飞近
      flock = [];
      if (!roost) spawn(baseX, X, 'toward', Math.floor(span(4, 8)), lead.dir, 20);
    } else if (roost !== was) { whole = true; nextAt = clock + span(1, 5); }
    if (lift === 1) { flock = []; whole = false; }
    if (flock.length) { step(dt); if (left(baseX, X)) { flock = []; nextAt = clock + (whole ? span(2, 6) : span(10, 40)); } }
    else if (clock > nextAt && (!roost || whole)) arrive(baseX, X);
    for (let i = 0; i < GULLS; i++) {
      const b = flock[i];
      if (b) uGull.set([b.p[0], b.p[1] + lift * 140, b.p[2], b.yaw, -clamp(b.turn * 1.1, -.7, .7), b.beat, b.glide, b.climb * .35], i * 8); else uGull[i * 8 + 1] = GONE;
    }
  }
  return { uGull, update };
})();

return { Her, Birds, WireSway, Gulls };
};
