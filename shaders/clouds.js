// 云：开场烘焙噪声和云的骨架，之后每帧沿视线步进出体积云。骨架里的椭球来自 scene/clouds.js。
(() => {
const { HEAD, VIEW, HASH2 } = GLSL;

// 可平铺的 3D Worley：倒置后是圆鼓鼓的花椰菜状起伏
const bakeNoise = HEAD + `
in vec2 vUv; out vec4 o; uniform float uZ;
vec3 h33(vec3 p){
  uvec3 q = uvec3(ivec3(p)) * uvec3(1597334673U, 3812015801U, 2798796415U);
  q = (q.x ^ q.y ^ q.z) * uvec3(1597334673U, 3812015801U, 2798796415U);
  return vec3(q) / float(0xffffffffU);
}
float worley(vec3 p, float n){
  p *= n; vec3 i = floor(p), f = p - i; float d = 1e3;
  for (int x=-1;x<=1;x++) for (int y=-1;y<=1;y++) for (int z=-1;z<=1;z++){
    vec3 g = vec3(x,y,z), r = g + h33(mod(i+g, n)) - f; d = min(d, dot(r,r));
  }
  return clamp(.86 - d, 0., 1.);               // 用距离的平方：顶是圆的、缝是尖的，才像一颗颗鼓起的云头
}
void main(){
  vec3 p = vec3(vUv, uZ);
  o = vec4(worley(p,4.), worley(p+.37,8.), worley(p+.71,16.), worley(p+.13,28.));
}`;

// 云的骨架：一堆椭球的平滑并集，存成有符号距离场（km）
const bakeEnv = (n) => HEAD + `
in vec2 vUv; out vec4 o; uniform float uZ; uniform vec3 uMin, uMax;
uniform vec4 uBlob[${n}]; uniform int uCount, uMain;
void main(){
  vec3 p = mix(uMin, uMax, vec3(vUv, uZ));
  float d = 20., big = 20.;
  for (int i = 0; i < uCount; i++){
    vec3 q = p - uBlob[i].xyz; float P = uMax.x-uMin.x;
    q.x -= P*round(q.x/P);                        // 横向首尾相接，云海可以一直飘下去
    float s = length(q) - uBlob[i].w;
    if (i < uMain) big = min(big, s);
    float h = max(.55 - abs(d - s), 0.) / .55;
    d = min(d, s) - h*h*.1375;
  }
  o = vec4(d, mix(1., .74, smoothstep(0., 1.2, big-d)), 0, 1);      // 第二格是起伏幅度：靠近主角云塔用足，配角收小
}`;

const clouds = HEAD + VIEW + HASH2 + `
in vec2 vUv; out vec4 o;
uniform sampler3D uNoise, uEnv; uniform sampler2D uHist;
uniform vec3 uMin, uMax, uL, uLCol, uAmbHi, uAmbLo, uFog;
uniform float uFlow, uBlend, uShift, uDrift, uDx, uNoon, uDusk; uniform int uFrame; uniform vec2 uJit;

vec2 skel(vec3 p){ return texture(uEnv, (p - uMin) / (uMax - uMin)).rg; }   // 距离、起伏幅度
float env(vec3 p){ return skel(p).r; }
// 云的密度，大于 0 才是云。细节噪声最多把结果抬高 .32、压低 .43，所以低于 -cut 的地方不必再细算；cut 取负就完全不要细节，fine 是细节的强弱
const float COARSE = -99., FINE = .32;
float shape(vec3 p, vec2 e, float cut, float fine){
  vec3 q = p * .115 + vec3(uFlow*.00035, -uFlow*.0013, 0.);
  vec4 n = texture(uNoise, q);
  float d = -e.x + ((n.r-.55)*1.05 + (n.g-.55)*.86 + (n.b-.55)*.62)*e.y - max(e.x-.12,0.)*1.6;   // 离骨架越远越长不出云，免得飘出碎屑
  float base = (p.y - 1.22 - n.g*.06) * 1.4;     // 压平的云底
  if (d > -cut && d - .43 < base){
    vec4 m = texture(uNoise, q*3.7 + vec3(0, -uFlow*.0024, 0));
    d += ((m.g-.5)*.36 + (m.b-.5)*.18 + (m.a-.5)*.08)*(.55+.45*e.y)*fine;
    if (d > -.16 && d < .5){                     // 只在云的表皮上再雕一层更细的颗粒，内部看不见就不算
      vec4 k = texture(uNoise, q*10.3 + vec3(uFlow*.0011, -uFlow*.0041, .37));
      d += ((k.g-.5)*.15 + (k.b-.5)*.09)*fine;
    }
  }
  return min(d, base);
}
float phase(float c, float g){ float k = 1.+g*g-2.*g*c; return (1.-g*g) / (k*sqrt(k)); }

void main(){
  vec2 uv = vUv + uJit / uRes;
  // 历史画面跟着风一起平移，累积时不会拖影
  vec2 hu = vec2(vUv.x-uDx, vUv.y); vec4 hist = crisp(uHist, hu);
  float bl = hu.x < 0. || hu.x > 1. ? 1. : uBlend;
  vec2 pl = toPlane(uv*2.-1.);
  vec4 res = vec4(0);
  if (pl.y > -.02){
    float c = dot(normalize(vec3(pl, 1.)), uL);
    pl.y *= 1.-.27*uTall;                        // 竖屏上方空，把云塔拔高去填
    vec3 rd = normalize(vec3(pl, 1.)), ro = vec3(-uShift-uDrift, 0., 0.);
    vec3 a = (uMin-ro)/rd, b = (uMax-ro)/rd, lo = min(a,b), hi = max(a,b);
    float t0 = max(lo.y,max(lo.z,0.)), t1 = min(hi.y,hi.z);
    if (t1 > t0){
      // 三个互不相关的抖动。用有方向的交错图案，或拿同一个数乘个倍数来凑，多帧都平均不干净，亮面上会留下细网纹
      vec2 fc = gl_FragCoord.xy;
      vec3 jit = fract(vec3(h21(fc), h21(fc+71.), h21(fc+137.)) + float(uFrame)*vec3(.61803399,.81917251,.67104361));
      float t = t0 + jit.x*.12, tp = 0., dp = 0., T = 1., thin = 1.; vec3 L = vec3(0); float tw = 0., ww = 0., cav = 1., bulk = 1.; vec3 N = vec3(0);
      float ph = .62 + .13*phase(c,.55) + .016*phase(c,.86);
      float back = smoothstep(.45,.95,c), moon = 1.-smoothstep(.06,.30,uLCol.r);
      float fine = 1.-uNoon;                       // 表皮的细节吃多少光：正午不吃，受光面才整片干净
      vec3 key = uLCol*(1.+moon*1.8);            // 月光本身太弱，只在夜里提一档才看得出受光面
      for (int i = 0; i < 110 && t < t1 && T > .015; i++){
        vec3 p = ro + rd*t;
        vec2 sk = skel(p); float e = sk.x;
        if (e > 1.15){ t += (e-1.)*.9; dp = 0.; continue; }
        // 一步最多跨 .6，密度到 -1.09 就封顶：离云够远时直接跨，不采噪声
        if (e*2.6 > .80*sk.y+1.61){ t += .6; dp = 0.; continue; }
        float d = shape(p, sk, 1.42, 1.);
        if (d < 0.){ tp = t; dp = d; t += clamp(-d*.55, .045, .6); continue; }
        if (N == vec3(0) && dp < 0.){            // 首次命中：按前后两点的密度退回真正的云面。否则命中的深浅随抖动变，亮面上会留下细网纹
          t = mix(tp, t, dp/(dp-d)); p = ro + rd*t; sk = skel(p); e = sk.x; d = max(shape(p, sk, 1.42, 1.), 0.);
        }
        float den = smoothstep(0., mix(.09,.26,smoothstep(.05,.20,e)), d), st = .030 + .05*(1.-T);   // 过渡越窄，轮廓越利落；离骨架稍远的薄片放宽，免得小碎屑也变得清清楚楚
        if (N == vec3(0)){                       // 首次碰到云面时取一次法线，给每个云团圆润的体积
          vec2 h = vec2(.26,0.); vec3 a = p+h.xyy, b = p+h.yxy, g = p+h.yyx; float d0 = shape(p,sk,COARSE,0.);
          N = normalize(vec3(d0-shape(a,skel(a),COARSE,0.), d0-shape(b,skel(b),COARSE,0.), d0-shape(g,skel(g),COARSE,0.))+1e-5);
          if (fine > .01){                         // 表皮的小起伏也朝着光亮、背着光暗
            vec2 s = vec2(.075,0.); vec3 a = p+s.xyy, b = p+s.yxy, g = p+s.yyx;
            N = normalize(N+normalize(vec3(d-shape(a,skel(a),FINE,1.), d-shape(b,skel(b),FINE,1.), d-shape(g,skel(g),FINE,1.))+1e-5)*.75*fine);
          }
          // 整座云塔的大明暗：只看云团的轮廓，不看细碎起伏，亮面和暗面才各自连成一片
          vec2 H = vec2(1.1,0.); vec3 B = normalize(vec3(env(p+H.xyy)-env(p-H.xyy), env(p+H.yxy)-env(p-H.yxy), env(p+H.yyx)-env(p-H.yyx))+1e-5);
          float turn = dot(normalize(B+N*.30), normalize(uL - rd*max(-rd.x,0.)*1.3));   // 画面左缘的云塔正好露出背光面，给它匀一点正面光
          bulk = mix(1., mix(.16, 1.10, smoothstep(-.14,.48,turn)), max(uNoon, uDusk*.55));   // 黄昏也压一点，免得暗面中间漏出一块孤零零的亮斑
          // 云团之间的小缝隙：凹处暗一点、鼓处亮一点，大片的白里才看得出一球一球的结构
          vec3 cq = p*.115 + vec3(uFlow*.00035, -uFlow*.0013, 0.);
          float bump = texture(uNoise, cq*3.7+vec3(0,-uFlow*.0024,0)).g*.74 + texture(uNoise, cq*10.3+vec3(uFlow*.0011,-uFlow*.0041,.37)).g*.26;
          float patch_ = smoothstep(.38,.66,texture(uNoise, p*.047+.63).r);     // 疏密不匀：有的地方堆得碎，有的地方是整片干净的亮面
          cav = mix(1., mix(.70, 1.07, smoothstep(.34,.70,bump)), (.25+.75*patch_)*(1.-.75*back)*(1.-.50*uNoon));
          // 逆光时云的厚薄不一，亮边才会时粗时细、时断时续，不像描边
          thin = mix(1., mix(.45, 3.4, smoothstep(.30,.68,texture(uNoise, p*.052+.31).r)), back);
        }
        // 朝光源走几步，量出光被挡了多少
        // 光的方向带一点散布，逐帧累积成柔和的半影；只朝一个方向量，小凸起会在暗面上拖出一道道梳齿
        float od = 0., s = mix(.05, .035, fine)*(1.+jit.x), ja = jit.y*6.2832; vec3 Ls = uL + vec3(cos(ja),sin(ja),cos(ja*1.7))*.09*sqrt(jit.z);
        for (int j = 0; j < 5; j++){
          vec3 lp = p + (j < 2 ? uL : Ls)*s; vec2 le = skel(lp); float lf = j < 1 ? 1. : j < 2 ? fine : 0., lc = lf > .01 ? FINE : 0.;
          if (le.x*2.6 < .80*le.y+lc+.192) od +=   // 噪声取到最大也长不出云的地方，不必再采样
            smoothstep(0., .25, shape(lp, le, lc > 0. ? FINE : COARSE, lf)) * s*.9;
          s *= mix(1.95, 2.18, fine);            // 起步短了就放大得快些，总共仍探出约 2 公里，厚云才不漏光
        }
        float vis = exp(-od*2.6*(1.-.42*uNoon*smoothstep(.4,1.1,bulk))*thin);   // 正午亮面里的自阴影放轻，亮的地方成片地亮，不斑驳
        // 赛璐璐感：把明暗交界收紧一点，但保留过渡
        vis = mix(vis, smoothstep(.08,.70,vis), .45);
        float form = smoothstep(.08,.80,dot(N,uL)*.5+.5);
        vis *= (.46+.60*form)*cav*bulk;
        vis *= mix(1., smoothstep(1.1,2.7,p.y), .62*uNoon);        // 云底照不到太阳，越往下越沉
        float deep = exp(-od*.55);
        float h = clamp((p.y-1.)/7.5, 0., 1.);
        float ao = mix(.64, 1., exp(min(e,0.)*1.1)) * mix(.7, 1., smoothstep(0.,.22,d)) * mix(1., cav, .6);
        vec3 amb = mix(uAmbLo, uAmbHi, pow(h,.7)*.60 + .25*ao + .22*N.y) * ao * (.90+.20*N.y);
        amb *= 1. - moon*.34*(1.-form);
        // 白天暗部被整片天空照亮：越背光越透蓝
        float sh = 1.-min(vis,1.);
        amb += uAmbHi*vec3(.50,.85,1.1)*uLCol.b*.36*(1.-.5*uNoon)*sh*(.4+.6*ao);
        // 正午暗部压深，云底更沉；黄昏暗部转冷，只把暖色留给亮边
        amb *= mix(vec3(1), vec3(.62,.84,1.08), uNoon*sh)*mix(vec3(1), vec3(.66,.82,1.12), uDusk*sh);
        vec3 col = amb*.92 + key * (vis*ph*.80*(1.+.01*uNoon) + deep*.13*(1.-.55*max(uNoon,uDusk)));
        col *= mix(vec3(1), vec3(.66,.86,1.06), uNoon*min(sh*.85+.30*smoothstep(3.0,1.2,p.y), 1.));   // 半明半暗处偏蓝而不是发灰
        float ab = 1. - exp(-den*st*30.);
        L += T*ab*col; tw += T*ab*t; ww += T*ab; T *= 1.-ab;
        t += st;
      }
      float al = 1.-T;
      if (al > .001){
        float dist = tw/max(ww,1e-4);
        float y = rd.y*dist;
        float fog = (1.-exp(-dist*.028)) * exp(-y*.36) ;
        L = mix(L, uFog*al, clamp(fog*(1.25-.35*uDusk),0.,.93));
        // 最远那排矮云的底化进地平线的霾里，否则从主角云塔底下的缝里看过去，只剩一道竖直的断边
        res = vec4(L, al)*mix(1., smoothstep(.040,.085,pl.y), smoothstep(23.5,26.5,dist));
      }
    }
  }
  o = mix(hist, res, bl);
}`;

Object.assign(SHADERS, { bakeNoise, bakeEnv, clouds });
})();
