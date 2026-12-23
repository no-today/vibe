// 水面与合成：把天空、模型和它们的倒影拼成一幅画，再加涟漪、碎光和雨。
(() => {
const { HEAD, VIEW, NOISE2, SHADE } = GLSL;

const scene = HEAD + VIEW + NOISE2 + SHADE + `
in vec2 vUv; out vec4 o;
uniform sampler2D uSky,uMirror; uniform highp sampler2DArray uMesh; uniform float uSkyLo;   // uMesh：模型按横带分层；uSkyLo：天空缓冲裁掉的行数
uniform vec3 uCam,uS,uL,uSunCol,uLCol,uC0,uC1,uC2,uC3; uniform float uTime,uSunVis,uRefMax,uStars,uHour,uNoon,uFlow,uMirrorH; uniform vec2 uGirl; uniform vec3 uRain;
uniform vec4 uRip[14], uFw[4]; uniform int uRips;   // uRips：还没散尽的涟漪排到第几个

vec4 skyAt(vec2 uv){ return texture(uSky, vec2(uv.x, (uv.y*uRes.y-uSkyLo)/(uRes.y-uSkyLo))); }
vec4 meshAt(ivec2 p){ int h = textureSize(uMesh,0).y; return texelFetch(uMesh, ivec3(p.x, p.y%h, p.y/h), 0); }
vec2 wave(vec2 p){
  // 几组方向各异的小涌浪叠加，直接给出斜率。不用格点噪声：它在格点处斜率归零，会把倒影掰成一节节折线
  float w = vn(p*.11+uTime*.02)*5.;                      // 缓慢的相位扰动，打散重复感
  vec2 s = vec2(.36,.93)*.46*cos(dot(p,vec2(.52,1.35))+uTime*.62+w);
  s += vec2(-.38,.92)*.36*cos(dot(p,vec2(-.95,2.3))+uTime*.83-w*1.3+1.7);
  s += vec2(.40,.91)*.24*cos(dot(p,vec2(1.8,4.1))-uTime*1.05+w*1.7+4.1);
  s += vec2(-.44,.90)*.15*cos(dot(p,vec2(-3.3,6.7))+uTime*1.45+w*2.1+.6);
  s += vec2(.35,.94)*.09*cos(dot(p,vec2(4.4,11.8))+uTime*2.1-w*2.6+2.9);
  return s;
}
// 白天的零星碎光：把水面按“横向米 × 纵向对数距离”分格，格子在屏幕上自然近大远小，每格至多一片小镜子
float glints(vec2 p, vec2 pl, float px, vec2 slope){
  // 这片水面要倾斜多少才能把太阳送进镜头：越难，亮起的机会越小；几乎不可能时不必逐格算
  float want = exp(-slope.x*slope.x*95.-slope.y*slope.y*34.);
  if (want < 1e-4) return 0.;
  float sum = 0.;
  for (int i = 0; i < 2; i++){
    float k = float(i), rows = 30.+k*17.;
    vec2 q = vec2(p.x*(2.6+k*1.5)+k*3.7, log(p.y)*rows), id = floor(q);
    q.x += h21(vec2(id.y,k+3.))*9.; id.x = floor(q.x);          // 逐行错开，免得看出竖列
    float a = h21(id+k*17.3), b = h21(id.yx+k*5.1+31.7);
    vec2 cell = vec2(-pl.y/(1.7*(2.6+k*1.5)), -pl.y/rows);      // 一格在像平面上的大小
    float r = fract(a*31.7+b*13.1), big = r*r*r*r;              // 多数细碎，偶尔一片又长又亮
    vec2 hw = max(cell*vec2(.08+.22*big+.05*b,.055+.10*big), vec2(1.6,.75)*px); // 不小于一个像素，否则远处会爬
    vec2 d = (fract(q)-vec2(.3+.4*b,.3+.4*a))*cell/hw;
    float blink = .5+.5*sin(uTime*(1.1+2.6*b)+a*40.);
    float on = smoothstep(1.-want*.62, 1.12-want*.62, fract(a*7.7+b*3.1)*.72+blink*.28);
    float far = smoothstep(1.,3.5,cell.y/px);                   // 格子小于像素后化成均匀的亮
    sum += mix(want*.16, smoothstep(1.,.25,dot(d,d))*on*(.85+1.6*big), far);
  }
  return sum;
}
// 日出日落的光路，同样是一格一片小镜子，但要连成一条路：多数细碎，少数又长又亮；两头收尖、微微弯，顺着波纹成片地聚散
float sunpath(vec2 p, vec2 pl, float px, vec2 slope){
  float want = exp(-slope.x*slope.x*52.-slope.y*slope.y*12.);
  if (want < 1e-4) return 0.;
  float ly = log(p.y), sum = 0.;
  want *= mix(.45,1.5,smoothstep(.30,.70,vn(vec2(p.x*.8+uTime*.10,ly*11.-uTime*.16))));
  for (int i = 0; i < 3; i++){
    float k = float(i), rows = 30.+k*19., cols = 2.2+k*1.7;
    vec2 q = vec2(p.x*cols+k*3.7, ly*rows), id = floor(q);
    q.x += h21(vec2(id.y,k+3.))*9.; id.x = floor(q.x);
    float a = h21(id+k*17.3), b = h21(id.yx+k*5.1+31.7), r = fract(a*31.7+b*13.1), big = r*r*r;
    vec2 cell = vec2(-pl.y/(1.7*cols), -pl.y/rows), hw = max(cell*vec2(.10+.32*big+.05*b,.085+.10*big), vec2(1.8,.8)*px);
    vec2 d = (fract(q)-vec2(.42+.16*b,.3+.4*a))*cell/hw;
    d.y += (b-.5)*1.6*d.x*d.x;                             // 有的往上弯，有的往下弯
    float lens = max(1.-d.x*d.x,0.), blink = .5+.5*sin(uTime*(1.1+2.6*b)+a*40.);
    float on = smoothstep(1.-want*.70, 1.10-want*.70, fract(a*7.7+b*3.1)*.72+blink*.28);
    float far = smoothstep(1.,3.5,cell.y/px);
    sum += mix(want*.24, smoothstep(1.,.15,abs(d.y)/max(lens,1e-3))*smoothstep(0.,.3,lens)*on*(.40+1.5*big), far);
  }
  return sum;
}
// 雨点打在水面：每格一滴，圆环荡开再散；xy 是斜率，z 是环上的亮，w 是落点溅起的一点
vec4 drops(vec2 p, float pz, float force){
  vec4 sum = vec4(0);
  for (int i = 0; i < 4; i++){
    float k = float(i), size = .62+.34*k;
    vec2 q = mat2(.80,.60,-.60,.80)*p/size+k*13.7; vec2 id0 = floor(q);
    float ph = uTime*(.95-.08*k)+h21(id0+k*7.1), cyc = floor(ph), age = fract(ph);
    float a = h21(id0+cyc*1.37+k), b = h21(id0.yx+cyc*2.11+k*3.);
    if (a > force*.85) continue;
    vec2 d = (q-id0-vec2(.32+.36*b,.32+.36*fract(a*17.3)))*size; float len = length(d)+1e-4;
    float R = age*size*.34, w = max(.020+.030*age, pz*1.1), x = (len-R)/w, g = exp(-x*x)*(1.-age)*(1.-age)*smoothstep(size*.32,size*.22,len);
    float vis = .05/max(.05,pz);                           // 远处的环小于像素，化成淡淡一层
    sum.xy += transpose(mat2(.80,.60,-.60,.80))*(d/len)*x*g*vis;
    sum.z += g*vis;
    float hit = max(.016,pz*.6); sum.w += exp(-len*len/(hit*hit))*smoothstep(.16,.0,age)*min(vis*1.6,1.);
  }
  return sum;
}
// 雨丝：从 1.6 米到 17 米分六层，落速按真实的 9 m/s 换算到每层；拖影约 1/20 秒，远处略加长，免得碎成噪点。
// 近处的又快又长、失焦发虚，只偶尔掠过；远处的细、密、淡，连成一片雨意
float streaks(vec2 pl, float px){
  float sum = 0.;
  for (int i = 0; i < 6; i++){
    float k = float(i), z = 1.6*pow(1.6,k);
    if (pl.y < -uCam.y/z) continue;                        // 这一层的雨到这里已经落进水里
    float len = .44/pow(z,.80), cw = (.17-.006*k)/z, ch = len*2.6;
    float x = pl.x+pl.y*(.085+.012*sin(k*2.4))+k*3.17, c = floor(x/cw), a = h21(vec2(c,k*7.+3.));
    float y = pl.y+uTime*9./z*(.90+.20*a)+a*37., id = mod(floor(y/ch),911.), b = h21(vec2(c+k*31.,id));
    float gust = .45+1.1*vn(vec2(pl.x*1.6-uTime*.5+k*4.,pl.y*.5+uTime*.9));   // 一阵密一阵疏，斜着扫过去
    if (b > (.10+.055*k)*gust) continue;
    float fy = fract(y/ch)*2.6, blur = k < .5 ? 2.6 : k < 1.5 ? 1.5 : 1., w = max(.0011/z,px*.50)*blur;
    float dx = (fract(x/cw)-.15-.70*fract(b*173.))*cw/w;
    sum += exp(-dx*dx)*smoothstep(0.,.12,fy)*smoothstep(1.,.20,fy)*(.55+.45*fract(b*59.))*(k < .5 ? .26 : k < 1.5 ? .52 : .74-.095*k);
  }
  return sum;
}
void main(){
  vec2 ndc = vUv*2.-1., pl = toPlane(ndc);
  float px = refPx();
  vec3 col; float sunk = 0.;
  if (pl.y >= 0.) col = skyAt(vUv).rgb;
  else {
    float t = uCam.y/max(-pl.y,1e-4);
    vec2 p = vec2(uCam.x+pl.x*t, t);
    float gust = smoothstep(.38,.72,vn(p*vec2(.035,.07)+uTime*.03));
    vec2 n = wave(p)*(.010+.030*gust)/(1.+t*.018);
    for (int i = 0; i < uRips; i++){
      float age = uTime-uRip[i].z; if (age < 0. || age > 5. || uRip[i].w <= 0.) continue;
      vec2 d = p-uRip[i].xy; float r = length(d)+1e-3, x = r-age*1.15;
      n += d/r*sin(x*17.)*exp(-x*x*7.)*exp(-age*.95)*uRip[i].w*.11/(1.+r*.5);
    }
    { // 她脚边一圈圈很轻的水纹
      vec2 d = p-uGirl; float r = length(d)+1e-3;
      n += d/r*sin(r*13.-uTime*2.6)*exp(-r*1.5)*.022;
    }
    vec4 dr = vec4(0);
    if (uRain.x > .002){ dr = drops(p, px*t*t/uCam.y, uRain.x); n += dr.xy*.15; }
    // 接触水线：水在杆脚和脚踝处微微爬起，前缘一线亮，外面一圈暗
    float pz = px*t*t/uCam.y, k0 = clamp(floor((p.y-9.2)/24.+.5),0.,5.), rim = 0., shade = 0.;
    {
      vec2 d = p-vec2(6.7-4.7*k0, 9.2+24.*k0); float r = length(d)+1e-3, x = r-.185;
      n += d/r*sin(r*15.-uTime*1.7)*smoothstep(.02,.35,x)*exp(-max(x,0.)*2.2)*.011/(1.+k0*2.);
      float w = .010+1.3*pz*abs(d.y)/r; x -= w*.5;
      // 模型往水下多伸了几厘米，视线先碰到水面的那部分要让给倒影，水线才落得准
      if (k0 < .5 && d.y < 0. && d.y > -1. && abs(d.x) < .24) sunk = smoothstep(0.,w,x);
      rim = exp(-x*x/(w*w))/(1.+k0); shade = exp(-max(x,0.)*7.);
      d = vec2(abs(p.x-uGirl.x)-.062, p.y-uGirl.y); r = length(d)+1e-3; x = r-.038;
      w = .008+1.1*pz*abs(d.y)/r; x -= w*.5;
      if (d.y < 0. && d.y > -.8 && abs(d.x) < .07) sunk = smoothstep(0.,w,x);
      rim = max(rim, exp(-x*x/(w*w))); shade = max(shade, exp(-max(x,0.)*9.)*.8);
    }
    // 猫爪风：一小片细纹贴着水面慢慢移过去，只在近处看得见
    float near = smoothstep(26.,5.,t), paw = 0., fine = 0.;
    if (near > 0.){
      paw = smoothstep(.55,.80,vn(p*vec2(.16,.42)+vec2(uTime*.07,-uTime*.05)))*near;
      fine = vn(p*vec2(3.5,12.)+vec2(uTime*.5,-uTime*1.5))-.5;
      n.y += fine*paw*.0045;
    }
    // 镜面反射：绕地平线翻转，再被水波推开
    float gz = clamp(-pl.y*3.2, .10, 1.);
    vec2 m = vec2(ndc.x, 2.*uHy-ndc.y)+vec2(n.x*1.1/uAspect, abs(n.y)*2.4+n.y*.8)*gz*2.2;
    m.y = max(m.y, uHy+.0015);
    vec2 mu = m*.5+.5; mu.x = 1.-abs(1.-abs(mu.x));
    // 竖直方向连续拖影，越近越长：水面的反光总是偏长
    // 夜里星点会被拖成竖痕：天空的 alpha 里记着星光占多少，先扣掉再拖影，云和银河照常
    // 花火不是星点：它的倒影要亮、要拖长，附近不做夜间的压制
    float fire = 0.;
    for (int i = 0; i < 4; i++){ float a = uTime-uFw[i].z; vec2 q = vec2(pl.x,-pl.y)-uFw[i].xy; q.y *= .6; if (a > 0. && a < 4.2) fire += exp(-dot(q,q)/(uF*uF*.0065))*smoothstep(4.2,3.4,a); }
    fire = min(fire*1.4,1.);
    float calm = uStars*smoothstep(-.03,-.08,pl.y)*(1.-fire);
    vec3 sk = vec3(0); float ws = 0., lim = mix(uRefMax,12.,max(smoothstep(-.10,-.02,pl.y),fire*.25));
    for (int i = 0; i < 9; i++){
      float k = (float(i)+h21(gl_FragCoord.xy)-.5)/9., wk = 1.-.75*k;
      vec2 at = mu+vec2(0.,max(k,0.)*(.004+.030*gz*gz));
      vec4 s4 = calm > .01 ? texelFetch(uSky,ivec2(clamp(at,0.,.9999)*uRes-vec2(0.,uSkyLo)),0) : skyAt(at); vec3 s = s4.rgb*(1.-s4.a*calm); wk *= 1.-.995*calm*smoothstep(.02,.22,s4.a);
      // 按亮度整体压，避免单个通道被截断而偏色；近处的星点不会拖成划痕
      s *= min(1., lim/max(max(s.r,max(s.g,s.b)),1e-4));
      sk += s*wk; ws += wk;
    }
    sk /= ws;
    if (calm > .01){ // 再单独放回极少数星星：不拖影的一点，偶尔亮一下
      vec4 s4 = skyAt(mu); vec3 s = s4.rgb*s4.a;
      float tw = smoothstep(.60,.85,vn(ndc*vec2(uAspect,1.)*9.+vec2(uTime*.22,-uTime*.15)));
      sk += s/(1.+max(s.r,max(s.g,s.b))*2.)*tw*calm*.6;
    }
    vec2 xu = (vec2(ndc.x,ndc.y)+vec2(n.x*.6/uAspect, n.y*2.)*gz*2.2)*.5+.5;
    // 竖向多取几次：细电线化成柔和的影子，不会被水波扯成折线
    vec4 mi = vec4(0); float mj = h21(gl_FragCoord.xy+3.)-.5;
    for (int i = 0; i < 6; i++) mi += texture(uMirror,(xu+vec2(0.,(float(i)+mj-2.5)*.0011*gz))*vec2(1.,1./uMirrorH));
    mi /= 6.;
    sk = sk*(1.-mi.a)+mi.rgb;
    float cosT = -normalize(vec3(pl,1.)).y;
    float fr = mix(.52,1.,pow(1.-cosT,3.2));
    // 浅水的底：只在俯角大的近处透出一点沙纹的明暗
    vec2 bp = p+n*6.;
    float bed = near <= 0. ? 0. : (vn(bp*vec2(.5,.9)+3.)*.6+vn(vec2(bp.x*1.3+bp.y*.5,bp.y*5.+vn(bp*.8)*4.))*.4-.5)*near;
    col = sk*fr*(1.-paw*(.05-fine*.10))+mix(uC3,uC2,.35)*.17*(1.-fr)*2.*(1.+bed*2.);
    // 太阳穿过浅水，在沙底织出晃动的光网（写法源自 Shadertoy 上的 Tileable Water Caustic，Dave_Hoskins / Joltz0r）；只在日头高的时候、脚下这几米看得见，太阳一斜就退掉
    float net = uNoon*smoothstep(12.,4.,t)*(1.-mi.a);
    if (net > .002){
      vec2 q = bp*vec2(5.2,4.2), i = q; float k = 1.;              // 几层正弦互相推着走，亮线自然连成网
      for (int j = 0; j < 4; j++){
        float tm = uTime*.55*(1.-3.5/float(j+1))+23.;
        i = q+vec2(cos(tm-i.x)+sin(tm+i.y), sin(tm-i.y)+cos(tm+i.x));
        k += 1./length(1./max(abs(vec2(sin(i.x+tm),cos(i.y+tm))),.02));
      }
      float l = pow(clamp(1.25-k/5.*.85,0.,1.),5.)*3.2, w = fwidth(q.y);
      l = mix(max(l-.16,0.), .05, smoothstep(.25,1.1,w));
      col += mix(uC1,vec3(1.,.98,.88),.35)*l*net*(1.-fr)*.34;
    }
    col *= 1.-shade*.20;
    col += (uC0*.55+.25)*(dr.z*.26+dr.w*1.2);
    // 云影贴着水面慢慢扫过：影里颜色沉下去，影外才有日光的碎闪
    if (uNoon > .002){
      float cs = uNoon*cloudShade(p,uFlow);
      col *= 1.-cs*vec3(.30,.24,.15);
      float spot = smoothstep(.44,.70,vn(p*vec2(.20,.13)+vec2(uTime*.05,-uTime*.03))*.72+vn(p*vec2(.62,.40)-vec2(uTime*.04,0.))*.28);   // 碎光成片地聚散
      float gl = glints(p, pl, px, vec2((pl.x-.06)*.30,.06)+n*3.);
      col += vec3(1.,.97,.90)*gl*uNoon*(1.-cs)*(.03+1.10*spot)*(1.-mi.a)*2.6*(1.+1.2*uRain.y);
    }
    col += (sk*.3+uC0*.30)*rim;
    // 太阳在水上碎开的光路
    float up = uSunVis*smoothstep(-.02,.05,uS.y);
    if (up > 0.){
      vec3 V = normalize(vec3(pl,1.)), R = reflect(V,normalize(vec3(n.x*5.,1.,n.y*5.))), H = uS-V;
      float g = pow(max(dot(R,uS),0.),260.);
      float gl = sunpath(p, pl, px, H.xz/max(H.y,.02)+n*1.5);
      col += uSunCol*up*(g*.8+gl*2.6)*(1.-mi.a);
    }
    // 地平线上的一线薄雾
    col = mix(col, uC0*.96, exp(pl.y*70.)*.55);
    // 清晨雾漫到水面上来，与天边那层连成一片，岸线就化开了
    float dawn = smoothstep(28.3,29.1,uHour)*smoothstep(31.1,30.0,uHour);
    if (dawn > .002 && pl.y > -.20){
      float n = vn(vec2(pl.x*3.2+uTime*.012,pl.y*34.))*.6+vn(vec2(pl.x*8.-uTime*.02,pl.y*80.+4.))*.4;
      col = mix(col, uC0*.99, dawn*min(exp(pl.y*(46.-28.*n))*(.50+.42*n),.8));
    }
  }
  vec4 me = meshAt(ivec2(gl_FragCoord.xy))*(1.-sunk);
  col = col*(1.-me.a)+me.rgb;
  if (uRain.x > .002){                           // 暗处看见的是亮丝，衬着白云时雨丝反而略暗
    float a = streaks(pl, px)*uRain.x, l = min(dot(col,vec3(.3,.5,.2)),1.);
    col = col*(1.-a*.30*l)+(uC0*.4+.6)*a*.62*(1.-.80*l);
  }
  if (uRain.y > .002){
    vec2 d = ndc-vec2(-.98,1.); float lit = exp(-dot(d*vec2(.75,.8),d*vec2(.75,.8))*.62);
    col += vec3(.90,.88,.66)*uRain.y*lit*.012;                // 光漫到电杆、人和水面前头来
  }
  o = vec4(col,1.);
}`;

Object.assign(SHADERS, { scene });
})();
