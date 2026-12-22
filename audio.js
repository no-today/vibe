// 环境声全部由 WebAudio 实时合成，随画面里的时刻与列车位置变化；音乐来自 music/list.js。
const SkyAudio = (() => {
'use strict';
const btn = document.querySelector('#sound'), title = document.querySelector('#track');
const { clamp, smooth } = Ease;
const rand = (a, b) => a + Math.random() * (b - a);

/* ---------- 合成 ---------- */
function build(ctx) {
  const master = ctx.createGain(), limit = ctx.createDynamicsCompressor(), amb = ctx.createGain(), away = ctx.createGain(), level = ctx.createGain();   // away：切到后台时单独淡出环境声；level：访客调的环境声音量
  limit.threshold.value = -12; limit.ratio.value = 6;
  amb.connect(away).connect(level).connect(master).connect(limit).connect(ctx.destination); master.gain.value = 0;

  // 8 秒立体声粉噪，首尾交叉淡化以便无缝循环
  const sr = ctx.sampleRate, N = sr * 8, F = sr / 2, pink = ctx.createBuffer(2, N, sr);
  for (let ch = 0; ch < 2; ch++) {
    const raw = new Float32Array(N + F); let a = 0, b = 0, c = 0;
    for (let i = 0; i < raw.length; i++) { const w = Math.random() * 2 - 1; a = .99765 * a + w * .0990460; b = .963 * b + w * .2965164; c = .57 * c + w * 1.0526913; raw[i] = (a + b + c + w * .1848) * .16; }
    const out = pink.getChannelData(ch); out.set(raw.subarray(0, N));
    for (let i = 0; i < F; i++) { const k = i / F; out[i] = raw[i] * Math.sqrt(k) + raw[N + i] * Math.sqrt(1 - k); }
  }
  const noise = (type, freq, q, offset) => {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = pink; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0;
    s.connect(f).connect(g); s.start(0, offset); return { f, g };
  };
  const water = noise('lowpass', 620, .3, 0), lap = noise('bandpass', 520, .9, 2.1), wind = noise('bandpass', 380, .7, 4.3), rumble = noise('lowpass', 150, .5, 5.7), hiss = noise('bandpass', 1400, .5, 1.2), shower = noise('highpass', 1900, .3, 3.3), patter = noise('bandpass', 900, .5, 6.1);
  for (const n of [water, lap, wind, shower, patter]) n.g.connect(amb);
  const trainPan = ctx.createStereoPanner(); trainPan.connect(amb); rumble.g.connect(trainPan); hiss.g.connect(trainPan);

  const panned = (pan) => { const p = ctx.createStereoPanner(); p.pan.value = pan; p.connect(amb); return p; };
  const soon = (param, v, t = .6) => param.setTargetAtTime(v, ctx.currentTime, t);

  // 日暮蝉：一串清脆的「カナカナカナ」，越叫越慢、音高微降
  function higurashi(level) {
    const t0 = ctx.currentTime + .05, o = ctx.createOscillator(), h = ctx.createOscillator(), hg = ctx.createGain(), g = ctx.createGain(), n = 20 + Math.floor(rand(0, 8)), f = rand(3900, 4400);
    o.type = h.type = 'sine'; hg.gain.value = .22; g.gain.value = 0;
    let t = t0;
    for (let i = 0; i < n; i++) {
      const k = i / n, d = .088 + .075 * k, a = level * Math.sin(Math.PI * (.12 + .86 * k)) ** .8;
      g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(a, t + .012); g.gain.exponentialRampToValueAtTime(.0001, t + d * .86);
      for (const [osc, m] of [[o, 1], [h, 1.5]]) { osc.frequency.setValueAtTime(f * m * (1.02 - .05 * k), t); osc.frequency.linearRampToValueAtTime(f * m * (.985 - .05 * k), t + d * .8); }
      t += d;
    }
    o.connect(g); h.connect(hg).connect(g); g.connect(panned(rand(-.8, .8))); o.start(t0); h.start(t0); o.stop(t + .1); h.stop(t + .1);
  }
  // 铃虫：「リーン、リーン」
  function suzumushi(level) {
    const t0 = ctx.currentTime + .05, o = ctx.createOscillator(), am = ctx.createOscillator(), ag = ctx.createGain(), vca = ctx.createGain(), g = ctx.createGain();
    o.frequency.value = rand(4000, 4500); am.frequency.value = rand(24, 30); ag.gain.value = .5; vca.gain.value = .5; am.connect(ag).connect(vca.gain); g.gain.value = 0;
    const n = 2 + Math.floor(rand(0, 3)); let t = t0;
    for (let i = 0; i < n; i++) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level, t + .42); g.gain.linearRampToValueAtTime(0, t + .88); t += rand(1.0, 1.15); }
    o.connect(vca).connect(g).connect(panned(rand(-.9, .9))); o.start(t0); am.start(t0); o.stop(t); am.stop(t);
  }
  // 车轮压过钢轨接缝
  function clack(t, level) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), o = ctx.createOscillator(), og = ctx.createGain();
    s.buffer = pink; f.type = 'bandpass'; f.frequency.value = rand(620, 820); f.Q.value = 1.1;
    g.gain.setValueAtTime(level * 1.5, t); g.gain.exponentialRampToValueAtTime(.0001, t + .07);
    o.frequency.setValueAtTime(118, t); o.frequency.exponentialRampToValueAtTime(62, t + .09); og.gain.setValueAtTime(level * .9, t); og.gain.exponentialRampToValueAtTime(.0001, t + .12);
    s.connect(f).connect(g).connect(trainPan); o.connect(og).connect(trainPan); s.start(t, rand(0, 7), .1); o.start(t); o.stop(t + .14);
  }
  function drop(pan, power) {
    const t = ctx.currentTime, p = panned(clamp(pan, -1, 1) * .7);
    for (const [dt, f, a] of [[0, rand(520, 700), .11], [.07, rand(900, 1200), .05]]) {
      const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(f, t + dt); o.frequency.exponentialRampToValueAtTime(f * 1.9, t + dt + .09);
      g.gain.setValueAtTime(0, t + dt); g.gain.linearRampToValueAtTime(a * power, t + dt + .006); g.gain.exponentialRampToValueAtTime(.0001, t + dt + .2); o.connect(g).connect(p); o.start(t + dt); o.stop(t + dt + .22);
    }
  }
  // 花火的闷响：隔着几百米水面，光先到、声后到，高频早被空气吃掉
  function boom(pan) {
    const t = ctx.currentTime + rand(1.7, 2.3), p = panned(clamp(pan, -1, 1) * .6), o = ctx.createOscillator(), og = ctx.createGain(), s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.frequency.setValueAtTime(74, t); o.frequency.exponentialRampToValueAtTime(34, t + .45); og.gain.setValueAtTime(0, t); og.gain.linearRampToValueAtTime(.26, t + .018); og.gain.exponentialRampToValueAtTime(.0001, t + .9);
    s.buffer = pink; s.loop = true; f.type = 'lowpass'; f.frequency.setValueAtTime(420, t); f.frequency.exponentialRampToValueAtTime(110, t + 1.6);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.55, t + .03); g.gain.exponentialRampToValueAtTime(.06, t + .7); g.gain.exponentialRampToValueAtTime(.0001, t + 2.6);   // 拖长的尾音是远山的回声
    o.connect(og).connect(p); s.connect(f).connect(g).connect(p); o.start(t); o.stop(t + 1); s.start(t, rand(0, 5)); s.stop(t + 2.7);
  }
  // 小鸟惊飞：一阵细碎的扑翅
  function flutter(pan) {
    const p = panned(clamp(pan, -1, 1) * .7);
    for (let b = 0; b < 4; b++) {
      let t = ctx.currentTime + .02 + b * rand(.06, .13); const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), n = 9 + Math.floor(rand(0, 6));
      s.buffer = pink; s.loop = true; f.type = 'bandpass'; f.frequency.value = rand(1500, 2600); f.Q.value = .8; g.gain.value = 0; s.start(t, rand(0, 6));
      for (let i = 0; i < n; i++) { const d = rand(.048, .062); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.10 * (1 - i / n), t + .012); g.gain.exponentialRampToValueAtTime(.0001, t + d); t += d; }
      s.connect(f).connect(g).connect(p); s.stop(t + .02);
    }
  }
  // 小鸟啾鸣：两三声又短又亮的上挑音，每声音高略有出入；间隔和画面里抬嘴的节拍一致
  function chirp(pan, n = 2) {
    const p = panned(clamp(pan, -1, 1) * .7), f = rand(3300, 4400); let t = ctx.currentTime + .12;
    for (let i = 0; i < n; i++, t += .17) {
      const o = ctx.createOscillator(), g = ctx.createGain(), d = rand(.06, .09), k = f * rand(.9, 1.1);
      o.frequency.setValueAtTime(k * .75, t); o.frequency.exponentialRampToValueAtTime(k * 1.12, t + d * .4); o.frequency.exponentialRampToValueAtTime(k * .88, t + d);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.022, t + .008); g.gain.exponentialRampToValueAtTime(.0001, t + d);
      o.connect(g).connect(p); o.start(t); o.stop(t + d + .02);
    }
  }
  const SCALE = [0, 2, 5, 7, 9, 12, 14];                       // 五声音阶，连点也不会难听
  function chime(pan, high) {
    const t = ctx.currentTime, p = panned(clamp(pan, -1, 1) * .7), f = 587.33 * 2 ** (SCALE[Math.round(clamp(high, 0, 1) * 6)] / 12);
    for (const [m, a, d] of [[1, .050, 2.6], [2.76, .016, 1.3], [5.4, .006, .6]]) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = f * m; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + .008); g.gain.exponentialRampToValueAtTime(.0001, t + d); o.connect(g).connect(p); o.start(t); o.stop(t + d); }
  }

  // 远处的ウミネコ：「ミャーオ、ミャーオ」。锯齿波过共振峰再压掉高频，只留个遥远的轮廓
  function gull(level) {
    const t0 = ctx.currentTime + .05, o = ctx.createOscillator(), lfo = ctx.createOscillator(), lg = ctx.createGain(), bp = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = 'sawtooth'; lfo.frequency.value = rand(24, 32); lg.gain.value = 34; bp.type = 'bandpass'; bp.frequency.value = rand(1700, 2100); bp.Q.value = 1.3; lp.type = 'lowpass'; lp.frequency.value = 2800; g.gain.value = 0;
    const n = 2 + Math.floor(rand(0, 3)), f = rand(950, 1100); let t = t0;
    for (let i = 0; i < n; i++) {
      const d = rand(.5, .62), a = level * (1 - .22 * i), k = 1 - .05 * i;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + .09); g.gain.linearRampToValueAtTime(a * .8, t + d * .6); g.gain.linearRampToValueAtTime(0, t + d);
      o.frequency.setValueAtTime(f * k, t); o.frequency.linearRampToValueAtTime(f * k * 1.62, t + d * .3); o.frequency.linearRampToValueAtTime(f * k * 1.08, t + d);
      t += d + rand(.16, .3);
    }
    lfo.connect(lg).connect(o.frequency); o.connect(bp).connect(lp).connect(g).connect(panned(rand(-.9, .9)));
    o.start(t0); lfo.start(t0); o.stop(t); lfo.stop(t);
  }

  // 一个带起落的单音：notes 是 [相对时刻, 频率, 滑到的频率, 时长, 音量]
  function sing(notes, { type = 'sine', pan = rand(-.9, .9), low = 0, at = .05 } = {}) {
    const t0 = ctx.currentTime + at, p = panned(pan); let dest = p;
    if (low) { dest = ctx.createBiquadFilter(); dest.type = 'lowpass'; dest.frequency.value = low; dest.connect(p); }
    for (const [dt, f0, f1, d, a, rise = .25] of notes) {
      const o = ctx.createOscillator(), g = ctx.createGain(), t = t0 + dt; o.type = type;
      o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + d);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + d * rise); g.gain.linearRampToValueAtTime(0, t + d); o.connect(g).connect(dest); o.start(t); o.stop(t + d + .02);
    }
  }
  // 敲击后自然衰减的声音：parts 是 [频率, 音量, 衰减秒数]
  function strike(dt, parts, dest) {
    const t = ctx.currentTime + .05 + dt;
    for (const [f, a, d] of parts) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + .004); g.gain.exponentialRampToValueAtTime(.0001, t + d); o.connect(g).connect(dest); o.start(t); o.stop(t + d + .02); }
  }
  // 风铃：一阵风过，玻璃轻碰几下
  function furin(l) { const p = panned(rand(-.8, .8)), f = rand(2100, 2900); let t = 0; for (let i = 2 + Math.floor(rand(0, 4)); i > 0; i--) { const a = l * rand(.4, 1), k = rand(.995, 1.005); strike(t, [[f * k, a, 1.9], [f * 2.71 * k, a * .30, .9], [f * 4.9 * k, a * .10, .35]], p); t += rand(.16, .75); } }
  // 树莺：「ホー……ホケキョ」
  function uguisu(l) { const k = rand(.94, 1.06); sing([[0, 1720 * k, 1740 * k, rand(.8, 1.2), l * .8, .8], [1.28, 2350 * k, 3300 * k, .09, l], [1.39, 3350 * k, 2500 * k, .10, l], [1.52, 2150 * k, 3050 * k, .10, l], [1.62, 3050 * k, 1900 * k, .20, l, .15]]); }
  // 油蝉与蛁蟟：「ミーン、ミンミンミン、ミー」
  function semi(l) {
    const t0 = ctx.currentTime + .05, o = ctx.createOscillator(), am = ctx.createOscillator(), ag = ctx.createGain(), v = ctx.createGain(), bp = ctx.createBiquadFilter(), g = ctx.createGain(); let t = t0;
    o.type = 'sawtooth'; o.frequency.value = rand(1280, 1420); bp.type = 'bandpass'; bp.frequency.value = rand(3800, 4400); bp.Q.value = 7; am.frequency.value = rand(92, 118); ag.gain.value = v.gain.value = .5; am.connect(ag).connect(v.gain); g.gain.setValueAtTime(0, t);
    const call = (d, a) => { g.gain.linearRampToValueAtTime(a, t + d * .35); g.gain.linearRampToValueAtTime(a * .22, t + d); t += d; };
    call(1.1, l * .7); for (let i = 5 + Math.floor(rand(0, 5)); i > 0; i--) call(rand(.34, .42), l); g.gain.linearRampToValueAtTime(l * .8, t + .3); g.gain.linearRampToValueAtTime(0, t + 1.9); t += 1.9;
    // 混一半窄带噪声进去，沙沙的才像虫翅，纯锯齿波像蜂鸣器
    const s = ctx.createBufferSource(), sg = ctx.createGain(); s.buffer = pink; s.loop = true; sg.gain.value = 9; s.connect(sg).connect(bp); s.start(t0, rand(0, 7)); s.stop(t);
    o.connect(bp).connect(v).connect(g).connect(panned(rand(-.9, .9))); o.start(t0); am.start(t0); o.stop(t); am.stop(t);
  }
  // 远处渡船的汽笛，隔海传来只剩低音；隔一会儿有一声更轻的回音
  function horn(l) { const pan = rand(-.8, .8), f = rand(128, 150), d = rand(1.8, 2.8); for (const [at, a] of [[.05, l], [.95, l * .22]]) sing([[0, f * .98, f, d, a, .18], [0, f * 1.26 * .98, f * 1.26, d, a * .7, .2]], { type: 'sawtooth', low: 420, pan, at }); }
  // 青叶鸮：「ホッホ、ホッホ」
  function owl(l) { const n = []; for (let i = 0, m = 3 + Math.floor(rand(0, 4)), k = rand(.95, 1.05); i < m; i++) for (const d of [0, .27]) n.push([i * 1.02 + d, 610 * k, 560 * k, .17, l, .3]); sing(n, { low: 1200 }); }
  // 稻田里的雨蛙：两三只你一声我一声
  function frogs(l) { for (let c = 2 + Math.floor(rand(0, 2)); c > 0; c--) { const n = [], f = rand(950, 1350); let t = rand(0, 1.2); for (let i = 6 + Math.floor(rand(0, 9)); i > 0; i--) { for (let q = 0; q < 4; q++) n.push([t + q * .022, f, f * 1.12, .018, l * (.5 + .16 * q), .4]); t += rand(.19, .25); } sing(n, { type: 'triangle', low: 2600 }); } }
  // 鱼跃出水面又落回去
  function fish(l) { const pan = rand(-.9, .9); drop(pan, l); const t = ctx.currentTime + .03, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = pink; f.type = 'bandpass'; f.frequency.value = rand(900, 1500); f.Q.value = .7; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(l * .10, t + .015); g.gain.exponentialRampToValueAtTime(.0001, t + .35); s.connect(f).connect(g).connect(panned(pan * .7)); s.start(t, rand(0, 7), .4); }
  // 远处的道口：列车来之前先响起来「カンカンカン」
  let crossing = 0;
  function kankan(l) { strike(0, [[702, l, .34], [1060, l * .45, .22], [2190, l * .12, .08]], crossing); }

  // 每种声音在一天里何时出现、隔几秒一次。mood 每隔一两分钟重掷一次：有的歇下、有的起劲，所以同一个时刻每回听到的都不一样
  const bell = (a, b, c, d) => (h) => smooth(a, b, h) * (1 - smooth(c, d, h)), nightly = (h) => h > 12 ? smooth(19.2, 20.4, h) : 1 - smooth(3.6, 4.6, h);
  const LIFE = [
    { f: gull, l: .018, gap: [8, 20], odds: .9, when: bell(6.4, 7.4, 16.6, 17.6) },
    { f: higurashi, l: .020, gap: [2.4, 5.5], odds: .9, when: (h) => Math.max(bell(16.6, 17.8, 19, 19.7)(h), bell(4.2, 4.8, 6, 6.8)(h)) },
    { f: suzumushi, l: .011, gap: [1.4, 3.6], odds: .9, when: nightly },
    { f: uguisu, l: .018, gap: [9, 24], odds: .7, when: bell(4.6, 5.4, 9.5, 11) },
    { f: semi, l: .026, gap: [5, 14], odds: .65, when: bell(8.5, 10, 15.8, 16.8) },
    { f: furin, l: .014, gap: [12, 34], odds: .6, when: bell(8, 9.5, 20.5, 22) },
    { f: frogs, l: .018, gap: [5, 13], odds: .6, when: (h) => h > 12 ? smooth(19, 20, h) : 1 - smooth(3.4, 4.4, h) },
    { f: owl, l: .022, gap: [16, 45], odds: .5, when: (h) => h > 12 ? smooth(20.4, 21.4, h) : 1 - smooth(3, 4, h) },
    { f: horn, l: .030, gap: [50, 150], odds: .6, when: () => 1 },
    { f: fish, l: .55, gap: [18, 60], odds: .8, when: () => 1 },
  ].map((x) => ({ ...x, next: 0, turn: 0, busy: 1, mood: 1 }));
  function stir(t, hour, rain) {
    for (const x of LIFE) {
      if (t > x.turn) { x.turn = t + rand(50, 130); x.busy = Math.random() < x.odds ? rand(.7, 1.9) : 0; x.mood = rand(.6, 1); }
      if (!x.next) x.next = t + rand(.5, x.gap[1] * .6);
      const w = x.busy ? x.when(hour) : 0;
      if (w < .1) { x.next = Math.max(x.next, t + rand(.3, x.gap[0])); continue; }      // 轮到它的时段时，各自错开一会儿再开口
      if (t < x.next) continue;
      x.next = t + rand(...x.gap) * x.busy;
      const dry = x.f === horn || x.f === fish || x.f === frogs ? 1 : 1 - rain;          // 下雨时虫鸟都歇着
      if (dry > .3) x.f(x.l * w * x.mood * rand(.45, 1) * dry);
    }
  }

  let nextJoint = 0, nextSlow = 0, nextKan = 0, kan = false, was = 0;
  const A0 = rand(0, 900), B0 = rand(0, 900);                  // 风和浪的起伏每次来都从不同的地方开始
  function tick({ hour, train, near, rain = 0 }) {
    const t = ctx.currentTime;
    if (t > nextSlow) {                                        // 缓慢起伏，不必每帧算
      nextSlow = t + .25;
      const gust = .5 + .28 * Math.sin((t + A0) * .19) + .22 * Math.sin((t + B0) * .083);
      soon(water.g.gain, .20 + .035 * Math.sin((t + A0) * .31)); soon(lap.g.gain, .05 * Math.max(0, Math.sin((t + B0) * .9) * Math.sin((t + A0) * .37)) , .35);
      soon(wind.g.gain, .05 + .15 * gust); soon(wind.f.frequency, 300 + 260 * gust);
      soon(shower.g.gain, rain * .10); soon(patter.g.gain, rain * .09);
      soon(rumble.g.gain, .42 * near ** 1.6, .3); soon(hiss.g.gain, .05 * near ** 2, .3); soon(trainPan.pan, clamp(train, -1, 1) * .8, .2);
    }
    if (near > .04 && t > nextJoint) {                         // 25 m 一根轨，17 m/s：ガタン、ゴトン
      nextJoint = t + 1.47; const l = .34 * near ** 1.4;
      for (const [d, k] of [[0, 1], [.124, .8], [.36, .9], [.484, .7]]) clack(t + .03 + d, l * k);
    }
    // 不是每趟车都听得见道口：约六成。车开过画面中间就停
    if (train < was - .5) kan = Math.random() < .6;
    const coming = train > was + 1e-5 && train < .35; was = train;
    if (kan && coming && t > nextKan) { nextKan = t + .47; if (!crossing) crossing = panned(.75); kankan(.016 * (1 - rain * .5)); }
    stir(t, hour, rain);
  }
  return { boom, flutter, chirp, master, amb, away, level, tick, drop, chime, soon };
}


