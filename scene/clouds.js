// 云的构图：手工摆放的几座云塔，输出一堆椭球，交给 shaders/clouds.js 的 bakeEnv 融成云的骨架。
const Clouds = (() => {
// 横向每 72km 循环一次；风把整片云海往右推，塔与塔的间距保证任何时刻画面里都有主角
const BOX = { uMin: [-36, .5, 8], uMax: [36, 11.5, 31] };
function blobs() {
  let s = 7; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const main = [], rest = [];                        // 主角云塔与配角分开放：配角个头小，起伏也要跟着收，否则会被啃成碎块
  const tower = (x, z, w, h, n) => {
    const out = rest;
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1), y = 1.3 + (h - 1.3) * k ** 1.15;
      const spread = w * (1 - .78 * k), r = (w * .46) * (1 - .52 * k) * (.75 + rnd() * .5), a = rnd() * 6.283;
      out.push(x + Math.cos(a) * spread * .62 * Math.sqrt(rnd()) + k * w * .12, Math.min(y, h - r * .5), z + Math.sin(a) * spread * .4, r);
    }
    for (const [u, v, r] of [[-.72, .10, .34], [.06, .42, .42], [.80, .06, .30]]) out.push(x + u * w, 1.3 + (h - 1.3) * v, z, w * r);   // 中间填实，两侧压低铺开：矮而宽，不是一颗蛋
  };
  // 主角云塔：一座主峰带几座高低错落的侧峰，像台阶一样堆上去；[横向偏移, 高度比例, 粗细比例]
  const massif = (x, z, w, h, n, peaks) => {
    for (let i = 0; i < n; i++) {
      const [dx, dh, dw] = peaks[i % peaks.length], m = Math.ceil(n / peaks.length), k = (Math.floor(i / peaks.length) + .35) / m;
      const H = 1.3 + (h - 1.3) * dh, r = w * .34 * dw * (1 - .28 * k * k) * (.82 + rnd() * .36), a = rnd() * 6.283, s = w * .20 * dw * (1 - .55 * k);
      main.push(x + dx * w * (1 - .12 * k) + Math.cos(a) * s, Math.min(1.5 + (H - 1.5) * k, H - r * .6), z + Math.sin(a) * s * .9 + Math.abs(dx) * 1.3 - .6, r);
    }
  };
  // 一高两矮，彼此留出大片天空；配角只有主角一半高，散在远处
  massif(-7.6, 18.5, 3.9, 7.9, 35, [[.10, 1, 1.14], [-.24, .90, 1.04], [.46, .76, .94], [-.86, .46, .80], [1.02, .30, .68]]); tower(-15, 22, 2.5, 3.9, 11); tower(-.6, 22.5, 1.9, 2.9, 8);
  tower(12.6, 22, 3.0, 4.8, 15); tower(17.6, 23, 2.2, 3.4, 9);
  massif(-27, 19, 3.6, 6.4, 28, [[-.16, 1, 1.12], [.34, .80, .98], [-.72, .54, .84], [.94, .38, .72]]); tower(-33, 23, 2.4, 3.5, 8); tower(-20.6, 24, 2.2, 3.1, 7);
  massif(27, 19, 3.7, 7.1, 27, [[.18, 1, 1.10], [-.28, .86, 1.0], [.72, .56, .84], [-.90, .36, .72]]); tower(33, 23, 2.2, 3.6, 8); tower(21.8, 25, 2.0, 2.8, 6);
  // 天边一排矮云：一大两小挨着，低而宽；单独一颗会圆得像个球
  for (let i = 0; i < 9; i++) if (i !== 5) { const x = -35 + i * 8 + rnd() * 2.6, z = 27 + rnd() * 2, r = .85 + rnd() * .4; rest.push(x, 1.45 + r * .25, z, r, x - r * 1.25, 1.4, z + .3, r * .62, x + r * (1.1 + rnd() * .5), 1.45, z - .2, r * .72); }
  return { main: main.length / 4, all: new Float32Array([...main, ...rest]) };
}
return { BOX, blobs };
})();
