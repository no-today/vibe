// 各处共用的两个插值小函数。
const Ease = (() => {
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
return { clamp, smooth };
})();
