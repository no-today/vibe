// 导演：页面交互、时间流逝、天气与列车的调度，以及每一帧按什么顺序画。其余文件都由它调用，最后加载。
(() => {
'use strict';
const $ = (s) => document.querySelector(s);
const canvas = $('#sky'), root = document.documentElement;
// ?embed：供别的网页嵌入。不显示控件，天顶色每变一次就告诉外层页面
const embed = new URLSearchParams(location.search).has('embed');
if (embed) root.classList.add('embed');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const { clamp, smooth } = Ease, { BOX } = Clouds;

/* ---------- 链接：共享 hover 背景 ---------- */
{
  const nav = $('nav'), fill = $('.fill');
  for (const a of nav.querySelectorAll('a, #full, #sound')) a.addEventListener('pointerenter', (e) => {
    if (e.pointerType === 'touch') return;
    // 首次进入直接就位，组内切换才平移
    fill.classList.toggle('slide', fill.classList.contains('on'));
    fill.style.setProperty('--x', a.offsetLeft + 'px');
    fill.style.setProperty('--w', a.offsetWidth + 'px');
    fill.classList.add('on');
  });
  nav.addEventListener('pointerleave', () => fill.classList.remove('on'));
}

const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, powerPreference: 'high-performance' });
if (!gl || !gl.getExtension('EXT_color_buffer_float')) { root.classList.add('fallback'); return; }
gl.getExtension('OES_texture_float_linear');

const { program, finish, use, target, pass, add, bake3D, picture, upload, maxSamples, MIRROR, buffers, emptyVao } = Gpu(gl, canvas);

const CAM_Y = 1.7, GIRL_Z = 17;
const camX = () => V.baseX + mouse.sx * .32;
const { Her, Birds, WireSway, Gulls } = Actors({ canvas, reduced, project: (x, y, z) => [(x - camX()) / z / (V.uAspect * V.uF), (y - CAM_Y) / z / V.uF + V.uHy] });

/* ---------- 画布尺寸与镜头 ---------- */
let R = null, quality = 1, V = {};
function lens(w, h) {
  const aspect = w / h, wide = smooth(.5, 1.5, aspect);
  return { uAspect: aspect, uF: .95 - .33 * wide, uHy: -.34, uTall: 1 - wide, uRefY: Math.min(h / quality, Math.sqrt(2.9e6 / aspect)), uRes: [w, h], shift: 3.6 * (1 - wide), baseX: 3.9 * (1 - wide), girl: .56 - .33 * wide };
}
let keep = null;               // keep：换缓冲时把旧的云搬进新缓冲，免得从噪点重新累积
function resize() {
  const cw = canvas.clientWidth || innerWidth, ch = canvas.clientHeight || innerHeight;
  const touch = matchMedia('(pointer: coarse)').matches, cap = touch ? 2.9e6 : 5.8e6;   // 触屏设备的显卡小，起步低一档
  const dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(cap / (cw * ch))) * quality;
  const w = Math.max(2, Math.round(cw * dpr)), h = Math.max(2, Math.round(ch * dpr));
  if (R && R.w === w && R.h === h) return;
  const old = R;
  canvas.width = w; canvas.height = h;
  // 像素够密时多重采样 2 次就看不出锯齿；水里的倒影本来就柔，小一号也看不出
  V = lens(w, h);
  const lo = Math.max(0, Math.floor((V.uHy * .5 + .5) * h) - 4);   // 地平线以下没有天空，只多留几行给双线性取样
  R = buffers(w, h, lo, Math.min(.8, Math.sqrt((touch ? 7.5e5 : 1.9e6) * quality / (w * h))), h > 900 ? .6 : 1, Math.min(maxSamples, h > 1500 && !touch ? 2 : 4));
  if (old) { if (keep && !old.fresh && Math.abs(old.w / old.h / (w / h) - 1) < .01) keep(old); old.free(); }
}

// 广色域屏用 P3 画布，普通屏用 sRGB：让浏览器把 P3 换算回去，日落的高光会被截成一片。窗口拖到另一块屏上时跟着换
const p3 = matchMedia('(color-gamut: p3)'); let wide = 0;
function gamut() {
  if (!('drawingBufferColorSpace' in gl)) return;
  gl.drawingBufferColorSpace = p3.matches ? 'display-p3' : 'srgb'; wide = +(gl.drawingBufferColorSpace === 'display-p3');
  if (R) R.drawn = false;      // 换色彩空间会清空画布，下一帧必须画
}
gamut(); p3.addEventListener('change', gamut);