/* ---------- 音乐：每个时段有自己的曲子，跟着天色换 ---------- */
// 一项可以只写文件名（任何时刻都能放），也可以写 { file, from, to, gain }
const list = (window.MUSIC || []).map((x) => typeof x === 'string' ? { file: x } : x).filter((x) => x && x.file).map((x) => ({ gain: 1, at: 0, bad: false, ...x }));
const player = new Audio(); player.preload = 'none';
// 访客调的音量，0 ~ 1，记在本机；按平方换算，听感才均匀。环境声以 .6 为原本的大小
const mix = { music: .87, amb: .6 };
try { const m = JSON.parse(localStorage.getItem('mix')); for (const k in mix) if (m?.[k] >= 0 && m[k] <= 1) mix[k] = m[k]; } catch {}
const ambLevel = () => (mix.amb / .6) ** 2;
const past = [];                                                // 放过的曲子，给「上一首」用
let index = 0, loaded = -1, cur = 0, seq = 0, rest = 0, dial = () => 18.45, stopFade = () => {}, wire = null;
// iOS 上 audio.volume 只读（写了不报错但读回来永远是 1）：改从 WebAudio 里走一道增益，淡入淡出才有效
const canVol = (() => { player.volume = .5; const ok = Math.abs(player.volume - .5) < .01; player.volume = 0; return ok; })();
const out = (v) => { cur = v; const g = clamp(v * mix.music ** 2 * (list[index]?.gain ?? 1), 0, 1); if (canVol) player.volume = g; else if (wire) wire.gain.value = g; };
const nameOf = (file) => file.split('/').pop().replace(/\.[^.]+$/, '');
const session = list.length && navigator.mediaSession;
const fits = (m, h) => m.from == null || (m.from <= m.to ? h >= m.from && h < m.to : h >= m.from || h < m.to);   // from 大于 to 就是跨过午夜
// 随机挑一首合适此刻的，这个时段的都放过一遍才重来；有专属时段的优先于随时都能放的
function pick() {
  const h = dial(), ok = list.map((m, i) => i).filter((i) => !list[i].bad && fits(list[i], h)), own = ok.filter((i) => list[i].from != null);
  const pool = own.length ? own : ok; let from = pool.filter((i) => !list[i].heard);
  if (!from.length) { for (const i of pool) list[i].heard = false; from = pool.length > 1 ? pool.filter((i) => i !== index) : pool; }
  return from.length ? from[Math.floor(Math.random() * from.length)] : -1;
}
function show() {
  list[index].heard = true; if (past.at(-1) !== index) past.push(index); if (past.length > 50) past.shift();
  title.textContent = nameOf(list[index].file); title.setAttribute('aria-label', `正在播放 ${title.textContent}，点按播放下一首`);
  if (session) session.metadata = new MediaMetadata({ title: title.textContent.split(' - ').pop(), artist: title.textContent.split(' - ')[0] });
}
async function play() {
  const m = list[index]; if (m.bad) return false;
  if (loaded !== index) {
    if (loaded >= 0) list[loaded].at = player.ended ? 0 : player.currentTime;       // 记住放到哪儿，回到这个时段接着放
    loaded = index; player.src = 'music/' + m.file.split('/').map(encodeURIComponent).join('/');
    const at = m.at; if (at > 1) player.addEventListener('loadedmetadata', () => { if (list[index] === m && at < player.duration - 8) player.currentTime = at; }, { once: true });
  }
  try { await player.play(); return true; } catch { return false; }                  // 切歌打断上一次 play() 会抛 AbortError，不必理会
}
// 线性淡到 to；被新的操作（seq 变了）打断就返回 false，调用方据此放弃后续。
// 用自己记的 cur 而不读 audio.volume
const fadeTo = async (to, sec, my) => { await ramp(to, sec, my); return my === seq; };   // 放在 await 之后再判，避免同一轮里被后来的操作超车
const ramp = (to, sec) => new Promise((done) => {
  stopFade();
  const from = cur, t0 = performance.now(), ms = sec * 1000;
  const step = () => { const k = ms ? Math.min(1, (performance.now() - t0) / ms) : 1; out(from + (to - from) * k); if (k >= 1) { stopFade(); } };
  const id = setInterval(step, 40); stopFade = () => { clearInterval(id); stopFade = () => {}; done(); };
  step();
});
const duck = (sec) => { if (A) A.soon(A.amb.gain, !title.hidden && mix.music > .05 ? .42 : 1, sec); };   // 有音乐时环境声让一让；音乐关到底就不必让
const hush = (sec) => { title.hidden = true; duck(sec); };     // 没有音乐时，把场子还给水声和虫鸣
// 两首曲子不叠在一起：先退场，留一口气，下一首再进来
async function change(i, fade = 1.6, gap = .7, rise = 2.6) {
  const my = ++seq; clearTimeout(rest);
  if (i < 0 && loaded < 0) return hush(1);                      // 一首能放的都没有：只留环境声
  if (i !== loaded || player.paused) {
    if (!player.paused && cur > 0) { if (!await fadeTo(0, fade, my)) return; player.pause(); }
    if (i < 0) return hush(1);
    index = i; out(0); show();
    await new Promise((r) => setTimeout(r, gap * 1000)); if (my !== seq || !on) return;
    if (!await play() || my !== seq) return;
  }
  index = i; show(); fadeTo(1, rise, my);
}
const next = (back) => {                                        // 手动换歌：往后是这个时段的下一首，往前是刚放过的那首
  if (back) past.pop();
  const i = back ? past.pop() ?? index : pick(); if (i < 0) return;
  list[i].at = 0; if (i === index) { player.currentTime = 0; return; }
  index = i; show(); if (on) change(i, .28, 0, .5);
};
player.addEventListener('playing', () => { title.hidden = !on; duck(1.2); if (session) session.playbackState = 'playing'; });
player.addEventListener('pause', () => { if (session) session.playbackState = 'paused'; });
player.addEventListener('ended', () => {                        // 一曲终了，先听一会儿水声，再放这个时段的下一首；在后台没有水声可听，只留一口气
  list[index].at = 0; loaded = -1; hush(2.5); clearTimeout(rest);
  rest = setTimeout(() => { if (!on) return; change(pick(), 0, 0); }, (document.hidden ? rand(4, 9) : rand(15, 60)) * 1000);
});
player.addEventListener('error', () => {                        // 找不到的文件跳过；全都不行就只留环境声
  if (loaded < 0) return; console.warn('无法播放 music/' + list[loaded].file); list[loaded].bad = true; loaded = -1;
  if (on) change(pick(), 0, 0);
});
title.addEventListener('click', () => next());
if (session) for (const [k, f] of [['play', () => setOn(true)], ['pause', () => setOn(false)], ['nexttrack', () => next()], ['previoustrack', () => next(true)]]) try { session.setActionHandler(k, f); } catch {}

