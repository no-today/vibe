// 云后面和云前面的天空：渐变、太阳、星空、银河、彗星、彩虹、花火，以及远山和山脚的灯火。
(() => {
const { HEAD, VIEW, NOISE2 } = GLSL;

// 银河：在自己的坐标里烘一张，x 覆盖 ±3、y 覆盖 ±.6
const bakeMilk = HEAD + NOISE2 + `
in vec2 vUv; out vec4 o;
void main(){
    vec2 mw = (vUv-.5)*vec2(6.,1.2);
    float wob = fbm(mw*2.2+3.)-.5, band = exp(-pow((mw.y+wob*.22)/.19,2.));
    float core = exp(-pow((mw.y+wob*.22)/.075,2.));
    float cl = fbm(mw*6.+11.);
    // 尘埃顺着银河拉长，再被星云扰动；中央还有一条大暗隙
    float dn = fbm(mw*vec2(5.,12.)+vec2(wob*3.,wob*2.+cl*1.5));
    float rift = exp(-pow((mw.y+wob*.30+(cl-.5)*.10-.012)/.034,2.));
    float dust = smoothstep(.40,.64,dn)*.75 + rift*smoothstep(.28,.50,dn)*.85;
    float knot = smoothstep(.30,.72,cl);
    vec3 milk = vec3(.15,.27,.60)*band*(.22+knot*.95) + vec3(.66,.42,.60)*core*(.12+knot*1.0);
    milk *= exp(-dust*vec3(1.7,2.0,2.3));          // 尘埃吃蓝光更多，暗带边缘微微偏暖
    o = vec4(milk, band*(1.-min(dust,1.)));
}`;

const sky = HEAD + VIEW + NOISE2 + `
in vec2 vUv; out vec4 o;
uniform sampler2D uClouds, uMilk;
uniform vec3 uC0, uC1, uC2, uC3, uS, uSunCol, uLCol, uRidge;
uniform float uTime, uHour, uStars, uComet, uSunVis, uCity, uFlow, uDay, uNoon, uDusk;
uniform vec4 uMet[6], uFw[4], uPlane;
uniform vec3 uRain;                              // 太阳雨：x 雨势，y 彩虹，z 雨幕的方位

// 彩虹：t 从内缘 0 到外缘 1，紫在里、红在外；各色都是柔和的峰，彼此化开
vec3 spectrum(float t){
  vec3 c = vec3(exp(-pow((t-.80)/.25,2.))*1.22+.34*exp(-pow((t-.10)/.12,2.)), exp(-pow((t-.54)/.21,2.)), exp(-pow((t-.25)/.19,2.)));
  return c*smoothstep(0.,.16,t)*smoothstep(1.,.84,t);
}
vec3 grad(float e){
  vec3 c = mix(uC0, uC1, smoothstep(0., .17, e));
  c = mix(c, uC2, smoothstep(.07, .40, e));
  return mix(c, uC3, smoothstep(.26, .74, e));
}
// 远处夏祭的花火：xy 是绽开的位置，z 是点火时间，w 是种子
vec3 firework(vec2 pl, vec4 fw, float px){
  float age = uTime-fw.z, R = uF*(.080+.046*fract(fw.w*7.3));
  vec2 q = pl-fw.xy;
  if (age < 0. || age > 4.2) return vec3(0);
  if (age < 1.1){                                // 升空：越高越慢
    if (abs(q.x) > R*.2 || q.y > R*.2) return vec3(0);
    float k = age/1.1, y = fw.y*(1.-(1.-k)*(1.-k)), v = pl.y-y, x = q.x-sin(pl.y*90.+fw.w)*px*.7;
    float w = px*1.1, tail = exp(min(v,0.)/(R*.30))*step(v,0.);
    return vec3(1.5,.95,.50)*(exp(-(x*x+v*v)/(w*w))*1.5+exp(-x*x/(w*w))*tail*.45)*smoothstep(1.,.8,k);
  }
  float a = age-1.1, d2 = dot(q,q);
  if (d2 > R*R*6.5) return vec3(0);
  vec3 gold = vec3(1.5,.92,.36), red = vec3(1.5,.40,.36), ice = vec3(.62,.95,1.4);
  float pick = fract(fw.w*3.7), kiku = step(.45,fract(fw.w*5.9));   // 菊拖长尾，牡丹只见光点
  vec3 A = pick < .5 ? gold : pick < .75 ? red : ice, B = pick < .25 ? ice : pick < .5 ? red : gold;
  float life = 1.7*exp(-a*a*.24)*smoothstep(3.1,1.9,a), b0 = max(a-mix(.12,.58,kiku)*exp(-a*.55),0.);
  // 火光映在周围的薄霭里
  vec3 c = A*(exp(-d2/(R*R)*1.25)-exp(-8.))*(.10*exp(-a*1.6)+.38*exp(-a*13.));
  if (d2 > R*R*1.9) return max(c,0.);
  float w = px*(1.0+.4*exp(-a*2.)), ext = 1.-exp(-a*2.7), ex0 = 1.-exp(-b0*2.7);
  for (int i = 0; i < 64; i++){
    float fi = float(i), h = h21(vec2(fi,fw.w)), core = step(44.,fi);
    float z = core > .5 ? 1.-(fi-43.5)*.1 : 1.-(fi+.5)/22., ph = fi*2.39996+fw.w*6.28;
    vec2 dir = vec2(cos(ph),sin(ph))*sqrt(max(1.-z*z,0.));
    dir = vec2(dir.x, dir.y*.94+z*.34)*R*(.93+.10*h)*mix(1.,.46,core);
    vec2 p1 = dir*ext-vec2(0.,R*.060*a*a), p0 = dir*ex0-vec2(0.,R*.060*b0*b0), s = p1-p0, e = q-p0;
    float k = clamp(dot(e,s)/max(dot(s,s),1e-9),0.,1.); e -= s*k;
    float tw = mix(1., step(.45,h21(vec2(fi+3.,floor(uTime*13.+h*9.))))*1.7, smoothstep(.9,1.7,a));
    c += mix(A,B,core)*exp(-dot(e,e)/(w*w))*(k*k*k*.9+k*.14)*tw*life*smoothstep(3.1-h*1.1,2.2-h*1.1,a);
  }
  return max(c,0.);
}
vec3 stars(vec2 p, float px, float rich){
  vec3 c = vec3(0);
  for (int k = 0; k < 3; k++){
    float fk = float(k), sc = 15. + fk*(22.+fk*13.);
    vec2 q = p*sc + fk*17.7, id = floor(q), f = fract(q)-.5;
    float r = h21(id), r2 = h21(id+9.1), r3 = h21(id+4.7);
    if (r > .34 + .16*fk + rich*.22) continue;
    // 星等按幂律分布：绝大多数是暗星，亮星屈指可数
    float m = .012/(fract(r*57.3)+.012), b = (.035+1.9*m)*(1.-.22*fk);
    vec2 off = (vec2(r2, r3)-.5)*mix(.84,.30,smoothstep(.05,.4,m));
    float size = px*sc*(.58+.75*sqrt(m)), d = length(f-off);
    float g = exp(-d*d/(size*size))*b*2.1;
    g += m*m*.0022/(d*d+.0022)*smoothstep(.34,.04,d);
    g *= 1. - (.12+.22*m)*(.5+.5*sin(uTime*(1.2+r2*2.6)+r*80.));
    c += g * mix(vec3(.62,.78,1.), vec3(1.,.82,.66), r3*r3);
  }
  return c;
}
// 山脊上的一排树：圆的是阔叶树，尖的是杉树；返回 0 到 1 的高度
float crowns(float x){
  float i = floor(x), u = abs(fract(x)-.5)*2., h = h21(vec2(i,3.)), cedar = step(.62,h21(vec2(i,8.)));
  return (.30+.70*h)*mix(sqrt(max(1.-u*u,0.)), max(1.-u*1.15,0.)*1.25, cedar);
}
void main(){
  vec2 ndc = vUv*2.-1., pl = toPlane(ndc);
  float px1 = 2.*uF/uRes.y;
  if (pl.y < -3.*px1){ o = vec4(0); return; }   // 地平线以下归水面，只多留几行给双线性取样
  vec3 rd = normalize(vec3(pl,1.));
  float e = max(rd.y, 0.), px = refPx();
  vec4 cl = crisp(uClouds, vUv); bool open_ = cl.a < .996;       // 厚云后面的星空和卷云不必算
  vec3 col = grad(e); float twinkle = 0.;     // twinkle：这个像素里有多少光来自星点

  // 清晨的水汽：日出前后最浓，七点散尽
  float dawn = smoothstep(28.3,29.1,uHour)*smoothstep(31.1,30.0,uHour);

  // 太阳周围的散射
  float c = max(dot(rd,uS),0.);
  float flat_ = exp(-e*5.5);
  col += uSunCol*uSunVis*(.34*pow(c,10.)*(.35+flat_) + .34*pow(c,70.)*(1.-.45*dawn) + .55*pow(c,700.)*(1.-.70*dawn) + .10*dawn*pow(c,5.));

  // 夜空随时间缓缓转动
  if (uStars > .002 && open_){
    float a = (uHour-21.)*.12; mat2 R = mat2(cos(a),sin(a),-sin(a),cos(a));
    vec2 sp = R*(pl-vec2(-.5,.55)-uTall*vec2(.12,.50));   // 竖屏把银河抬到云的上方
    float ext = smoothstep(.01,.30,e);
    vec2 mw = mat2(.80,.60,-.60,.80)*(sp+vec2(.36,-.12));
    vec4 mk = texture(uMilk, mw/vec2(6.,1.2)+.5); vec3 milk = mk.rgb;   // 银河的星云与尘埃不随时间变，开场时烘好
    // 分辨不出的细星尘：每格一粒小圆点，位置打散，放大看也不是方块
    vec2 gq = sp/px*.5, gi = floor(gq), gf = gq-gi-.5-(vec2(h21(gi+3.1),h21(gi+8.7))-.5)*.5;
    float grit = pow(h21(gi), 30.)*exp(-dot(gf,gf)*15.)*2.3*clamp(milk.b*.95-.05,0.,1.);
    vec3 st = uStars*ext*(stars(sp,px,mk.a)*.95 + grit*vec3(.6,.75,1.)*.8);
    col += uStars*ext*milk*.66 + st; twinkle = max(st.r,max(st.g,st.b));
  }

  // 天边的层云：几条又细又长的平云压在云塔背后，只衬出远近；头顶留给干净的渐变
  float low = smoothstep(.035,.075,pl.y)*smoothstep(.36,.15,pl.y);
  if (low > 0. && open_){
    vec2 sq = vec2(pl.x+uFlow*.0022, pl.y+(vn(vec2(pl.x*1.1+uFlow*.0022,2.))-.5)*.018);
    float band = vn(vec2(sq.x*1.15, sq.y*27.)+11.)*.70 + vn(vec2(sq.x*3.6, sq.y*64.)+5.)*.22 + vn(vec2(sq.x*13., sq.y*120.))*.08;
    float st = smoothstep(.54,.74,band)*low;
    vec3 lit = mix(uLCol, vec3(dot(uLCol,vec3(.34))), uDay*.75)*mix(vec3(1), vec3(.96,1.13,1.19), uDay)*(.80+.5*pow(c,5.)) + col*.30;
    col = mix(col, lit, st*mix(.50,.42,uDay)*(1.-.8*uStars));
  }

  // 太阳本体
  col += uSunCol*uSunVis*smoothstep(.99965,.99985,dot(rd,uS))*mix(9.,3.2,dawn);

  // 彗星
  if (uComet > .002){
    float sx = min(uAspect/1.7, 1.);
    vec2 head = vec2(.02+(uHour-19.)*.022, .625-(uHour-19.)*.012)*vec2(sx,uF/.62);
    vec2 ax = normalize(vec2(.95,.25+.25*(1.-sx))), q = pl-head;
    float u = dot(q,ax), v = dot(q,vec2(-ax.y,ax.x)), up = max(u,0.);
    float on = smoothstep(-.004,.004,u);
    float v1 = v-.05*up*up, w1 = .0022+.018*up;
    float ion = exp(-v1*v1/(w1*w1))*exp(-up*1.5);
    float v2 = v+.14*up*up+.012*up, w2 = .003+.062*up;
    float st = abs(v2) > 3.5*w2 ? 0. : .55+.75*vn(vec2(v2/w2*5.+3., up*2.));   // 尾巴之外不必算纹理
    float du = exp(-v2*v2/(w2*w2))*exp(-up*2.6)*st;
    float r2 = dot(q,q);
    vec3 cm = on*(vec3(.36,.82,1.35)*ion*1.15 + vec3(1.1,.42,.78)*du*.62);
    cm += vec3(.75,.95,1.2)*(.000046/(r2+.000009)+.00034/(r2+.0016)*exp(-r2*40.));
    col += cm*uComet;
  }

  // 流星：头部飞过，尾迹慢半拍熄灭
  for (int i = 0; i < 6; i++){
    float age = uTime-uMet[i].z; if (age < 0. || age > 1.6 || uStars < .05) continue;
    vec2 ax = vec2(cos(uMet[i].w),sin(uMet[i].w)), q = pl-uMet[i].xy;
    float run = .62*(1.-exp(-age*3.4)), u = dot(q,ax), v = dot(q,vec2(-ax.y,ax.x));
    float k = clamp(u/run,0.,1.), w = px*(.7+1.5*k);
    float line = exp(-v*v/(w*w))*step(0.,u)*step(u,run)*pow(k,2.5);
    float hd = .0000045/(dot(q-ax*run,q-ax*run)+.0000025);
    col += uStars*mix(vec3(.45,.75,1.2),vec3(1.3,1.2,1.),k)*(line*2.6+hd*1.6)*smoothstep(1.4,.25,age);
  }

  // 飞机云：越老越宽、越散
  if (uDay > .01){
    vec2 ax = normalize(vec2(.94,.34)), q = pl-uPlane.xy;
    float u = -dot(q,ax), v = dot(q,vec2(-ax.y,ax.x));
    if (u > -2.*px && abs(v) < .035*max(u,0.)+.004+5.*px){            // 只算尾迹附近
    float on = smoothstep(.006,.022,u)*exp(-u*1.15);
    float w = .0010+.0085*u, wb = (vn(vec2(u*26.,3.))-.5)*.006*u+(vn(vec2(u*80.,9.))-.5)*.003*u;
    float tr = exp(-pow((v-wb)/w,2.))*(.72+.4*vn(vec2(u*55.,v/w*1.5)));
    col = mix(col, uC1*.30+uLCol*.85, on*tr*uDay*.92);
    float body = exp(-pow(v/(px*1.1),2.))*smoothstep(-px,0.,u)*smoothstep(.0085,.0075,u);
    col = mix(col, vec3(1.1), body*uDay*.9);
    }
  }

  col = col*(1.-cl.a)+cl.rgb; twinkle *= 1.-cl.a;

  // 远山与山脚的灯火
  float az = pl.x; vec3 air = mix(uC0, mix(uC1,uC2,.45)*.86, .72*max(uDusk,dawn));   // 早晚的远山融进身后那片粉紫，而不是地平线的亮橙
  float top = 0., ridge[4];                      // top：三道山脊里最高的一道，灯火要用
  float leaf = smoothstep(.0016,.0008,px1);       // 像素太大时分不出树冠：细的淡出，粗的压低，免得山脊变成一排齿
  if (pl.y < .09) for (int k = 0; k < 3; k++){    // 山脊最高也到不了 .09
    float fk = float(k), wood = smoothstep(.25,.75,vn(vec2(az*11.+fk*4.,fk+20.))*.6+vn(vec2(az*37.+fk*9.,fk+40.))*.4);   // 林子有密有疏
    ridge[k] = (fbm(vec2(az*(2.2+fk*1.5)+fk*13.7, fk))-.28)*(.105-fk*.026)+.006;
    ridge[k] += (crowns(az*(170.-fk*25.)+fk*7.)*.0013*(.4+.6*leaf)+crowns(az*(390.-fk*60.)+fk*5.)*.0009*leaf)*(.15+1.05*wood)*(.30+.42*fk);   // 越近的山，树看得越清楚
    top = max(top, ridge[k]);
  }
  ridge[3] = 0.;
  for (int k = 0; k < 3 && pl.y < .09; k++){
    float fk = float(k), rh = ridge[k];
    float m = smoothstep(px1, -px1, pl.y-rh);
    if (m <= 0.) continue;
    float y = max(pl.y,0.), dp = max(rh-y,0.);
    // 山脊往下分叉成支脉，比较左右两点的高低得到受光面与背光面
    vec2 sp = vec2(az*(46.+fk*16.)+fk*9., dp*88.); sp.x += (vn(sp*.5)-.5)*1.3 + (vn(vec2(az*13.,fk))-.5)*dp*80.;
    float shade = uNoon*smoothstep(.46,.66,vn(vec2(az*3.4+fk*2.3-uFlow*.012,fk*5.+y*9.)));   // 云影爬过山坡
    float sh = (vn(sp)-vn(sp+vec2(.42,.12)))*1.5 + (vn(sp*2.3)-vn(sp*2.3+vec2(.45,.12)))*.8;
    sh *= clamp((az-uS.x)*5., -1., 1.);          // 太阳正下方是纯逆光，不分左右坡
    // 山坡上的林子：一团团树冠左上亮、右下暗；人工杉林是一块块更深的斑
    vec2 tq = vec2(az*(250.-fk*40.)+fk*3., y*(330.-fk*50.)); tq.x += .5*step(.5,fract(tq.y*.5));   // 隔行错开，免得连成斜纹
    float leaves = ((vn(tq)-vn(tq+vec2(-.15,.60)))+(vn(tq.yx*1.7+9.)-.5)*.5)*leaf*(.45+.55*uDay);
    float grove = smoothstep(.50,.60,vn(vec2(az*19.+fk*6.,dp*85.+az*7.)))*smoothstep(0.,.004,dp);
    float far = (.62-fk*.23)*(1.-.34*uNoon);     // 白天空气通透，远山留住自己的蓝
    vec3 rc = mix(uRidge, air, far);
    rc *= 1. + clamp(sh,-.7,.7)*(1.-far)*(.12+.26*uDay);
    rc *= 1. + (leaves*.34-grove*.20)*(1.-far)*(.55+.45*uDay);
    rc *= 1.-shade*vec3(.30,.24,.14);
    rc = mix(rc, air, .26*smoothstep(rh, 0., y));
    float mist = exp(-y*(150.+fk*50.))*(.45+.75*vn(vec2(az*7.+fk*5.+uFlow*.01, y*60.)));
    rc = mix(rc, uC0, min(mist,1.)*(.34+.08*uDay-.14*uNoon));
    // 两道山之间的谷里浮着薄霭，前一道的轮廓就从后一道上分开了
    rc = mix(rc, mix(uC0,air,.35), exp(-max(y-ridge[k+1],0.)*170.)*step(float(k),1.5)*(.24+.10*uNoon));
    rc += uSunCol*uSunVis*(1.-uNoon)*pow(c,14.)*exp(-dp*900.)*.30;     // 太阳低时，山脊的树梢透着一线光
    col = mix(col, rc, m); twinkle *= 1.-m;
  }
  // 太阳雨：远处一道透光的雨幕；雨后是彩虹。虹的圆心在地平线下，与水里的倒影合成一个环
  if (uRain.x > .002){
    float x = pl.x-uRain.z+pl.y*.16, k = exp(-x*x*9.)*smoothstep(.52,.06,pl.y);
    k *= .56+.38*vn(vec2(x*6.,pl.y*1.2+uTime*.3))+.18*vn(vec2(x*15.+7.,pl.y*2.+uTime*.5));   // 只要宽而软的浓淡；细到能数出根数，就成了一缕缕丝线
    col = mix(col, mix(mix(uC1,uC0,.55),vec3(1.,.985,.95),.34), clamp(k*uRain.x*.82,0.,.8));
  }
  if (uRain.y > .002){
    float ang = degrees(acos(clamp(dot(rd,normalize(vec3(-.095,-.20,1.))),-1.,1.))), side = uRain.z < 0. ? -1. : 1.;
    // 从下过雨的那一脚长出来，越过天顶落到另一边；脚下最浓，顶上最淡，中间被水汽断续冲淡
    float u = atan(pl.y+.16, (pl.x+.095)*side)/3.14159, grow = smoothstep(u-.02, u+.30, uRain.y*1.3);
    float air = grow*mix(.92, .42, smoothstep(.02,.46,pl.y))*mix(1., .66, smoothstep(.15,.9,u))*(.60+.55*vn(vec2(az*2.6,pl.y*3.6)+uFlow*.012));
    air *= (1.-.62*cl.a)*smoothstep(-.012,.02,pl.y);       // 大半藏到云后，虹才在景里而不是贴在镜头上
    vec3 b = spectrum((ang-37.6)/3.1)+spectrum((51.2-ang)/3.4)*.13*smoothstep(.75,.1,pl.y);
    float in_ = 37.9-ang; if (in_ > 0. && in_ < 2.4) b += vec3(.30,.34,.42)*(.5+.5*cos(in_*6.3+2.4))*exp(-in_*1.5)*.35;   // 内缘几道若有若无的附属虹
    float on = max(b.r,max(b.g,b.b));
    col *= 1.-min(air,1.)*.62*(min(on,1.)-min(b,1.));      // 先滤掉不属于这一色的光，蓝天上的红才不发灰
    col += b*air*.44*(1.-.55*min(col,1.));
    float h0 = (ang-39.2)/3.2; col += vec3(1.,.93,.80)*air*exp(-h0*h0)*.06;      // 虹身外面一圈柔光，像在发亮
    col += vec3(.060,.062,.055)*uRain.y*smoothstep(38.,29.,ang)*(1.-.5*cl.a);   // 虹的里侧总比外侧亮
    // 光色里绿要压过红，叠在蓝天上才是透亮的白，不会发紫
    // 雨停那一刻：阳光从左上角破开，暖光漫进来，光柱斜照下来；背光的一侧沉下去
    vec2 d = pl-vec2(-uAspect*uF*.98, uF*1.42); float r = length(d), a = atan(d.x,-d.y);
    float beam = vn(vec2(a*5.+uTime*.012,1.))*.65+vn(vec2(a*12.-uTime*.02,7.))*.35;   // 只留宽而虚的明暗，看不出一根根的边
    beam = smoothstep(.30,1.,beam)*smoothstep(.2,.9,r)*exp(-r*.9);
    col *= mix(vec3(1), vec3(.88,.92,.97), uRain.y*smoothstep(.35,1.7,r));
    col += uRain.y*(vec3(.86,.90,.62)*(exp(-r*r*1.5)*.17+exp(-r*1.3)*.05)+vec3(.78,.90,.80)*beam*.085)*(1.-.62*min(col,1.));
  }
  if (uCity > .002 && pl.y < .045){                 // 山脚的村子：灯聚成一簇簇，簇间只剩零星的农家；天越黑亮的越多
    float y = max(pl.y,0.), hm = smoothstep(.50,.74,fbm(vec2(az*6.+2.,1.)))*step(0.,pl.y), wide = smoothstep(.40,.62,fbm(vec2(az*2.2+7.,4.)));
    col += uCity*hm*exp(-y*95.)*vec3(1.,.55,.24)*.050;                 // 村子上空一层暖色的薄光
    for (int l = 0; l < 2; l++){                    // 近处一层疏而大，远处一层密而小，只落在村里；不高过山脊 (top)，不飘进天空
      float fl = float(l), sc = 1.+fl*1.25;
      vec2 g = vec2(az*150.*sc, pl.y*240.*sc), id = floor(g)+fl*31., f = fract(g)-.5;
      f += (vec2(h21(id+1.7),h21(id+5.1))-.5)*vec2(.50,.60);
      float r = h21(id+3.), k = h21(id+8.3), den = l == 0 ? .05+.40*hm+.10*wide : .55*hm;
      float on = step(1.-den, r)*step(k, uCity*1.25-.08)*exp(-y*(230.-120.*hm)*sc*.7)*step(0.,pl.y)*step(y,top-.0015);
      if (on <= 0.) continue;
      float tw = .86+.14*vn(vec2(uTime*5.+id.x*7.,id.y));             // 隔着暖空气，微微闪
      float g2 = exp(-dot(f*vec2(1.,1.35),f*vec2(1.,1.35))*(18.+fl*6.))*tw;
      float c = h21(id+9.9);
      vec3 lc = c < .62 ? vec3(1.55,.78,.32) : c < .84 ? vec3(1.30,1.12,.70) : c < .95 ? vec3(.92,1.05,1.30) : vec3(1.45,.42,.26);
      col += uCity*on*g2*lc*(l == 0 ? 2.6 : 1.5);
    }
  }
  if (uStars > .05 && uTime-max(max(uFw[0].z,uFw[1].z),max(uFw[2].z,uFw[3].z)) < 4.2)
    for (int i = 0; i < 4; i++) col += firework(pl, uFw[i], px)*uStars;

  // 晨雾：贴着水面的一层浓，上面再浮一缕断续的，慢慢横移
  if (dawn > .002 && pl.y < .16){
    float y = max(pl.y,0.), n = fbm(vec2(az*3.2+uTime*.012, y*16.-uTime*.006));
    float n2 = vn(vec2(az*2.1-uTime*.009+5., 2.)), top = .014+.062*n;
    float low = exp(-y*y/(top*top)), v = (y-.034-.022*n2)/(.005+.009*n);
    float f = 1.-(1.-low*.80)*(1.-exp(-v*v)*smoothstep(.36,.62,n)*.66);
    vec3 fc = mix(uC0,uC1,.28)*1.03+uSunCol*uSunVis*.10*pow(c,6.);
    col = mix(col, fc, f*dawn*.92);
  }
  o = vec4(col,clamp(twinkle/max(max(col.r,max(col.g,col.b)),1e-4),0.,1.));   // 水面倒影按它把星点扣掉
}`;

Object.assign(SHADERS, { bakeMilk, sky });
})();
