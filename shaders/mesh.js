// 模型的顶点动画与材质：电杆、列车、人物、鸟。形状来自 scene/models.js，按顶点上的材质编号 (aM) 分辨部位。
(() => {
const { HEAD, NOISE2, SHADE } = GLSL;

const meshV = HEAD + `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in float aM;
uniform vec2 uRes; uniform float uAspect,uF,uHy,uFlip,uTrainX,uTime; uniform vec3 uCam; uniform vec2 uGirl; uniform vec4 uGull[18];   // 海鸥：[2i] 位置、朝向，[2i+1] 侧倾、扇翅相位、滑翔程度、俯仰
uniform vec3 uShe;   // uShe：阵风、抬手、转头
uniform vec4 uPerch[7],uPose[7],uTilt[7],uSway[8];   // uSway：停鸟两根线最近几次被拨 [拨点, 时刻, 振幅]；小鸟：爪心位置与朝向；张翅（负值是下蹲）、扇角、大小、转头；俯仰、侧倾、翘尾、点头
out vec3 vP,vN,vL; flat out float vM;
vec4 proj(vec3 p){
  p.y *= uFlip; p -= uCam;
  return vec4(p.x/(uAspect*uF), p.y/uF+uHy*p.z, p.z*1.002-.4, p.z);
}
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c,s,-s,c); }
void main(){
  vec3 p = aP; vL = aP; vN = aN; vM = aM;
  if (aM > 1.7 && aM < 4.5){ p.x += uTrainX; p.y += step(1.10,aP.y)*step(aM,3.3)*.32+step(3.5,aM)*.32; }   // 车身抬高，把轮子让出来
  if (aM > 5.5 && aM < 6.9){                  // 人：同一阵风先到裙摆，再到发梢，最后是帽带
    bool hair = aM > 6.35 && aM < 6.45, tail = aM > 6.25 && aM < 6.35;
    float w = aM > 6.15 && aM < 6.25 ? smoothstep(1.,.26,p.y) : hair ? smoothstep(1.46,1.0,p.y)*.80 : tail ? smoothstep(1.56,1.32,p.y)*.8 : 0.;
    if (aM > 6.12 && aM < 6.15 && uShe.y > .001){          // 左臂两段关节：肩抬上臂，肘再折回来，手落在帽檐上
      const mat2 Y = mat2(.92106,.38942,-.38942,.92106); const vec3 S = vec3(-.140,1.308,0.), E = vec3(-.237,1.078,0.);
      float k = uShe.y, f = smoothstep(1.16,1.00,p.y), u = smoothstep(-.085,-.150,(Y*p.xz).x);
      p.xz = Y*p.xz; vN.xz = Y*vN.xz;                        // 先转回她自己的正面朝向
      mat2 A = rot(-2.12*k*f), B = rot(-1.354*k*max(u,f));
      p.xy = A*(p.xy-E.xy)*vec2(1.-.80*f*sin(3.1416*k),1.)+E.xy; vN.xy = A*vN.xy;
      p.z += f*(.18*sin(3.1416*k)-.045*k);                   // 抬手时小臂从身前绕上来
      p.xy = B*(p.xy-S.xy)+S.xy; vN.xy = B*vN.xy;
      p.xz = p.xz*Y; vN.xz = vN.xz*Y;
    }
    float turn = aM > 6.35 && aM < 6.45 ? smoothstep(1.26,1.52,aP.y) : aM > 6.25 && aM < 6.65 ? 1. : aM < 6.12 ? smoothstep(1.40,1.50,aP.y) : 0.;
    if (turn > 0.){ mat2 H = rot(-uShe.z*turn); vec2 c = vec2(.039,-.016); p.xz = H*(p.xz-c)+c; vN.xz = H*vN.xz; }
    float t = uTime*1.5-(hair ? .7 : tail ? 1.3 : 0.), g = uShe.x*(.80+.20*sin(uTime*2.3));
    p.x += w*g*((hair ? .20 : tail ? .12 : .085)+.022*sin(uTime*7.+p.y*9.+p.z*6.));      // 列车带起的风：发梢和帽带扬得高，裙摆只往一侧贴过去
    p.y += w*g*(hair ? .16 : tail ? .12 : .045*smoothstep(-.1,.3,p.x))*(1.+.25*sin(uTime*5.+p.x*8.));
    p.x += w*(.030+.036*sin(t+p.y*3.2)+.012*sin(t*2.1+p.x*9.+p.z*7.+p.y*5.));
    p.y += w*(tail ? .030 : .010)*sin(t*1.3+p.x*9.);
    p.xz += uGirl;
  }
  if (aM > 7.5 && aM < 8.5){                  // 海鸥：aP.x 的整十位是编号；aN.x 是翅尖权重（带左右号）
    int gi = int(aP.x/10.+.5)-1; vec4 g = uGull[gi*2], g2 = uGull[gi*2+1]; p.x -= float(gi+1)*10.;
    // 外翼比内翼慢一拍，下扑快、上抬慢，身子随下扑微微上顶；滑翔时翼腕抬起、翼尖微垂
    float s = abs(aN.x), tip = max(s-.42,0.), q = g2.y, ph = q-.4*sin(q), glide = g2.z, amp = .27*(1.-glide*.94);
    p.y += amp*(sin(ph)*(s-.12)+sin(ph-1.1)*1.1*tip-.10*sin(ph))+glide*(.20*s-.42*tip)+(1.-glide)*.05*s;
    p.xy = rot(g2.x)*p.xy; p.yz = rot(-g2.w)*p.yz;        // 转弯侧倾，爬升抬头
    float C = cos(g.w), N = sin(g.w); p.xz = vec2(p.x*C+p.z*N, p.z*C-p.x*N);
    p.y -= p.z*.28;                                       // 整体朝镜头略倾，才看得见翼面
    p = p*smoothstep(190.,150.,g.z)+g.xyz;                // 飞到天边渐渐缩没；190 就是 scene/actors.js 的 FAR
  }
  if (aM > 8.55 && aM < 8.95){                // 电线上的小鸟
    int i = int(aP.x/10.+.5)-1; vec4 w = uPerch[i], q = uPose[i], t = uTilt[i];
    p.x -= float(i+1)*10.; float open = clamp(q.x,0.,1.), spread = q.x > 1. ? 2.-q.x : open, a = -.78*open, C = cos(a), S = sin(a);   // q.x 超过 1：腿收着、翅膀合拢
    bool leg = aM > 8.85, wing = aM > 8.75 && !leg; vec3 k = wing ? vec3(0,1,0) : aN; vL = aN;
    if (aM > 8.55 && aM < 8.65){ float r = -t.z*smoothstep(-.05,-.11,p.x); mat2 R = rot(r); p.xy = R*(p.xy-vec2(-.06,.03))+vec2(-.06,.03); k.xy = R*k.xy; }   // 尾巴翘起
    if (aM > 8.65 && aM < 8.75){                         // 头：先点头，再左右转
      mat2 N = rot(-t.w); p.xy = N*(p.xy-vec2(.045,.13))+vec2(.045,.13); k.xy = N*k.xy;
      float c = cos(q.w), s = sin(q.w); p.x -= .045; p.xz = mat2(c,s,-s,c)*p.xz; p.x += .045; k.xz = mat2(c,s,-s,c)*k.xz; }
    if (leg) p = mix(p,vec3(-.01,.055,p.z),open);          // 飞起来腿就收进腹下
    else {
      p.y += min(q.x,0.)*.030;                             // 下蹲时身子沉一点，爪子不离线
      p.xy = mat2(C,S,-S,C)*(p.xy-vec2(0,.085))+vec2(0,.085); k.xy = mat2(C,S,-S,C)*k.xy;
      if (wing){                                           // 翅膀抬到高处时屈起、往后收，扑下时再展开
        float r = abs(aN.z), f = q.y*(.6+1.8*r), m = 1.-.32*smoothstep(.25,1.1,f);
        p = mix(p,vec3(aN.x+.02-.35*r*(1.-m),.112+r*m*sin(f),aN.z*m*cos(f)),spread); }
    }
    mat2 P = rot(t.x); p.xy = P*p.xy; k.xy = P*k.xy;      // 整只鸟俯仰，以爪心为轴
    mat2 B = rot(-t.y); p.zy = B*(p.zy-vec2(0,.085))+vec2(0,.085); k.zy = B*k.zy;   // 侧倾
    C = cos(w.w); S = sin(w.w); p.xz = mat2(C,S,-S,C)*p.xz; k.xz = mat2(C,S,-S,C)*k.xz;
    p = p*q.z+w.xyz; vN = k;
  }
  if (aM > 9. && fract(aM) > .1){             // 停鸟那一跨：从拨点到两端杆子三角形分布，衰减着上下振，与 WireSway.at 同式
    int w = fract(aM) > .4 ? 1 : 0; float t = (aP.z-(w == 1 ? 9.2 : 9.01))/24.;
    for (int k = 0; k < 4; k++){ vec4 s = uSway[w*4+k]; float e = uTime-s.y; if (e > 0. && e < 2.5) p.y -= s.z*min(t/s.x,(1.-t)/(1.-s.x))*sin(e*25.)*exp(-e*2.5); }
  }
  vP = p;
  gl_Position = proj(p);
  if (aM > 4.36 && aM < 4.44) gl_Position.z = .9999*gl_Position.w;   // 光束压到最远，只落在没有网格的天空上，不会盖掉电线杆
  if (aM > 9.){ // 电线：沿屏幕方向展开，远处也至少保持约一像素
    vec4 b = proj(p+normalize(aN)*.1); vec4 a = gl_Position;
    vec2 d = normalize((b.xy/b.w-a.xy/a.w)*uRes+1e-6);
    float w = max(1.1*max(uRes.y/sqrt(2.9e6/uAspect),.7), .015*length(aN)/(a.w*uF)*uRes.y);   // aN 的长度就是线的粗细
    vL = vec3((w*.5+1.)*sign(aM-11.), w*.5, 0.);         // 到线心的距离与半宽，单位是像素；两侧各多留一像素给边缘淡出
    gl_Position.xy += vec2(-d.y,d.x)*vL.x*2./uRes*a.w;
    vN = vec3(0,1,0);
  }
}`;

const meshF = HEAD + NOISE2 + SHADE + `
in vec3 vP,vN,vL; flat in float vM; out vec4 o;
uniform vec3 uCam,uL,uLCol,uAmbHi,uAmbLo,uFog,uC2; uniform float uLamp,uFlip,uTrainX,uDusk,uNoon,uFlow; uniform sampler2D uSign;
float nz(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
bool is(float m){ return abs(vM-m) < .04; }
// 圆角矩形，返回抗锯齿覆盖率；gw 是当前像素对应的世界尺寸
float rr(vec2 p, vec2 c, vec2 b, float r, float gw){
  vec2 q = abs(p-c)-b+r; return smoothstep(gw,-gw,length(max(q,0.))+min(max(q.x,q.y),0.)-r);
}
const vec3 CREAM = vec3(1.0,.86,.60), RED = vec3(.86,.12,.045), STEEL = vec3(.50,.52,.54);

// 车厢内：暖光、行李架、座椅背和零星的乘客剪影，随视线略有视差
vec3 cabin(float x, float y, vec3 v){
  float px = x - v.x/max(abs(v.z),.2)*.9;
  vec3 c = mix(vec3(1.35,.80,.36),vec3(1.75,1.28,.78),smoothstep(2.2,3.2,y));
  c *= 1.-.45*smoothstep(.03,.0,abs(y-2.98));
  float id = floor(px/.82), fx = fract(px/.82)-.5;
  c *= 1.-.55*smoothstep(.40,.34,abs(fx))*smoothstep(2.42,2.36,y);
  if (h21(vec2(id,7.)) > .62) c *= 1.-.80*smoothstep(.15,.10,length(vec2(fx*.82,(y-2.50)*.85)));
  return c;
}
void main(){
  if (vP.y < (is(5.) ? -.055+.075*nz(vec2(vP.x*4.5,2.)) : -.07)) discard;   // 路基的水线高高低低，不是一条直线
  if (is(4.4)){                                            // 前照灯的光束：alpha 为 0，合成时就是加光
    float q = vL.x-40.7, d = vL.y-1.66, a = max(q,0.), w = .13+.085*a;
    float b = exp(-a*.20)*exp(-d*d/(w*w))*smoothstep(-.02,.25,q)*.52+.38*exp(-length(vec2(q,d))*2.6);
    b *= smoothstep(56.,50.,vL.x)*smoothstep(1.9,1.2,abs(d))*smoothstep(39.,39.8,vL.x);
    o = vec4(vec3(1.5,1.18,.76)*b*uLamp,0.); return;
  }
  vec3 n = normalize(vN), v = normalize(uCam*vec3(1.,uFlip,1.)-vP);
  float gw = length(fwidth(vP))*.6, gloss = 0., pane = 0., seen = 0., occ = 1.;   // seen：逆光时车窗里透得过光的地方；occ：檐下、车底吃不到光
  vec3 alb = vec3(.20,.20,.235), glow = vec3(0); float em = 0.;
  if (vM > 9.) alb = vec3(.035);
  else if (vM > 8.55){                                  // 小鸟：背褐腹浅，翅膀的法线由屏幕导数取
    if (is(8.8)){ n = normalize(cross(dFdx(vP),dFdy(vP))); if (dot(n,v) < 0.) n = -n; }
    alb = is(8.6) ? mix(vec3(.17,.135,.12),vec3(.50,.46,.42),smoothstep(.05,.65,dot(vL,vec3(.75,-.66,0)))) : is(8.7) ? vec3(.15,.11,.10) : is(8.8) ? vec3(.115,.095,.09) : vec3(.09,.07,.065);
  }
  else if (vM > 7.5){                                   // 海鸥：翼尖深色，背面浅灰
    n = normalize(cross(dFdx(vP),dFdy(vP))); if (dot(n,v) < 0.) n = -n;
    alb = mix(vec3(.94),vec3(.045),smoothstep(.74,.84,abs(vN.x))); n = normalize(n+vec3(0,.8,0)); }
  else if (vM > 5.5){
    if (dot(n,v) < 0.) n = -n;                             // 裙摆与帽檐都是单层，取朝向镜头的一面
    alb = vM < 6.15 ? vec3(.69,.51,.42) : vM < 6.25 ? vec3(.84,.83,.80) : vM < 6.35 ? vec3(.075,.095,.17) : vM < 6.45 ? vec3(.026,.027,.045)
        : vM < 6.55 ? vec3(.72,.60,.42) : vM < 6.65 ? vec3(.075,.095,.17) : vec3(.34,.24,.17);
    if (is(6.2)) alb *= (.58+.42*smoothstep(.25,1.,dot(n,v)))*(1.-.45*smoothstep(.66,.77,vL.y)*step(vL.y,.775));   // 褶子侧过去的面暗一些，逆光里也分得出布的起伏；荷叶边底下压一道影
  }
  else if (is(5.)){                                        // 道砟：视线很平，石子沿进深方向拉长一倍多、横向按视角排，看上去才是圆的
    vec2 q = vec2(vP.x/vP.z*500., vP.z*4.6); float fine = smoothstep(.085,.040,abs(dFdx(vP.x))), id = h21(floor(q*.9+3.));
    float lump = nz(q)-nz(q+vec2(-.45,.55)), grit = nz(q*2.1+7.)-.5;
    alb = mix(vec3(.150,.138,.135), vec3(.190,.155,.128), nz(vec2(vP.x*.9,vP.z*1.7)));      // 灰石里掺着染了锈的褐石
    alb *= 1.+fine*(lump*1.5+grit*.55+.75*smoothstep(.90,.97,id));                          // 偶尔一颗浅色的
    alb *= mix(.45,1.,smoothstep(-.02,.07,vP.y+.05*nz(vec2(vP.x*2.3,1.))));                 // 水线以上一截是湿的
  }
  else if (is(5.1)) alb = vec3(.13,.095,.075);             // 枕木
  else if (is(5.2)){ alb = vec3(.36,.27,.23); gloss = .6; } // 钢轨
  else if (is(2.)){                                        // 车体，参照国铁 KiHa 40
    float y = vL.y, cx = mod(vL.x,20.6);
    alb = mix(RED,CREAM,smoothstep(-gw,gw,y-2.02)*smoothstep(gw,-gw,y-3.30)); gloss = .22;
    float seam = 0., frame = 0., glass = 0.;
    if (abs(n.z) > .5){
      for (int k = 0; k < 2; k++){                         // 两扇客门，带竖窗
        float dx = cx-(k == 0 ? 3.05 : 16.95);
        seam = max(seam, rr(vec2(dx,y),vec2(0.,2.13),vec2(.54,.98),.04,gw)-rr(vec2(dx,y),vec2(0.,2.13),vec2(.505,.945),.04,gw));
        seam = max(seam, smoothstep(gw+.012,.0,abs(dx))*step(1.2,y)*step(y,3.08)*.7);
        frame = max(frame, rr(vec2(abs(dx),y),vec2(.26,2.60),vec2(.18,.36),.06,gw));
        glass = max(glass, rr(vec2(abs(dx),y),vec2(.26,2.60),vec2(.145,.325),.05,gw));
      }
      float wx = (cx-4.35)/1.42, id = floor(wx);           // 成排的上下两段窗
      if (id >= 0. && id < 8.){
        vec2 q = vec2((fract(wx)-.5)*1.42,y);
        frame = max(frame, rr(q,vec2(0.,2.60),vec2(.59,.45),.07,gw));
        glass = max(glass, max(rr(q,vec2(0.,2.83),vec2(.545,.185),.04,gw),rr(q,vec2(0.,2.385),vec2(.545,.19),.04,gw)));
      }
      float cab = min(abs(cx-.85),abs(cx-19.15));          // 司机室侧窗
      frame = max(frame, rr(vec2(cab,y),vec2(0.,2.66),vec2(.36,.36),.05,gw));
      glass = max(glass, rr(vec2(cab,y),vec2(0.,2.66),vec2(.315,.315),.04,gw));
      alb = mix(alb, vec3(.88), rr(vec2(cx,y),vec2(10.,1.72),vec2(.40,.085),.01,gw)*.85);  // 车身中部的方向牌
      alb *= 1.-.35*smoothstep(.014+gw,0.,abs(y-1.36));
    } else {                                               // 车头：两扇前窗、贯通门
      float z = vL.z-45.4;
      alb = mix(RED,CREAM,smoothstep(-gw,gw,y-2.02)*smoothstep(gw,-gw,y-3.18));
      seam = rr(vec2(z,y),vec2(0.,2.16),vec2(.40,1.02),.04,gw)-rr(vec2(z,y),vec2(0.,2.16),vec2(.365,.985),.04,gw);
      frame = max(rr(vec2(abs(z),y),vec2(.88,2.72),vec2(.40,.34),.07,gw),rr(vec2(z,y),vec2(0.,2.72),vec2(.24,.34),.05,gw));
      glass = max(rr(vec2(abs(z),y),vec2(.88,2.72),vec2(.36,.30),.06,gw),rr(vec2(z,y),vec2(0.,2.72),vec2(.20,.30),.04,gw));
      float sg = rr(vec2(z,y),vec2(0.,3.40),vec2(.46,.11),.02,gw); alb = mix(alb,vec3(.9),sg); glow += vec3(1.5,1.4,1.2)*sg*uLamp;
    }
    alb = mix(alb,alb*.28,seam); alb = mix(alb,STEEL*1.15,frame);
    alb = mix(alb,vec3(.035,.05,.07),glass); gloss = mix(gloss,1.,glass);
    alb *= mix(.72,1.,smoothstep(1.05,1.65,y+.25*nz(vec2(cx*3.,y*2.))));   // 裙部积灰
    float drip = smoothstep(.55,.85,nz(vec2(cx*7.,y*.35)))*(smoothstep(2.2,1.8,y)*smoothstep(1.3,1.7,y)+smoothstep(3.0,3.3,y)*.7);
    alb *= 1.-.16*drip*(1.-glass);                         // 窗下和雨檐下垂着的雨渍
    alb *= .96+.06*nz(vec2(cx*.8,y*.6));
    if (abs(n.z) > .5) alb *= mix(.88,1.05,smoothstep(1.3,3.1,y));   // 侧墙上亮下暗：上半截映着天，下半截吃不到光
    vec3 inside = cabin(cx,y,v);
    if (abs(n.x) > .5 && vL.x > 19. && vL.x < 21.5){ alb *= .22; glow *= 0.; gloss = 0.; glass = 0.; }   // 两车之间照不到光
    pane = glass; seen = smoothstep(.35,1.3,inside.r);
    if (abs(n.z) > .5){                                    // 侧墙不是一块平板：下摆往里收，上沿往车顶弯，雨檐在下面压一道影
      occ = 1.-.40*smoothstep(2.98,3.19,y)*step(y,3.20)*(1.-.5*glass);
      n = normalize(n+vec3(0.,.50*smoothstep(2.75,3.20,y)-.22*smoothstep(1.70,1.10,y),0.)*(1.-glass));
    }
    glow += inside*glass*uLamp; alb = mix(alb,inside*.10+.04,glass*.5*(1.-uLamp));
  }
  else if (is(2.5)){ alb = vec3(.30,.31,.33)*(.85+.25*nz(vL.xz*vec2(1.5,6.))); alb *= 1.-.3*smoothstep(.03,0.,abs(fract(vL.x/2.5)-.5)*2.5-.0); gloss = .2;
    alb = mix(alb, vec3(.20,.17,.15), .45*smoothstep(.5,.8,nz(vec2(vL.x*.9,vL.z*3.)))*smoothstep(3.6,4.1,vL.y));   // 车顶排烟熏出的一片片黑
    alb *= 1.-.20*smoothstep(.6,.9,nz(vec2(vL.x*6.,vL.y*1.5))); }
  else if (is(3.)) alb = vec3(.075,.075,.085);
  else if (is(3.2)){ alb = vec3(.30,.28,.27); gloss = .5; }
  else if (is(3.4)){                                       // 车轮：磨亮的踏面、暗锈色辐板，随车速转动
    float cx = mod(vL.x,20.6), k = cx < 10. ? 3. : 17.; vec2 q = vec2(abs(cx-k-1.05) < .7 ? cx-k-1.05 : cx-k+1.05, vL.y-.94);
    float r = length(q), a = atan(q.y,q.x)+uTrainX/.52;
    alb = vec3(.040,.036,.038);                            // 深色实心轮，只在踏面和轮心留一点钢色
    alb = mix(alb, vec3(.30,.29,.29), smoothstep(.435-gw,.435+gw,r)*smoothstep(.50+gw,.50-gw,r)*.75);
    alb = mix(alb, vec3(.26,.25,.24), smoothstep(.11+gw,.11-gw,r));
    alb = mix(alb, vec3(.085,.075,.07), smoothstep(.20,.36,r)*smoothstep(.43,.38,r)*(.6+.4*nz(vec2(a*2.,r*9.))));   // 辐板外圈一层锈
    alb = mix(alb, vec3(.22,.20,.19), smoothstep(.035+gw,.035-gw,length(vec2(abs(fract(a/1.0472+.5)-.5)*1.0472*r,r-.26))));   // 六个螺栓，看得出在转
    n = vec3(0,0,-1);
  }
  else if (is(4.)){ alb = vec3(.9); glow = vec3(8.5,7.0,4.8)*(.13+.87*uLamp); }
  else if (is(4.1)){ alb = vec3(.30,.02,.02); gloss = .6; }  // 熄着的尾灯
  else if (is(4.3)){ alb = vec3(.50,.51,.50); gloss = .9; }  // 熄着的前照灯
  else if (is(4.2)){ alb = vec3(.5,.02,.02); glow = vec3(4.2,.18,.10)*(.2+.8*uLamp); }
  else if (abs(vM-1.65) < .02){                                        // 绕杆广告：褪色的底色，几行看不清的白字
    float a = atan(n.x,n.z), u = fract((a-atan(uCam.x-vP.x,-vP.z))/6.2832+.5), y = vP.y, id = floor((vP.z-9.)/24.+.5);
    vec3 bg = mod(id,3.) < 1. ? vec3(.10,.32,.24) : mod(id,3.) < 2. ? vec3(.62,.50,.12) : vec3(.08,.20,.42);
    alb = bg; float fc = smoothstep(.26,.20,abs(u-.5));        // 字只印在朝镜头的一面
    vec2 q = vec2((.5-u)*6.2832*.17/.34+.5, (3.32-y)/.90);      // 牌面展开约 .34 × .90 米，字见 scene/signs.js
    float ink = textureLod(uSign, vec2((clamp(q.x,.01,.99)+mod(id,3.))/3.,q.y), log2(max(gw*900.,1.))).r;
    ink *= .80+.20*nz(vec2(a*30.,y*40.));                       // 漆面磨花了
    alb = mix(alb, vec3(.88,.87,.82), ink*fc);
    alb = mix(alb, vec3(.80), step(abs(y-2.46),.03)+step(abs(y-3.28),.03));
    alb *= .80+.25*nz(vec2(a*4.,y*3.)); gloss = .15;
  }
  else if (is(1.)){                                        // 离心混凝土杆：细腻、略带雨痕
    float a = abs(n.y) > .5 ? 0. : atan(n.x,n.z);
    vec2 g = vec2(a*.15, vP.y);                            // 杆面展开成米
    float fine = smoothstep(.022,.006,gw), k = round((vP.z-9.2)/24.);
    alb = vec3(.34,.335,.325)*(.80+.34*nz(vec2(g.x*11.+k*7.,g.y*2.6)));                  // 深浅不匀的水泥
    alb *= 1.+fine*(.22*(nz(g*70.)-.5)+.14*(nz(g*23.)-.5));                              // 砂粒
    alb *= 1.-fine*.16*smoothstep(.78,.95,nz(g*vec2(48.,60.)+9.));                                // 气孔
    float run = smoothstep(.52,.86,nz(vec2(g.x*30.+k*5.,g.y*.30)));                       // 雨水从横担、抱箍底下淌下来，越往下越淡
    alb *= 1.-run*(.16+.34*max(exp(-max(7.98-g.y,0.)*.9)*step(g.y,7.98), exp(-max(6.62-g.y,0.)*.8)*step(g.y,6.62)));
    alb *= mix(.50,1.,smoothstep(.02,.50,vP.y+.12*nz(vec2(a*4.,1.))));   // 水线以上一截是湿的
    float rust = smoothstep(.72,.95,nz(vec2(a*16.,vP.y*.5)))*smoothstep(4.,7.8,vP.y);   // 镀锌件淌下来的锈
    alb = mix(alb, vec3(.34,.22,.14), rust*.55);
    gloss = .25*(1.-smoothstep(.0,.45,vP.y));
  }
  else if (is(1.1)){ alb = STEEL*(.78+.3*nz(vP.xy*9.)); gloss = .35; }     // 镀锌件
  else if (is(1.2)){ alb = vec3(.82,.83,.84); gloss = .9; }                // 瓷瓶
  else if (is(1.3)){ alb = vec3(.46,.48,.49); alb *= 1.-.25*smoothstep(.6,.95,nz(vec2(atan(n.x,n.z)*5.,vP.y*1.2))); gloss = .3;
    alb = mix(alb, vec3(.32,.21,.13), .5*smoothstep(.70,.95,nz(vec2(atan(n.x,n.z)*12.,vP.y*.8))));   // 桶身的锈道
  }
  else if (is(1.4)){ alb = vec3(.85); glow = vec3(3.0,3.3,3.0)*uLamp; }    // 路灯
  else if (is(1.5)){                                        // 黄黑防撞护套，旧了
    float a = atan(n.x,n.z), s = fract((vP.y*2.1+a*.32)), aa = fwidth(vP.y)*3.;
    alb = mix(vec3(.035,.035,.04),vec3(.70,.47,.06),smoothstep(.5-aa,.5+aa,s)*smoothstep(1.,1.-aa,s));
    alb = mix(alb,vec3(.30),.22+.30*nz(vec2(a*5.,vP.y*6.)));
  }
  else if (is(1.6)) alb = vec3(.04,.04,.045);
  float nl = max(dot(n,uL),0.), rim = pow(1.-max(dot(n,v),0.),3.);
  vec3 amb = mix(uAmbLo,uAmbHi,n.y*.5+.5)*.95;
  if (is(2.)) amb = mix(amb, dot(amb,vec3(.33))*vec3(1.14,1.07,.96), .62*(1.-uLamp));   // 白天的环境光太蓝，会把奶油色和朱红洗灰
  if (vM > .9 && vM < 1.7){ amb *= mix(vec3(1), vec3(.28,.30,.42), uDusk); alb *= 1.-.35*uDusk; }   // 黄昏的电杆压成近剪影，反衬天光
  float back = clamp(uL.z*1.6,0.,1.)*(1.-uLamp);           // 太阳在车后：侧面照不到直射光，靠地平线和水面映上来的暖光显色
  if (is(2.)) amb = (amb+uFog*.44*back*(1.-.4*n.y))*occ;
  bool hard = vM > .9 && vM < 4.5;                         // 电杆和列车：明暗交界收紧，暗面偏冷，受光边缘一道亮线
  if (hard){
    float day = (1.-uLamp)*(1.-uDusk);
    nl = mix(nl, smoothstep(-.02,.30,dot(n,uL)), .55);
    amb *= mix(vec3(1), vec3(.84,.93,1.12)*(vM < 1.7 ? .80 : .92), day*(1.-nl));
  }
  if (is(1.) || is(1.65)){                                 // 横担和变压器投在杆身上的影子：朝光走，看会不会碰到它们
    float k = round((vP.z-9.2)/24.), sh = 0.; vec2 q = vP.xz-vec2(6.7-k*4.7,9.2+k*24.);
    float s = (-.19-q.y)/min(uL.z,-.02), y = vP.y+uL.y*s, x = q.x+uL.x*s;
    if (uL.z < -.02 && s > 0.) for (int i = 0; i < 2; i++){
      float d = abs(y-(i == 0 ? 8.04 : 6.68)), w = i == 0 ? 1.18 : .86;
      sh = max(sh, smoothstep(.075,.045,d)*step(abs(x),w));
    }
    if (mod(k,2.) < .5){
      vec2 l = uL.xz/max(length(uL.xz),.05), e = vec2(-.52,-.06)-q; float t = dot(e,l), h = vP.y+uL.y*t/max(length(uL.xz),.05);
      sh = max(sh, smoothstep(.31,.27,abs(e.x*l.y-e.y*l.x))*step(0.,t)*smoothstep(5.16,5.22,h)*smoothstep(6.16,6.10,h));
    }
    nl *= 1.-.88*sh;
  }
  vec3 c = alb*(amb+uLCol*nl*.85);
  if (hard) c += uLCol*alb*step(.001,nl)*pow(1.-max(dot(n,v),0.),2.5)*smoothstep(.0,.3,dot(n,uL))*.9;
  bool her = vM > 5.5 && vM < 6.9, cloth = is(6.2) || is(6.5);
  if (her) c = alb*(mix(mix(uAmbLo,uAmbHi,n.y*.5+.5)*.95,mix(uFog,vec3(dot(uFog,vec3(.33))),.65),.32)+uLCol*(nl*.75+(cloth ? .30 : .08)*max(dot(-n,uL),0.)));   // 多吃一点地平线的颜色；棉布与草编会透光
  c += uLCol*rim*pow(max(dot(-v,uL),0.),3.)*(is(6.4) ? .18 : .5) + uC2*rim*.10;
  // 简单的天空反射与高光：玻璃、瓷、钢各有光泽
  vec3 r = reflect(-v,n); float fr = gloss*(.10+.90*pow(1.-max(dot(n,v),0.),4.));
  c = mix(c, mix(uFog,uC2,smoothstep(0.,.55,r.y)), clamp(fr,0.,.8));
  if (pane > 0.){                                          // 白天的车窗映着天：上浅下深，云影固定在天上，车一动就从一扇扇窗上滑过去
    float y = vL.y, k = nz(vec2(vP.x*.30+y*.22,y*.55+2.)), w = smoothstep(.46,.66,k+.10*nz(vec2(vP.x*1.1,y*2.2)));
    vec3 g = mix(uC2*.22, mix(uC2,uFog,.35)*.50, smoothstep(1.95,3.15,y)); g = mix(g, uFog*.80, w*.50);
    g = mix(g, uFog*.85, back*.60*seen);                   // 逆光时隔着车厢看得见对面窗外的天
    c = mix(c, g, pane*.78*(1.-uLamp));
  }
  c += uLCol*gloss*pow(max(dot(r,uL),0.),60.)*1.6;
  if (vM > .9 && vM < 1.7 || vM > 9.){                        // 路灯照亮自己这根杆
    float k = round((vP.z-9.2)/24.); vec3 lp = vec3(6.7-k*4.7-1.22,4.62,9.2+k*24.-.1), d = lp-vP; float l2 = dot(d,d);
    c += alb*vec3(.90,1.,.90)*uLamp*1.5*(1.-.75*uDusk)*(max(dot(n,d/sqrt(l2)),0.)*.85+.15)/(1.+l2*.9);
  }
  if (vM > 4.9 && vM < 5.3){                               // 前照灯在路基和钢轨上铺开的一小片光，车尾一点红
    float a = vP.x-uTrainX-40.7, b = uTrainX-vP.x, z = vP.z-45.4;
    c += (alb+.03)*uLamp*(vec3(5.2,4.1,2.6)*smoothstep(-.3,2.2,a)*exp(-max(a,0.)*.17)+vec3(.9,.05,.03)*smoothstep(-.2,.6,b)*exp(-max(b,0.)*.7))*exp(-z*z*.22);
  }
  if (vM > 4.9 && vM < 5.3) c *= 1.-.60*smoothstep(-.6,1.,vP.x-uTrainX)*smoothstep(41.2,39.6,vP.x-uTrainX)*smoothstep(2.3,1.2,abs(vP.z-45.4));   // 车底下的路基是暗的
  if (uNoon > .002 && vM < 7.5) c *= 1.-uNoon*cloudShade(vP.xz,uFlow)*vec3(.40,.33,.20);   // 云影扫过水面时，水上的东西一起暗下去
  if (vM > 9.) c = mix(c, mix(uAmbLo*.35, uLCol*.12, .25), .8);
  float f = 1.-exp(-max(vP.z-14.,0.)*(vM > 1.7 && vM < 4.5 ? .0030 : .0042));
  if (her) c += vec3(.10,.15,.26)*uLamp*alb*(.35+1.3*rim)*smoothstep(.5,.05,max(uLCol.r,uLCol.g));   // 夜里留一圈星光，不至于没入列车
  if (is(3.) || is(3.4)) f *= .25;                         // 走行部保持深色剪影，不被雾色洗淡
  if (her) f = .10;                                        // 空气透视给得比实际距离重，深色才不会从景里跳出来
  c = mix(c, uFog, f)+glow*(1.-f*.5);
  o = vec4(c,1.); if (vM > 9.) o *= clamp(vL.y+.5-abs(vL.x),0.,1.)*(uFlip < 0. ? .30 : 1.);   // 电线太细，水波一推就成折线，倒影里只留一点影子
}`;

Object.assign(SHADERS, { meshV, meshF });
})();