// 时间自己走过分界时，让正在放的曲子放完；被人拨过去的（main.js 调 turn()），等手停稳了再换
let lastH = null, lastT = 0, moved = false, still = 0;
const turn = () => { moved = true; still = performance.now(); };
function follow(h) {
  const t = performance.now(), dt = Math.max(t - lastT, 1) / 1000; lastT = t;
  let d = lastH == null ? 0 : h - lastH; d -= Math.round(d / 24) * 24; lastH = h;
  if (Math.abs(d) / dt > .12) still = t;
  if (!on || !list.length || !moved || t - still < 700) return;
  moved = false;
  if (index >= 0 && list[index] && !list[index].bad && fits(list[index], dial())) { if (loaded === index && player.paused && !player.ended) change(index); return; }
  change(pick());
}

/* ---------- 开关 ---------- */
let ctx = null, A = null, on = false, sleep = 0, nap = 0;
function setOn(v, auto) {
  if (v === on) return;
  on = v; btn.setAttribute('aria-pressed', on); clearTimeout(sleep); const my = ++seq;
  if (on) {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (!A) { A = build(ctx); A.level.gain.value = ambLevel(); }
    try { navigator.audioSession.type = auto ? 'ambient' : 'playback'; } catch {}   // iPhone 拨到静音时：自动响起的守规矩不出声，主动点开的仍要响
    ctx.resume(); A.soon(A.master.gain, .9, .7); background(document.hidden);
    if (list.length) {
      if (!canVol && !wire) { wire = ctx.createGain(); wire.gain.value = 0; ctx.createMediaElementSource(player).connect(wire).connect(ctx.destination); }
      clearTimeout(rest); moved = false; const i = list[index] && loaded === index && fits(list[index], dial()) ? index : pick();
      if (i >= 0) { index = i; show(); if (player.paused) out(0); play().then((ok) => ok && my === seq && fadeTo(1, 2, my)); }   // 必须在点击的同一刻调用 play()，手机才放行
    }
  } else {
    A.soon(A.master.gain, 0, .18); sleep = setTimeout(() => ctx.suspend(), 1200); title.hidden = true;
    clearTimeout(rest); if (list.length) fadeTo(0, .5, my).then((ok) => ok && player.pause());
  }
}
btn.addEventListener('click', () => { setOn(!on); armed = false; document.documentElement.classList.toggle('mixing', on && matchMedia('(hover: none)').matches); try { localStorage.setItem('sound', on ? 'on' : 'off'); } catch {} });

