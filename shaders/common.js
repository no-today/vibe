// 着色器的公共部分：GLSL 是各段源码共用的开头，SHADERS 收齐所有程序，由 main.js 一次编译。最先加载，其余文件往 SHADERS 里添。
// 坐标约定：x 右、y 上、z 朝画面深处；镜头水平朝前，用镜头移轴 (uHy) 决定地平线高度，所以竖直的东西永远竖直。
const GLSL = (() => {
const HEAD = `#version 300 es
precision highp float;
precision highp sampler3D;
`;

const VIEW = `
uniform vec2 uRes;
uniform float uAspect, uF, uHy, uTall, uRefY;   // uTall：竖屏为 1，横屏为 0
vec2 toPlane(vec2 ndc){ return vec2(ndc.x * uAspect, ndc.y - uHy) * uF; }
// 星点、碎光这类按像素定大小的东西，以 290 万像素的画面为准：分辨率再高也只是更清晰，不会变细变暗
// uRefY 不随降档变，否则清晰度一换，满天的星尘就重新排一遍
float refPx(){ return 2.*uF/uRefY; }
// Catmull-Rom 取样（5 次双线性），比双线性利落；夹在邻近范围内，不起白边
vec4 crisp(sampler2D s, vec2 uv){
  vec2 z = vec2(textureSize(s,0)), p = uv*z, c = floor(p-.5)+.5, f = p-c;
  vec2 w0 = f*(-.5+f*(1.-.5*f)), w1 = 1.+f*f*(-2.5+1.5*f), w2 = f*(.5+f*(2.-1.5*f)), w3 = f*f*(-.5+.5*f), w = w1+w2;
  vec2 m = (c+w2/w)/z, a = (c-1.)/z, b = (c+2.)/z;
  vec4 e = texture(s,m), n = texture(s,vec2(m.x,a.y)), q = texture(s,vec2(m.x,b.y)), l = texture(s,vec2(a.x,m.y)), r = texture(s,vec2(b.x,m.y));
  float k = w.x*w.y, kn = w.x*w0.y, kq = w.x*w3.y, kl = w0.x*w.y, kr = w3.x*w.y;
  vec4 v = (e*k+n*kn+q*kq+l*kl+r*kr)/(k+kn+kq+kl+kr);
  return clamp(v, min(e,min(min(n,q),min(l,r))), max(e,max(max(n,q),max(l,r))));
}
`;

const HASH2 = `
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
`;

const NOISE2 = HASH2 + `
float vn(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y);
}
float fbm(vec2 p){
  float a = .5, s = 0.;
  for (int i = 0; i < 5; i++){ s += a * vn(p); p = mat2(1.6,1.2,-1.2,1.6) * p + 7.3; a *= .5; }
  return s;
}
`;

// 白天云投在地面上的影子，p 是水平位置（米）。水面和模型用同一片，影子才会连着扫过去
const SHADE = `
float cloudShade(vec2 p, float flow){
  return smoothstep(.42,.64,vn(vec2(p.x*.030-flow*.030,p.y*.045+3.))*.75+vn(vec2(p.x*.09-flow*.07,p.y*.13))*.25);
}
`;

return { HEAD, VIEW, HASH2, NOISE2, SHADE };
})();

const SHADERS = (() => {
const { HEAD } = GLSL;
const quad = HEAD + `
out vec2 vUv;
void main(){
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p; gl_Position = vec4(p * 2. - 1., 0, 1);
}`;

const copy = HEAD + `
in vec2 vUv; out vec4 o; uniform sampler2D uTex;
void main(){ o = texture(uTex,vUv); }`;

return { quad, copy };
})();
