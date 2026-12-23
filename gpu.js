// WebGL2 的薄封装：编译程序、设参数、离屏缓冲、整屏绘制、3D 烘焙、模型上传。不认识天空里的任何东西，只给 main.js 用。
const Gpu = (gl, canvas) => {
function program(vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s);
    p.shaders = (p.shaders || []).concat(s);
  }
  gl.linkProgram(p);
  return p;
}
function finish(p) {
  if (!gl.getProgramParameter(p, gl.LINK_STATUS))
    throw new Error(p.shaders.map((s) => gl.getShaderInfoLog(s)).join('\n') + gl.getProgramInfoLog(p));
  p.u = {};
  let unit = 0;
  for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) {
    const { name, type } = gl.getActiveUniform(p, i), key = name.replace('[0]', ''), loc = gl.getUniformLocation(p, name);
    const tex = type === gl.SAMPLER_2D ? gl.TEXTURE_2D : type === gl.SAMPLER_3D ? gl.TEXTURE_3D : type === gl.SAMPLER_2D_ARRAY ? gl.TEXTURE_2D_ARRAY : 0;
    if (tex) {
      const k = unit++;
      p.u[key] = (v) => { gl.uniform1i(loc, k); gl.activeTexture(gl.TEXTURE0 + k); gl.bindTexture(tex, v); };
    } else p.u[key] = {
      [gl.FLOAT]: (v) => gl.uniform1f(loc, v), [gl.INT]: (v) => gl.uniform1i(loc, v),
      [gl.FLOAT_VEC2]: (v) => gl.uniform2fv(loc, v), [gl.FLOAT_VEC3]: (v) => gl.uniform3fv(loc, v), [gl.FLOAT_VEC4]: (v) => gl.uniform4fv(loc, v),
    }[type];
  }
}
function use(p, ...sets) {
  gl.useProgram(p);
  for (const s of sets) for (const k in s) if (p.u[k]) p.u[k](s[k]);
}
function texParams(target, filter, wrap) {
  gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) if (w !== gl.TEXTURE_WRAP_R || target === gl.TEXTURE_3D) gl.texParameteri(target, w, wrap);
}
function target(w, h) {
  const tex = gl.createTexture(), fb = gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, w, h); texParams(gl.TEXTURE_2D, gl.LINEAR, gl.CLAMP_TO_EDGE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  return { tex, fb, w, h, free() { gl.deleteTexture(tex); gl.deleteFramebuffer(fb); } };
}
// 整幅画面切成 n 条横带，一层存一条，自下而上
function layers(w, h, n) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA16F, w, h, n); texParams(gl.TEXTURE_2D_ARRAY, gl.LINEAR, gl.CLAMP_TO_EDGE);
  const fbs = Array.from({ length: n }, (_, i) => {
    const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, tex, 0, i); return fb;
  });
  return { tex, fbs, w, h, free() { gl.deleteTexture(tex); fbs.forEach((fb) => gl.deleteFramebuffer(fb)); } };
}
const emptyVao = gl.createVertexArray();
// 整屏画一遍。会盖掉全部旧内容，先声明作废，显卡就不必把它搬进来
function pass(p, to, ...sets) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.fb : null);
  if (to) gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.COLOR_ATTACHMENT0]);
  fill(p, to, sets);
}
// 整屏叠加到 to 已有的内容上
function add(p, to, ...sets) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, to.fb);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); fill(p, to, sets); gl.disable(gl.BLEND);
}
function fill(p, to, sets) {
  const lo = to?.lo || 0;                       // 缓冲裁掉了底下 lo 行：视口仍按整幅算，坐标不变
  gl.viewport(0, -lo, to ? to.w : canvas.width, to ? to.h + lo : canvas.height);
  use(p, ...sets); gl.bindVertexArray(emptyVao); gl.drawArrays(gl.TRIANGLES, 0, 3);
}
// 把一张二维画布传上去，带缩小用的多级纹理
function picture(canvas2d) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, canvas2d);
  gl.generateMipmap(gl.TEXTURE_2D); texParams(gl.TEXTURE_2D, gl.LINEAR_MIPMAP_LINEAR, gl.CLAMP_TO_EDGE);
  return tex;
}
function bake3D(p, [w, h, d], fmt, wrap, set) {
  const tex = gl.createTexture(), fb = gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_3D, tex); gl.texStorage3D(gl.TEXTURE_3D, 1, fmt, w, h, d); texParams(gl.TEXTURE_3D, gl.LINEAR, wrap);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.viewport(0, 0, w, h); gl.bindVertexArray(emptyVao); use(p, set);
  for (let z = 0; z < d; z++) {
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, tex, 0, z);
    p.u.uZ((z + .5) / d); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  gl.deleteFramebuffer(fb);
  return tex;
}
function upload({ data, index, solid }) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
  [[0, 3, 0], [1, 3, 12], [2, 1, 24]].forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 28, o); });
  return { vao, solid, thin: index.length - solid };
}

/* ---------- 各级缓冲 ---------- */
const maxSamples = Math.min(4, (gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES) || [0])[0] || 0);
const MIRROR = .36;                             // 倒影只出现在地平线以下，缓冲只留这么高
// lo 天空缓冲裁掉的行数，cs 云的比例，mk 水中倒影的比例，ns 多重采样数
function buffers(w, h, lo, cs, mk, ns) {
  const bk = Math.min(1, Math.sqrt(2.9e6 * h / w) / h);       // 泛光按参考分辨率算就够
  const T = (k) => target(Math.max(2, Math.round(w * k)), Math.max(2, Math.round(h * k)));
  const R = { w, h, sky: Object.assign(target(w, h - lo), { lo }), scene: T(1), mirror: target(Math.max(2, Math.round(w * mk)), Math.max(2, Math.ceil(h * mk * MIRROR))), c0: T(cs), c1: T(cs), rays: T(.25), mips: [.25, .125, .0625, .03125, .015625].map((k) => T(k * bk)), fresh: true };
  R.ups = R.mips.slice(0, -1).map((m) => target(m.w, m.h));
  // 多重采样缓冲最占显存：只留一条横带高，模型分几条画、倒影也用它，画完一条就解析进各自的纹理
  const band = Math.max(Math.ceil(h / 4), R.mirror.h);
  R.mesh = layers(w, band, Math.ceil(h / band));
  R.ms = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, R.ms);
  R.rb = [[gl.RGBA16F, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]].map(([f, at]) => {
    const b = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, b);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, ns, f, w, band);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, b); return b;
  });
  R.free = () => {
    [R.sky, R.scene, R.mesh, R.mirror, R.c0, R.c1, R.rays, ...R.mips, ...R.ups].forEach((t) => t.free());
    gl.deleteFramebuffer(R.ms); R.rb.forEach((b) => gl.deleteRenderbuffer(b));
  };
  return R;
}

return { program, finish, use, target, pass, add, bake3D, picture, upload, maxSamples, MIRROR, buffers, emptyVao };
};