// 两条音量滑杆：悬停声音按钮时浮出；触屏上点开声音后出现，跟着按钮一起退场
const panel = document.querySelector('.mix');
for (const el of panel.querySelectorAll('input')) {
  el.value = mix[el.name] * 100;
  el.addEventListener('input', () => {
    mix[el.name] = el.value / 100; out(cur); duck(.3); if (A) A.soon(A.level.gain, ambLevel(), .06);
    try { localStorage.setItem('mix', JSON.stringify(mix)); } catch {}
  });
}
if (!list.length) panel.querySelector('[name=music]').closest('label').hidden = true;

// 默认有声。浏览器多半不准网页一打开就出声：准就直接响，不准就等访客第一次碰页面；亲手关过的人不再打扰
let armed = true; try { armed = localStorage.getItem('sound') !== 'off'; } catch {}
if (new URLSearchParams(location.search).has('embed')) armed = false;   // 嵌在首页里时不出声
function auto() {
  if (!armed || on) return;
  const probe = new (window.AudioContext || window.webkitAudioContext)();
  setTimeout(() => { if (armed && !on && !ctx && probe.state === 'running' && !document.hidden) { ctx = probe; armed = false; setOn(true, true); } else probe.close(); }, 500);
}
const first = (e) => {
  if (!armed || on || e.target.closest?.('#sound, a') || navigator.userActivation?.isActive === false) return;
  armed = false; setOn(true, true);
};
for (const e of ['pointerdown', 'pointerup', 'click', 'keydown']) addEventListener(e, first, true);

