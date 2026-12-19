// 一天的调色板：给一个时刻，算出天空颜色、光的方向和亮灯程度。整幅画面和环境声都只看它。
const daylight = (() => {
const { clamp, smooth } = Ease;
const lin = (hex, k = 1) => [1, 3, 5].map((i) => {
  const c = parseInt(hex.slice(i, i + 2), 16) / 255;
  return (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4) * k;
});
// 时刻, 地平线, 低空, 中空, 天顶, 云受的光, 光强, 云亮部环境色, 云暗部环境色, 远山
const KEYS = [
  [0,    '#2a5f8c', '#1a4278', '#0e2558', '#060d30', '#8fb4ee', .20, '#1d3a70', '#0c1b42', '#0a1838'],
  [3.6,  '#3a6a98', '#22487f', '#122a60', '#081238', '#8fb4ee', .18, '#213e76', '#0f1f49', '#0b1a3c'],
  [4.3,  '#ee8c92', '#a46cae', '#4c55a6', '#172a70', '#f09ab4', .42, '#6068b4', '#363e86', '#1f2b60'],
  [5.0,  '#ffae86', '#e884a0', '#6a70bc', '#22387e', '#ff9c88', .85, '#7680c2', '#48509a', '#2c3a72'],
  [6.2,  '#ffd9a4', '#f9bda2', '#7fa6de', '#2c5eb6', '#ffc898', 1.2, '#94aae0', '#6474be', '#48629c'],
  [7.2,  '#ffeecb', '#bfe2ee', '#5ea8e6', '#1d5bb8', '#ffe0b0', 1.0, '#9cbef2', '#5f80d0', '#4a78ac'],
  [9.2,  '#d8f4fa', '#8cdcf4', '#42a6ea', '#1560c2', '#fff0d4', .80, '#86b4f0', '#3a6ec6', '#3878b8'],
  [12.0, '#b8e8fc', '#52b6f4', '#0f6cd8', '#02379a', '#fffaf0', .76, '#70a6ec', '#2a5cba', '#2462a8'],
  [14.4, '#f2f4ee', '#8ccdf0', '#2c84d8', '#0b46a6', '#ffedc2', .86, '#7aa6ea', '#3a62bc', '#3468a8'],
  [16.1, '#ffe6bc', '#bedcec', '#569cdc', '#194fae', '#ffd590', 1.10, '#86a2ea', '#4a5fc0', '#4866a6'],
  [17.2, '#ffd08a', '#ffc09a', '#7e9ede', '#2450b2', '#ffbe78', 1.40, '#7e90dc', '#4a58b4', '#465a9e'],
  [18.0, '#ffac54', '#ff9478', '#8f74c4', '#2a47a2', '#ffa45c', 1.55, '#6a70c4', '#3e469c', '#3c3f86'],
  [18.6, '#ff8248', '#f26a84', '#5f4aaa', '#182474', '#ff7c5c', 1.40, '#4f56ac', '#2c3486', '#2a2c68'],
  [19.4, '#e06c88', '#84499e', '#30358a', '#0c144a', '#e0608c', .55, '#3f4590', '#252a68', '#1c2052'],
  [19.95,'#9a6ca6', '#544c9c', '#22307c', '#0a1348', '#a488d4', .26, '#4450a0', '#1f2766', '#161e4c'],
  [20.4, '#3f6296', '#274684', '#12275e', '#070f38', '#7a8cd8', .10, '#243a78', '#101e4a', '#0b1840'],
  [24,   '#2a5f8c', '#1a4278', '#0e2558', '#060d30', '#8fb4ee', .20, '#1d3a70', '#0c1b42', '#0a1838'],
].map(([h, a, b, c, d, l, k, hi, lo, r]) => [h, lin(a), lin(b), lin(c), lin(d), lin(l, k), lin(hi), lin(lo), lin(r)]);

const RISE = 5.1, SET = 18.75;
function daylight(hour) {
  const h = ((hour % 24) + 24) % 24;
  let i = 0; while (KEYS[i + 1][0] < h) i++;
  const A = KEYS[i], B = KEYS[i + 1], t = (h - A[0]) / (B[0] - A[0]);
  const c = A.slice(1).map((v, j) => v.map((x, n) => x + (B[j + 1][n] - x) * t));
  const day = (h - RISE) / (SET - RISE);
  // 正午太阳越过头顶到镜头身后，所以白天的云是顺光、早晚是逆光
  const el = (day > 0 && day < 1 ? Math.sin(Math.PI * day) * 115 : -Math.min(Math.abs(h - RISE), Math.abs(h - SET), 3) * 22) * Math.PI / 180;
  const azAt = -0.42 + 0.66 * clamp(day, -.1, 1.1);
  const dir = (az, e) => [Math.sin(az) * Math.cos(e), Math.sin(e), Math.cos(az) * Math.cos(e)];
  const sun = dir(azAt, el);
  const moonlit = h > 20.2 || h < 4.1;
  // 白天的光一直从左上方斜着来，云塔才有整片的受光面和整片的蓝影；早晚仍跟着太阳走逆光
  const side = smooth(6.4, 8.6, h) * (1 - smooth(15, 17.2, h)), S = dir(azAt, Math.max(el, .035)), K = dir(-1.80 - .34 * clamp((h - 7) / 9.4, 0, 1), .50 + .30 * Math.sin(Math.PI * clamp((h - 7) / 9.4, 0, 1)));
  const key = S.map((x, i) => x + (K[i] - x) * side), len = Math.hypot(...key);
  const light = moonlit ? dir(-2.2, .75) : key.map((x) => x / len);
  const night = h > 12 ? smooth(18.3, 20.6, h) : 1 - smooth(3.6, 5.1, h);
  // 换光源的瞬间把直射光压到零，避免云的明暗突然翻面
  const swap = smooth(0, .35, Math.min(Math.abs(h - 20.2), Math.abs(h - 4.1)));
  return {
    h, sun, light, night,
    uC0: c[0], uC1: c[1], uC2: c[2], uC3: c[3], uLCol: c[4].map((x) => x * swap * 1.12), uAmbHi: c[5], uAmbLo: c[6], uRidge: c[7],
    sunCol: c[4], sunVis: smooth(-.10, .02, sun[1]),
    uDay: h > 12 ? 1 - smooth(17.6, 18.3, h) : smooth(5, 6, h),
    // 只管光照的两个时段权重：正午前后的顺光云，日落前后的冷暖对比；入夜后都归零
    uNoon: smooth(7, 9.2, h) * (1 - smooth(15.2, 17, h)), uDusk: smooth(16.2, 17.8, h) * (1 - smooth(19, 20.1, h)),
    comet: h > 12 ? smooth(18.7, 19.8, h) : 1 - smooth(3.4, 4.8, h),
    lamp: h > 12 ? smooth(16.9, 18.3, h) : 1 - smooth(5.2, 6.6, h),
  };
}
return Object.assign(daylight, { RISE, SET });
})();