/* ---------- 时间：拖动、惯性、自然流逝 ---------- */
const param = parseFloat(new URLSearchParams(location.search).get('t'));
const localHour = () => { const d = new Date(); return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600; };
// 打开时停在访客那边的此刻；?t= 固定一个时刻
const LAND = Number.isFinite(param) ? param : localHour();
const FLOW = reduced ? 0 : 1 / 55;            // 每 55 秒走一小时
// 晨昏最好看，走慢一点；深夜和正午走快一点
const pace = (h) => { h = ((h % 24) + 24) % 24; return 1.25 - .8 * Math.max(smooth(1.6, .5, Math.abs(h - 18.5)), smooth(1.4, .4, Math.abs(h - 5.6))); };
let goal = LAND, hour = LAND, vel = 0, drag = null, intro = null, rate = 0, live = !Number.isFinite(param);   // live：跟着访客那边的真实时间走
// 截视频用：?days=3&speed=2 从起点匀速走 3 天，每秒 2 小时，走完停回同一时刻。按真实时间推进，掉帧也不会拖长
const query = new URLSearchParams(location.search), days = parseFloat(query.get('days')), speed = parseFloat(query.get('speed'));
let tour = days > 0 && Number.isFinite(days) ? { hours: days * 24, speed: speed > 0 && Number.isFinite(speed) ? speed : 1, from: Infinity } : null;
if (tour) { live = false; root.classList.add('tour'); }
const ripples = new Float32Array(14 * 4); let ripI = 0, lastRip = [0, 0];
const meteors = new Float32Array(24).fill(-99); let metI = 0, nextMet = 3;
// 花火：远处小镇的夏祭，隔一阵放一组
const fireworks = new Float32Array(16).fill(-99), booms = []; let nextFw = 9, fwLeft = 4;   // fwLeft：这一场还剩几组
let fwNow = new URLSearchParams(location.search).has('fw');
function launch(time) {
  const n = 2 + Math.floor(Math.random() * 3), from = Math.random(); let t = time;
  for (let i = 0; i < n; i++) {
    const x = (V.uAspect < 1 ? .02 : .15) + .27 * ((from + i * .382) % 1);          // 画面中部偏右，躲开近处的电线杆；按黄金比错开免得叠在一起
    fireworks.set([x * V.uAspect * V.uF, (.21 + Math.random() * .13) * V.uF, t, Math.random()], i * 4);
    booms.push([t + 1.1, x]); t += .4 + Math.random() * 1.1;
  }
}
// 太阳雨：白天隔一阵下一场，天不变暗；雨将停时出虹，留上大半分钟
let rainAt = -999, nextRain = 14, rainX = -.35;
const rainParam = new URLSearchParams(location.search).get('rain');   // ?t=14&rain 立刻下；&rain=30 直接看第 30 秒
function shower(time, x) { if (time - rainAt < 62) return false; rainAt = time; rainX = x; return true; }
function rainNow(time, h) {
  const a = time - rainAt, day = smooth(6.8, 7.8, h) * (1 - smooth(16.6, 17.6, h));
  return [smooth(0, 4, a) * (1 - smooth(15, 22, a)) * day, smooth(13, 23, a) * (1 - smooth(46, 60, a)) * day, rainX];
}
function meteor(x, y, a) { meteors.set([x, y, now() - t0, a], metI * 4); metI = (metI + 1) % 6; }
const coarse = matchMedia('(pointer: coarse)').matches;
const rainy = !reduced && !coarse;   // 手机上先不下雨
let trainAt = Number.isFinite(param) ? 1 : 2 + Math.random() * 6;   // 这趟列车从画面外出发的时刻
const HAND = 22, STEP = 8;                    // 画面追赶 goal 的快慢：手上拖的要贴手；滚轮和按键一格跳得远，放慢才连得成一片
let chase = HAND;
// 被人拨走之后，几分钟没人碰就慢慢回到此刻；held：点了「停在这一刻」，时间不走，也不回去
const HOME = 300; let held = false;
let lean = 3;                                // 镜头跟随的快慢
const mouse = { x: 0, y: 0, sx: 0 };
const now = () => performance.now() / 1000;
let t0 = now();

