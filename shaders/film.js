// 成片，每帧的最后一步：光晕、太阳光束、锐化与调色，把合成好的画面变成最后看到的样子。
(() => {
const { HEAD, HASH2 } = GLSL;

const down = HEAD + `
in vec2 vUv; out vec4 o; uniform sampler2D uTex; uniform vec2 uPx; uniform float uFirst;
vec3 s(vec2 d){
  vec3 c = min(texture(uTex,vUv+d*uPx).rgb, vec3(14.));
  if (uFirst > .5){ float l = max(c.r,max(c.g,c.b)); c *= smoothstep(.72,1.5,l); c /= 1.+l*.12; }
  return c;
}
void main(){
  if (uFirst > .5){                              // 一步缩到四分之一：取满 4×4，细小的亮点才不会闪
    vec3 a = vec3(0); for (int i = 0; i < 16; i++) a += s(vec2(i%4,i/4)-1.5); o = vec4(a/16.,1.); return;
  }
  o = vec4((s(vec2(0))*4.+s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)))/8.,1.);
}`;

const up = HEAD + `
in vec2 vUv; out vec4 o; uniform sampler2D uTex; uniform vec2 uPx;
void main(){
  vec3 c = vec3(0);
  c += texture(uTex,vUv+uPx*vec2(-2,0)).rgb+texture(uTex,vUv+uPx*vec2(2,0)).rgb+texture(uTex,vUv+uPx*vec2(0,2)).rgb+texture(uTex,vUv+uPx*vec2(0,-2)).rgb;
  c += 2.*(texture(uTex,vUv+uPx).rgb+texture(uTex,vUv-uPx).rgb+texture(uTex,vUv+uPx*vec2(1,-1)).rgb+texture(uTex,vUv+uPx*vec2(-1,1)).rgb);
  o = vec4(c/12.*.82,1.);
}`;

const rays = HEAD + `
in vec2 vUv; out vec4 o; uniform sampler2D uTex; uniform vec2 uSunUv;
void main(){
  float off = distance(vUv,uSunUv); if (off > .60){ o = vec4(0,0,0,1); return; }
  vec2 d = (uSunUv-vUv)/56.*.92;
  vec2 p = vUv+d*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); float w = 1.; vec3 c = vec3(0);   // 起点打散，远处不出横纹
  for (int i = 0; i < 56; i++){
    vec2 k = step(vec2(0),p)*step(p,vec2(1)); float r = distance(p,uSunUv);
    if (r < .34 && k.x*k.y > 0.) c += texture(uTex,p).rgb*w*exp(-r*r*26.)*smoothstep(.34,.20,r);   // 只认太阳附近的光，彗星不算
    p += d; w *= .978; }
  o = vec4(c/56.*smoothstep(.60,.22,off),1.);
}`;

const final = HEAD + HASH2 + `
in vec2 vUv; out vec4 o;
uniform sampler2D uScene,uBloom,uRays,uClouds; uniform vec2 uRes,uSunUv; uniform vec3 uSunCol;
uniform float uTime,uFlare,uExp,uAspect,uFrameSeed;
vec3 shoulder(vec3 x){ // .72 以下保持原色，高光柔和收进 1
  vec3 k = max(x-.72,0.); return min(x,.72)+.28*(1.-exp(-k/.28*.8));
}
void main(){
  vec2 q = vUv-.5;
  vec3 c = texture(uScene,vUv).rgb;
  { // 极轻的锐化：结果不超出上下左右的范围，所以不会有白边
    vec2 d = 1./uRes; vec3 n = texture(uScene,vUv+vec2(0,d.y)).rgb, s = texture(uScene,vUv-vec2(0,d.y)).rgb, l = texture(uScene,vUv-vec2(d.x,0)).rgb, r = texture(uScene,vUv+vec2(d.x,0)).rgb;
    c = clamp(c+(c-(n+s+l+r)*.25)*.45, min(c,min(min(n,s),min(l,r))), max(c,max(max(n,s),max(l,r))));
  }
  vec3 b = texture(uBloom,vUv).rgb;
  c += b*.42+texture(uRays,vUv).rgb*uFlare*1.25;
  if (uFlare > .01 && abs(vUv.y-uSunUv.y) < .09){            // 再远，拉丝已经弱到看不见
    float occ = 0.;
    for (int i = 0; i < 6; i++){ float a = float(i)*1.047; occ += 1.-texture(uClouds,uSunUv+vec2(cos(a),sin(a)*uAspect)*.006).a; }
    occ = occ/6.*uFlare;
    vec2 s = (vUv-uSunUv)*vec2(uAspect,1.);
    // 只留一道横向拉丝；圆形的镜片光斑叠在云边像镜头脏了
    c += uSunCol*occ*.20*exp(-abs(s.y)*130.)*exp(-abs(s.x)*2.2);
  }
  c *= uExp*(1.-dot(q,q)*.42);
  c = shoulder(c);
  float l = dot(c,vec3(.2126,.7152,.0722));
  c = max(mix(vec3(l),c,1.12),0.);
  c = mix(c*12.92,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031308,c));
  c += (h21(gl_FragCoord.xy+uFrameSeed*17.)-.5)*.014;
  o = vec4(c,1.);
}`;

Object.assign(SHADERS, { down, up, rays, final });
})();