// 切到后台：环境声慢慢淡出（音乐不受影响），回来再恢复；音乐走 <audio>，不依赖 ctx，所以后台可以放心挂起它
function background(hidden) {
  if (!A) return; clearTimeout(nap);
  A.soon(A.away.gain, hidden ? 0 : 1, hidden ? .7 : .45);
  if (hidden) nap = setTimeout(() => { if (document.hidden) { if (wire) player.pause(); ctx.suspend(); } }, 3500);
  else if (on) { ctx.resume(); if (wire && player.paused && loaded >= 0 && cur > 0) player.play().catch(() => {}); }   // iPhone 的音乐也走 ctx，得一起停、一起回来
}
document.addEventListener('visibilitychange', () => background(document.hidden));
// 来电、闹钟会把 iPhone 上的声音打断，而且只有手指再碰一下才准恢复
addEventListener('pointerup', () => { if (!on || !ctx) return; if (ctx.state !== 'running') ctx.resume(); if (wire && player.paused && loaded >= 0 && cur > 0) player.play().catch(() => {}); });
const live = () => on && A;
return { build, auto, turn, tick: (s) => { dial = s.dial; follow(s.hour); if (live()) A.tick(s); }, drop: (p, k) => { if (live()) A.drop(p, k); }, chime: (p, h) => { if (live()) A.chime(p, h); }, boom: (p) => { if (live()) A.boom(p); }, flutter: (p) => { if (live()) A.flutter(p); }, chirp: (p, n) => { if (live()) A.chirp(p, n); } };
})();