const hint = $('#hint');
const say = (text, act = false) => { hint.textContent = text; hint.disabled = !act; };
const offer = () => say(held ? '已停住，点按继续' : '停在这一刻', true);
function touched() { intro = tour = null; live = false; root.classList.add('touched'); offer(); SkyAudio.turn(); }
hint.addEventListener('click', () => { held = !held; vel = 0; goal = hour; offer(); });
// 离此刻还差几小时，走近的那一边
const toNow = () => { const r = localHour() - hour; return r - Math.round(r / 24) * 24; };
// 天空转到此刻，然后按真实的快慢往前走，直到有人再拨动它；slow 是每差一小时多花的秒数
function home(slow) {
  const d = toNow(); vel = 0; live = true; held = false; say('此刻'); root.classList.remove('touched');
  if (reduced) { intro = null; hour = goal = hour + d; } else intro = { t: 0, from: hour, to: hour + d, dur: 1.2 + Math.abs(d) * slow };
}
$('#now').addEventListener('click', () => { home(.25); SkyAudio.turn(); });
const due = () => !live && !held && !drag && !tour && !Number.isFinite(param) && now() - woke > HOME;
// 配乐按几点来选。页面在后台时画面不走，所以跟着此刻的时候直接看真实时间
const dial = () => { const h = live || due() ? localHour() : hour; return ((h % 24) + 24) % 24; };
// 几秒没人碰，按钮就退场，只留画面；一动就回来
let idle = 0, asleep = false, woke = now();   // woke：上次有人动它的时刻
function wake() {
  woke = now(); doze();
  root.classList.remove('idle');
  if (asleep) { asleep = false; setTimeout(() => { if (!asleep) root.classList.remove('asleep'); }, 450); }   // 唤醒用的这一下不能顺手点中刚浮现的按钮
}
function doze() {
  clearTimeout(idle);
  idle = setTimeout(() => { if (drag || document.querySelector(':focus-visible')) return doze(); asleep = true; root.classList.remove('mixing'); root.classList.add('idle', 'asleep', 'rested'); }, root.classList.contains('touched') ? 4000 : 8000);
}
for (const e of ['pointermove', 'pointerdown', 'pointerup', 'wheel', 'keydown', 'focusin']) addEventListener(e, wake, { passive: true, capture: true });
function ripple(cx, cy, power) {
  const x = cx / innerWidth * 2 - 1, y = (1 - cy / canvas.clientHeight * 2 - V.uHy) * V.uF;
  if (y > -.012) return false;
  const t = CAM_Y / -y;
  ripples.set([camX() + x * V.uAspect * V.uF * t, t, now() - t0, power], ripI * 4); if (power > 1) SkyAudio.drop(x, 1); ripI = (ripI + 1) % 14;
  return true;
}

