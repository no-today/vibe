// 绕杆广告上的字。用系统字体现场写在一张小画布上，由 gpu.js 传给显卡，shaders/mesh.js 贴到近处的电杆上。
const Signs = (() => {
const W = 256, H = 640;                          // 一块牌子的像素；三块从左到右并排，次序对应 meshF 里的底色
const TEXT = [['夕凪方面', '晩風線'], ['八月十五日', '夏祭り'], ['冷えてます', 'ラムネ']];   // 上面一行小字，下面竖排三个大字
function paint() {
  const c = document.createElement('canvas'); c.width = W * TEXT.length; c.height = H;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const font = (px) => { g.font = `700 ${px}px "Hiragino Sans", "Yu Gothic", "Noto Sans CJK JP", "Noto Sans JP", sans-serif`; };
  TEXT.forEach(([small, big], i) => {
    const x = W * (i + .5);
    font(40); g.fillText(small, x, 100, W * .84);
    font(136); [...big].forEach((ch, k) => g.fillText(ch, x, 222 + k * 146));
  });
  return c;
}
return { paint };
})();