canvas.addEventListener('pointerdown', (e) => {
  if (e.button) return;
  canvas.setPointerCapture(e.pointerId); vel = 0; goal = hour; chase = HAND;
  intro = null;
  drag = { id: e.pointerId, x: e.clientX, t: e.timeStamp, from: e.clientX };
  root.classList.add('dragging'); ripple(e.clientX, e.clientY, 1.6);
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'touch') mouse.x = e.clientX / innerWidth * 2 - 1;   // 手指没有「悬停」，不拿它推视差
  if (Math.hypot(e.clientX - lastRip[0], e.clientY - lastRip[1]) > 46) { lastRip = [e.clientX, e.clientY]; ripple(e.clientX, e.clientY, .42); }
  if (!drag || drag.id !== e.pointerId) return;
  // 一屏约等于九小时；窄屏同样的手势走得一样远
  const dh = (e.clientX - drag.x) / Math.max(innerWidth, 640) * 9, dt = Math.max((e.timeStamp - drag.t) / 1000, .004);
  goal += dh; vel = vel * .6 + dh / dt * .4; drag.x = e.clientX; drag.t = e.timeStamp;
  if (Math.abs(e.clientX - drag.from) > 12) touched();
});
const release = (e) => {
  if (!drag || drag.id !== e.pointerId) return;
  if (e.timeStamp - drag.t > 90) vel = 0;   // 停住再松手，就停在那里
  if (Math.abs(e.clientX - drag.from) < (e.pointerType === 'touch' ? 10 : 6) && e.type === 'pointerup') {   // 点夜空，放一颗流星；手指点按总会抖几像素
    const x = (e.clientX / innerWidth * 2 - 1) * V.uAspect * V.uF, y = (1 - e.clientY / canvas.clientHeight * 2 - V.uHy) * V.uF;
    if (!Birds.near(e.clientX, e.clientY, now() - t0) && y > .08) { if (rainy && daylight(hour).uDay > .5) shower(now() - t0, clamp(x, -.75, .75)); meteor(x, y, -2.62 + (Math.random() - .5) * .3); if (daylight(hour).night > .05) SkyAudio.chime(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 1.4); }
  }
  vel = clamp(vel, -14, 14); drag = null; root.classList.remove('dragging');
};
canvas.addEventListener('pointerup', release); canvas.addEventListener('pointercancel', release);
canvas.addEventListener('wheel', (e) => {
  if (e.ctrlKey) return;   // Ctrl+滚轮、触控板捏合是缩放网页，留给浏览器
  e.preventDefault(); touched(); vel = 0; chase = STEP;
  // 按住 Shift 时浏览器把竖滚换成横滚，方向仍按竖滚算
  const d = e.shiftKey ? e.deltaX + e.deltaY : Math.abs(e.deltaX) > Math.abs(e.deltaY) ? -e.deltaX : e.deltaY;
  goal += clamp(d * (e.deltaMode ? 30 : 1), -160, 160) * .0035;
}, { passive: false });

if (coarse) say('左右滑动天空');
const clock = $('#clock'), range = $('#hour'), theme = $('meta[name=theme-color]'); let shown = -1, themed = -1;
range.addEventListener('input', () => {
  touched(); vel = 0; chase = HAND;
  goal = Math.floor(hour / 24) * 24 + range.value / 60;
});
// 方向键不必先选中滑杆；带修饰键的（如 Alt+← 后退）留给浏览器
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.('.mix')) return;   // 音量滑杆自己用方向键
  const step = { ArrowLeft: -.25, ArrowDown: -.25, ArrowRight: .25, ArrowUp: .25, PageUp: 1, PageDown: -1 }[e.key];
  if (step) { e.preventDefault(); touched(); vel = 0; chase = STEP; goal += step; }   // 键盘可以跨过午夜
});
function showTime(h) {
  const m = Math.floor(h * 60) % 1440; if (m === shown) return; shown = m;
  clock.textContent = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  if (themed !== (themed = Math.floor(m / 5))) {
    root.style.setProperty('--top', theme.content = '#' + daylight(h).uC3.map((c) => Math.round(255 * c ** (1 / 2.2)).toString(16).padStart(2, '0')).join(''));
    if (embed) parent.postMessage({ type: 'notoday:top', color: theme.content }, '*');
  }
  range.value = m; range.setAttribute('aria-valuetext', clock.textContent);
}

/* ---------- 启动 ---------- */
async function start() {
  const blobs = Clouds.blobs(), S = SHADERS, P = {};
  for (const k of ['bakeNoise', 'bakeMilk', 'clouds', 'sky', 'scene', 'down', 'up', 'rays', 'final', 'copy']) P[k] = program(S.quad, S[k]);
  P.bakeEnv = program(S.quad, S.bakeEnv(blobs.all.length / 4));
  P.mesh = program(S.meshV, S.meshF);
  // 让浏览器并行编译，不卡住首屏
  const par = gl.getExtension('KHR_parallel_shader_compile');
  if (par) while (!Object.values(P).every((p) => gl.getProgramParameter(p, par.COMPLETION_STATUS_KHR))) await new Promise((r) => setTimeout(r, 16));
  Object.values(P).forEach(finish);

  const noise = bake3D(P.bakeNoise, [112, 112, 112], gl.RGBA8, gl.REPEAT, {});
  const milk = target(3072, 768); pass(P.bakeMilk, milk);
  const env = bake3D(P.bakeEnv, [240, 64, 80], gl.RG16F, gl.CLAMP_TO_EDGE, { ...BOX, uBlob: blobs.all, uCount: blobs.all.length / 4, uMain: blobs.main });
  gl.bindTexture(gl.TEXTURE_3D, env); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  const model = Models.buildMesh(), mesh = upload(model), signs = picture(Signs.paint()); Birds.wires = model.perch;
  // 以画布实际的 CSS 尺寸为准（100dvh 随地址栏伸缩），同一帧内的多次通知合并成一次
  let rz = 0; new ResizeObserver(() => { cancelAnimationFrame(rz); rz = requestAnimationFrame(resize); }).observe(canvas);
  resize();

  let last = now(), frame = 0, win = { from: 0, sum: 0, n: 0 }, trial = null, settled = false, easy = 0, patience = 45, cloudSet;
  let part = 0, parts = 2, sets = 0, lastDrift = 0;   // 云分 parts 帧拼成一张，这帧画第 part 份；sets：第几张；lastDrift：历史画面那一张飘到了哪里
  if (!reduced && !tour && !Number.isFinite(param)) { hour = goal = LAND - 3.85; intro = { t: 0, from: LAND - 3.85, to: LAND }; }

  keep = (old) => { for (const t of [R.c0, R.c1]) pass(P.copy, t, { uTex: old.c0.tex }); R.fresh = false; };
  document.addEventListener('visibilitychange', () => { if (document.hidden) return; win = { from: now() + 1, sum: 0, n: 0 }; trial = null; easy = 0; });

  // 模型逐条横带画进共用的多重采样缓冲；倒影矮，一条就装得下
  function drawMesh(to, flip, common) {
    const vh = flip > 0 ? R.h : to.h / MIRROR;               // 视口照整幅画面算，超出缓冲的部分自然裁掉
    use(P.mesh, common, { uSign: signs, uFlip: flip, uRes: [to.w, vh] }); gl.bindVertexArray(mesh.vao);
    gl.enable(gl.DEPTH_TEST); gl.clearColor(0, 0, 0, 0);
    (to.fbs || [to.fb]).forEach((fb, i) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, R.ms); gl.viewport(0, -i * to.h, to.w, vh);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.drawElements(gl.TRIANGLES, mesh.solid, gl.UNSIGNED_INT, 0);
      // 电线只有一两个像素粗，多重采样救不了：边缘自己算覆盖率，叠在画好的实体上
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      gl.drawElements(gl.TRIANGLES, mesh.thin, gl.UNSIGNED_INT, mesh.solid * 4);
      gl.disable(gl.BLEND); gl.depthMask(true);
      gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.DEPTH_ATTACHMENT]);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fb);
      gl.blitFramebuffer(0, 0, to.w, to.h, 0, 0, to.w, to.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0]);
    });
    gl.disable(gl.DEPTH_TEST);
  }

  // 云分 8 条竖带，pick 决定这次画哪几条
  function cloud(set, pick) {
    const n = Math.ceil(R.c1.w / 8), low = Math.max(0, Math.floor(((V.uHy - .02 / V.uF) * .5 + .5) * R.c1.h) - 4);   // 地平线以下没有云，不画
    gl.bindFramebuffer(gl.FRAMEBUFFER, R.c1.fb); gl.viewport(0, 0, R.c1.w, R.c1.h);
    use(P.clouds, set, BOX, { uRes: [R.c1.w, R.c1.h], uNoise: noise, uEnv: env, uHist: R.c0.tex, uShift: V.shift });
    gl.bindVertexArray(emptyVao); gl.enable(gl.SCISSOR_TEST);
    for (let k = 0; k < 8; k++) if (pick(k)) { gl.scissor(k * n, low, n, R.c1.h - low); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    gl.disable(gl.SCISSOR_TEST);
  }
  // 某一刻的全部画面参数；只依赖时间和镜头
  function view(time, D) {
    const sunUv = D.sun[2] > .05 ? [D.sun[0] / D.sun[2] / (V.uAspect * V.uF) * .5 + .5, (D.sun[1] / D.sun[2] / V.uF + V.uHy) * .5 + .5] : [-9, -9];
    const edge = smooth(1.35, 1.0, Math.abs(sunUv[0] * 2 - 1)) * smooth(1.35, 1.0, sunUv[1] * 2 - 1);
    // 风：平时缓缓推着云走；拨动时间时，云按同样的比例快进
    const flow = (reduced ? 0 : time) + hour * 70, drift = (flow - LAND * 70 - 6) * .055;
    const X = V.uAspect * V.uF, pn = Math.floor((time + 30) / 110), pt = (time + 30) % 110 / 110, py = .50 + (pn ? (pn * .618 % 1 - .5) * .34 : 0);   // 每架飞机走的高度不一样
    const common = {
      ...V, ...D, uL: D.light, uS: D.sun, uSunCol: D.sunCol.map((x) => x * 1.0), uSunVis: D.sunVis, uFog: D.uC0, uTime: time, uHour: D.h > 12 ? D.h : D.h + 24,
      uStars: D.night, uComet: D.comet, uCity: D.lamp, uLamp: D.lamp, uCam: [camX(), CAM_Y, 0], uFrame: frame % 1024,
      uRain: rainNow(time, D.h), uFlow: flow, uDrift: drift, uMilk: milk.tex, uMet: meteors, uFw: fireworks, uPlane: [-X * 1.1 + pt * (X * 2.2 + 2.2), py + (-X * 1.1 + pt * (X * 2.2 + 2.2)) * .36, 0, 0],
      uGirl: [V.baseX - V.girl * X * GIRL_Z, GIRL_Z], uRefMax: D.night > 0 ? 12 * (.8 / 12) ** D.night : 12,
    };

    const half = V.uAspect * V.uF * 46 + 44, tt = reduced ? half / 17 * 1.1 : Math.max(time - trainAt, -4);
    return { common, gm: { ...common, uTrainX: -half + tt * 17 + V.baseX, uPerch: Birds.uPerch, uPose: Birds.uPose, uTilt: Birds.uTilt, uSway: WireSway.u, uGull: Gulls.uGull, uShe: Her.v }, D, sunUv, edge, drift, X, half };
  }
  // 从天空到成片
  function image({ common, gm, D, sunUv, edge }, seed, skyDue) {
    if (skyDue) pass(P.sky, R.sky, common, { uClouds: R.c0.tex });

    drawMesh(R.mesh, 1, gm); drawMesh(R.mirror, -1, gm);
    let rips = 14; while (rips && !(ripples[rips * 4 - 1] > 0 && common.uTime - ripples[rips * 4 - 2] <= 5)) rips--;
    pass(P.scene, R.scene, common, { uSky: R.sky.tex, uSkyLo: R.sky.lo, uMesh: R.mesh.tex, uMirror: R.mirror.tex, uMirrorH: MIRROR, uRip: ripples, uRips: rips });

    R.mips.forEach((m, i) => { const s = i ? R.mips[i - 1] : R.scene; pass(P.down, m, { uTex: s.tex, uPx: i ? [1 / s.w, 1 / s.h] : [.25 / m.w, .25 / m.h], uFirst: i ? 0 : 1 }); });
    const flare = D.sunVis * edge * smooth(.75, .2, D.sun[1]) * smooth(-.03, .03, D.sun[1]);
    if (flare > .01) pass(P.rays, R.rays, { uTex: R.mips[0].tex, uSunUv: sunUv });
    for (let i = R.ups.length - 1; i >= 0; i--) {
      const s = i === R.ups.length - 1 ? R.mips[i + 1] : R.ups[i + 1];
      pass(P.up, R.ups[i], { uTex: s.tex, uPx: [.5 / s.w, .5 / s.h] });
      add(P.up, R.ups[i], { uTex: R.mips[i].tex, uPx: [.5 / R.mips[i].w, .5 / R.mips[i].h] });
    }
    pass(P.final, null, common, { uScene: R.scene.tex, uBloom: R.ups[0].tex, uRays: R.rays.tex, uClouds: R.c0.tex, uSunUv: sunUv, uFlare: flare, uExp: 1.04, uWide: wide, uFrameSeed: reduced ? 0 : seed });
  }

  // F 进出全屏，全屏时不让屏幕自己熄灭
  let lamp = null;
  const full = () => (document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen?.({ navigationUI: 'hide' }))?.catch(() => {});
  const keepOn = async () => { try { if (document.fullscreenElement && !document.hidden) lamp = await navigator.wakeLock.request('screen'); else { await lamp?.release(); lamp = null; } } catch {} };
  document.addEventListener('fullscreenchange', keepOn); document.addEventListener('visibilitychange', keepOn);
  if (document.fullscreenEnabled) { $('#full').hidden = false; $('#full').addEventListener('click', full); }
  addEventListener('keydown', (e) => {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key.toLowerCase() === 'f') full();
  });

  const REST = 4;                                // 几秒没人碰就降到 30 帧；开场 14 秒在挑清晰度，帧耗要按满帧测，先不降
  let beatAt = 0, calm = false, passing = true;
  function tick(ts) {
    requestAnimationFrame(tick);
    // 高刷屏隔帧画，60 帧足够顺；没人看着、画面里又没有快的东西时降到 30 帧，挂一整天也不烫
    calm = !drag && !intro && !tour && rate < .12 && ((asleep || last - t0 > 14 && now() - woke > REST) && !passing || !document.hasFocus());
    if (R.drawn && ts - beatAt < (calm || easy ? 29 : 9.5)) return;   // 刚换过缓冲的那一帧必须画，不然会闪一下空白
    beatAt = ts;
    const n = now(), raw = n - last, dt = Math.min(raw, .05); last = n; frame++;
    const time = n - t0, prev = hour;

    if (due() || live && !drag && !intro && Math.abs(toNow()) > .1) home(1.5);   // 后者：从后台或休眠回来，天色慢慢追上，不闪过去
    if (tour) {
      const gone = clamp((n - tour.from) * tour.speed, 0, tour.hours);
      hour = goal = LAND + gone; vel = 0; if (gone >= tour.hours) { tour = null; SkyAudio.turn(); }
    } else if (intro) {                           // 开场：此刻之前的几小时在几秒里过去，停在此刻
      intro.t += dt / (intro.dur || 5.2); const k = clamp(intro.t, 0, 1), e = 1 - (1 - k) ** 3;
      hour = goal = intro.from + (intro.to - intro.from) * e; if (k >= 1) intro = null;
    } else {
      if (live && !drag) goal = hour + toNow();
      else if (!drag) { goal += (vel + (held ? 0 : FLOW * pace(hour))) * dt; vel *= Math.exp(-dt * 2.1); }
      hour += (goal - hour) * (1 - Math.exp(-dt * chase));   // 临界阻尼跟手
    }
    rate = Math.max(Math.abs(hour - prev) / Math.max(dt, .001), rate * .9);
    // 没人碰的时候镜头自己极缓地左右飘一点，近处的杆和远处的山错开，画面就有了纵深
    const sway = !reduced && (asleep || coarse) && !drag;
    lean += ((sway ? 1.6 : 3) - lean) * Math.min(1, dt); if (sway) lean = Math.min(lean, .5);
    mouse.sx += ((sway ? Math.sin(time * .085) * .85 : mouse.x) - mouse.sx) * (1 - Math.exp(-dt * lean));
    const D = daylight(hour); showTime(D.h);

    // 每两秒半算一次平均帧耗。只在开场十几秒里挑清晰度：稳不住 45 帧就降一档，降完没明显变快就还原。
    // 之后画面已经有人在看，不再动清晰度（一换就像重新拼了一遍）：忙不过来时改为稳稳的 30 帧，过一阵再试着恢复
    if (easy && n > easy) easy = 0;
    if (calm || easy) win = { from: n + .5, sum: 0, n: 0 };   // 主动放慢的帧不能算作卡顿
    if (time > 2 && raw < .25 && n > win.from) {
      win.sum += raw; win.n++;
      if (n > win.from + 2.5) {
        const mean = win.sum / win.n, was = trial; trial = null;
        if (was && mean > was.mean * .93) { quality = was.quality; settled = true; resize(); }
        else if (mean > .022) {
          if (!settled && time < 14 && quality > .7) { trial = { mean, quality }; quality *= .78; resize(); }
          else { easy = n + patience; patience = Math.min(patience * 2, 900); }
        }
        win = { from: n + .5, sum: 0, n: 0 };        // 换分辨率的头半秒不算数
      }
    }

    const rare = smooth(180, 720, time);         // 头几分钟热闹些，之后越来越稀，看久了仍是惊喜
    if (time > nextMet) { nextMet = time + (4 + Math.random() * 9) * (1 + 5 * rare); meteor((Math.random() - .25) * V.uAspect * V.uF * 1.4, (.45 + Math.random() * .75) * V.uF, -2.62 + (Math.random() - .5) * .25); }
    if (!reduced) {
      if (D.h < 19.67 || D.h > 23.5) { nextFw = time + 4 + Math.random() * 10; fwLeft = 4; }
      if (fwNow && time >= 2) { fwNow = false; nextFw = time; }
      if (time >= nextFw) {   // 一场放几组，歇一阵再来一场
        nextFw = time + 25 + Math.random() * 35; launch(time);
        if (--fwLeft <= 0) { fwLeft = 3 + Math.floor(Math.random() * 4); nextFw += (300 + Math.random() * 300) * rare; }
      }
      // 切回标签页时过期的响声直接丢掉，免得一起炸开
      while (booms.length && booms[0][0] <= time) { const [at, pan] = booms.shift(); if (time - at < .5 && D.night > .05) SkyAudio.boom?.(pan); }
    }
    if (rainy) {
      if (rainParam !== null && rainAt < -900) { rainAt = time - (parseFloat(rainParam) || 0); nextRain = time + 120; }
      if (D.h < 9 || D.h > 16) nextRain = Math.max(nextRain, time + 5);
      if (time > nextRain) { nextRain = time + (110 + Math.random() * 80) * (1 + 3 * rare); shower(time, (Math.random() - .6) * .9); }
    }
    // 乡下的车没个准点：开走之后隔上一阵才有下一趟，深夜更少
    if (time > trainAt + (V.uAspect * V.uF * 92 + 88) / 17) trainAt = time + (D.h > 23.2 || D.h < 5 ? 110 + Math.random() * 160 : 45 + Math.random() * 100) * (1 + 1.5 * rare);
    const shot = view(time, D), { common, gm, drift, X } = shot;

    // 云最贵：分几帧拼成一张再与历史混合，负载均匀、不卡顿。60 帧时拼 4 帧，30 帧或拨动时间时拼 2 帧，云每秒至少更新 15 次
    const moving = rate > .12, fresh = R.fresh;
    if (moving && parts > 2) part = 0;                       // 刚开始拨动：手头这张作废，立刻跟手
    if (fresh || !part) {
      part = 0; parts = moving || calm || easy ? 2 : 4; sets++;
      cloudSet = { ...common, drift, uDx: fresh ? 0 : (drift - lastDrift) / (18 * X) * .5, uFrame: sets % 1024, uJit: [(sets * .7549 % 1) - .5, (sets * .5698 % 1) - .5], uBlend: fresh ? 1 : moving ? .42 : .10 };
    }
    cloud(cloudSet, (k) => fresh || k % parts === part);
    if (fresh || ++part === parts) { [R.c0, R.c1] = [R.c1, R.c0]; R.fresh = false; part = 0; lastDrift = cloudSet.drift; }
    // 天空隔帧画，与换上新云的那帧对齐；有快的东西时逐帧画
    const since = (list, sec) => D.night > .05 && list.some((v, i) => i % 4 === 2 && time - v < sec);
    const skyDue = !R.drawn || fresh || part % 2 === 0 || moving || drag || intro || tour || common.uRain[0] > .001 || common.uRain[1] > .001 || since(meteors, 1.6) || since(fireworks, 4.2);
    passing = Math.abs(gm.uTrainX + 20.3 - V.baseX) < shot.half || fireworks.some((v, i) => i % 4 === 2 && time - v < 5 && time > v - 1) || common.uRain[0] > .01;
    { const gx = camX() + (common.uGirl[0] - camX()) * 45.4 / GIRL_Z, t = gm.uTrainX; Her.update(time, dt, t + 41.2 - gx, t - gx, t + 20.3 - common.uGirl[0]); }   // 以画面上车身与她重合为准
    const mid = gm.uTrainX + 20.3 - V.baseX;                  // 列车中点离镜头轴的距离
    WireSway.now = time; Birds.update(time, D.h, mid + 20.3, common.uRain[0]); Gulls.update(dt, D.h, V.baseX, X);
    SkyAudio.tick({ hour: D.h, dial, train: mid / (X * 46), near: smooth(shot.half * 1.1, 8, Math.abs(mid)), rain: common.uRain[0] });
    image(shot, frame % 64, skyDue); R.drawn = true;
    if (frame === 3) { if (tour) tour.from = n + 2;   // 等淡入结束再走，片头有两秒静止画面好剪
      root.classList.add('ready'); wake(); SkyAudio.auto(); }
  }
  tick();
}
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); canvas.addEventListener('webglcontextrestored', () => location.reload()); });
start().catch((e) => { console.error(e); root.classList.add('fallback'); });
})();
