/**
 * 行星／衛星／環／大氣的 GLSL（Batch F/G/I）。全部在世界座標（相機相對、場景單位）計算光照。
 * 視覺層級：貼圖天體＝以實測影像為底的外觀（Solar System Scope，CC BY 4.0，見 DATA_SOURCES）；
 * 程序化天體＝示意（concept），不代表真實地表。雲的流動、帶狀風、極光皆為教學示意。
 */

const NOISE = /* glsl */ `
float hash13(vec3 p){ p=fract(p*0.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
vec3 hash33(vec3 p){ p=fract(p*vec3(0.1031,0.1030,0.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
float vnoise(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(mix(hash13(i),hash13(i+vec3(1,0,0)),f.x),mix(hash13(i+vec3(0,1,0)),hash13(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash13(i+vec3(0,0,1)),hash13(i+vec3(1,0,1)),f.x),mix(hash13(i+vec3(0,1,1)),hash13(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ float a=0.5, s=0.0; for(int i=0;i<5;i++){ s+=a*vnoise(p); p=p*2.03+vec3(7.1,3.3,5.7); a*=0.5; } return s; }
float sq(float x){ return x*x; }
float fbm3(vec3 p){ float a=0.5, s=0.0; for(int i=0;i<3;i++){ s+=a*vnoise(p); p=p*2.03+vec3(7.1,3.3,5.7); a*=0.5; } return s; }
`;

export const BODY_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
uniform vec3 uShape;
uniform float uLumpy;
uniform float uSeed;
varying vec3 vPosL;
varying vec3 vPosW;
varying vec3 vNrmW;
varying vec3 vEastW;
varying vec2 vUv;
${NOISE}
vec3 shapeAt(vec3 d){
#ifdef LUMPY
  float n = fbm3(d*1.6+uSeed) + 0.5*fbm3(d*4.3+uSeed*1.7);
  return d*(1.0+uLumpy*(n-0.75)*1.6)*uShape;
#else
  return d;
#endif
}
void main(){
  vec3 d0 = normalize(position);
  vec3 p0 = shapeAt(d0);
  vec3 nL = d0;
#ifdef LUMPY
  vec3 t = normalize(cross(d0, vec3(0.013,1.0,0.021)));
  vec3 b = cross(d0,t);
  vec3 p1 = shapeAt(normalize(d0+t*0.03));
  vec3 p2 = shapeAt(normalize(d0+b*0.03));
  nL = normalize(cross(p1-p0,p2-p0));
  if(dot(nL,d0)<0.0) nL=-nL;
#endif
  vPosL = d0;
  vUv = uv;
  vec4 w = modelMatrix*vec4(p0,1.0);
  vPosW = w.xyz;
  vNrmW = normalize(mat3(modelMatrix)*nL);
  // 經度增加方向（貼圖 u 方向）的世界向量：供片段著色器以貼圖座標差分求地形坡度
  vEastW = mat3(modelMatrix)*vec3(d0.z, 0.0, -d0.x);
  gl_Position = projectionMatrix*viewMatrix*w;
  #include <logdepthbuf_vertex>
}`;

const FRAG_HEAD = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec3 uSunDir;      // 天體 → 太陽（世界座標單位向量）
uniform vec3 uCenter;      // 天體中心（相機相對）
uniform float uRadius;     // 場景半徑
uniform float uSunAng;     // 太陽角半徑（rad），半影寬度用
uniform vec4 uOcc[4];      // 遮擋球（相對天體中心 xyz、半徑 w；w=0 表示沒有）
uniform float uTime;
uniform float uSeed;
uniform float uAmbient;
varying vec3 vPosL;
varying vec3 vPosW;
varying vec3 vNrmW;
varying vec3 vEastW;
varying vec2 vUv;
${NOISE}
/** 其他天體投下的影子（日食、月食、衛星影）：1＝全亮，0＝本影。 */
float eclipse(vec3 pRel){
  float s = 1.0;
  for(int i=0;i<4;i++){
    float r = uOcc[i].w; if(r<=0.0) continue;
    vec3 o = uOcc[i].xyz - pRel;
    float t = dot(o,uSunDir); if(t<=0.0) continue;
    float d = length(o - uSunDir*t);
    float pen = max(t*uSunAng, r*0.02);
    s *= smoothstep(r-pen, r+pen, d);
  }
  return s;
}
vec3 bumpNormal(vec3 N, vec3 P, float h, float amp){
  vec3 dpx=dFdx(P), dpy=dFdy(P);
  float dhx=dFdx(h), dhy=dFdy(h);
  vec3 r1=cross(dpy,N), r2=cross(N,dpx);
  float det=dot(dpx,r1);
  vec3 g=sign(det)*(dhx*r1+dhy*r2);
  vec3 v = abs(det)*N - amp*g;
  float l = length(v);
  return l>0.0 ? v/l : N;
}
/** 撞擊坑場（細胞雜訊）：回傳高度（坑底負、坑緣正）。 */
float craterField(vec3 p, float density){
  vec3 ip=floor(p), fp=fract(p); float h=0.0;
  for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++) for(int k=-1;k<=1;k++){
    vec3 g=vec3(float(i),float(j),float(k));
    vec3 o=hash33(ip+g);
    if(o.z>density) continue;
    float r=0.16+0.30*o.x*o.y;
    float d=length(g+o-fp)/r;
    if(d<1.5){ h += (d<1.0 ? (d*d-1.0)*0.55 : 0.0) + exp(-(d-1.0)*(d-1.0)*22.0)*0.32; }
  }
  return h;
}
float limbTerm(float ndl){ return smoothstep(-0.04,0.10,ndl); }
`;

const FRAG_TAIL = /* glsl */ `
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

/** 岩質貼圖天體（水星、月球、火星、金星地表）。 */
export const ROCKY_FRAG = /* glsl */ `
${FRAG_HEAD}
uniform sampler2D uMap;
uniform float uBump;
uniform float uDetail;     // 近距程序化微細節強度
uniform vec3 uHaze;        // 稀薄大氣的邊緣色（火星）；無大氣為 0
uniform float uRegolith;   // 1＝無大氣表土（圓盤亮度較平）
uniform float uDust;       // 沙塵額外光學厚度（火星沙塵暴；其他天體為 0）
uniform vec3 uDustDir;     // 沙塵起點（天體本地方向）
uniform float uDustCos;    // 沙塵鋒面離起點角半徑的餘弦
uniform float uDustPhase;  // 開始後日數：紋理隨世界時間移動，暫停即靜止
void main(){
  #include <logdepthbuf_fragment>
  vec3 alb = texture2D(uMap, vUv).rgb;
  // 近距微細節（示意，非實測地形）：每一層只在「該層最小坑徑 ≥ 約 5 像素」時才淡入。
  // Batch M 根因：原本三層共用同一個門檻（foot<0.004），遠小於一個像素的坑洞也參與高度場，
  // 螢幕空間微分的凹凸法線被次像素坑緣翻到背光側 → 規律排列的純黑像素。
  float foot = length(fwidth(vPosL));
  float w1 = uDetail*(1.0-smoothstep(0.00030,0.00075,foot));  // 頻率 90：坑徑 ≥ 0.0036 rad
  float w2 = uDetail*(1.0-smoothstep(0.00008,0.00022,foot));  // 頻率 300：坑徑 ≥ 0.0011 rad
  float w3 = uDetail*(1.0-smoothstep(0.00002,0.00007,foot));  // 岩屑 fbm（最高倍頻約 3600）
  float micro = 0.0;
#ifndef WORLD_LOW
  if(w1>0.003){
    micro = craterField(vPosL*90.0+uSeed,0.55)*0.6*w1;
    if(w2>0.003) micro += craterField(vPosL*300.0+uSeed*2.0,0.5)*0.35*w2;
    if(w3>0.003) micro += (fbm3(vPosL*900.0)-0.5)*0.3*w3;
    alb *= 1.0 + micro*0.35;
  }
#endif
  vec3 Ng0 = normalize(vNrmW);
  // 貼圖亮度當高度：以「貼圖座標的固定間距差分」求坡度（東西向間距依緯度放大，保持固定的地表距離）。
  // Batch M 根因之二：原本用螢幕空間微分（dFdx/dFdy）求貼圖高度的梯度，貼圖被放大時梯度在每個貼素內為常數、
  // 貼素邊界不連續，再加上 2×2 像素群量化 → 受光面出現成列的黑色短線。差分取樣在貼圖空間連續，且隨 mip 自然變平緩。
  float cosLat = max(sqrt(max(1.0-vPosL.y*vPosL.y,0.0)), 0.12);
  float dv = 1.0/1024.0;
  float du = 0.5*dv/cosLat;
  const vec3 LUM = vec3(0.333);
  float hE = dot(texture2D(uMap, vUv+vec2(du,0.0), 1.0).rgb, LUM) - dot(texture2D(uMap, vUv-vec2(du,0.0), 1.0).rgb, LUM);
  float hN = dot(texture2D(uMap, vUv+vec2(0.0,dv), 1.0).rgb, LUM) - dot(texture2D(uMap, vUv-vec2(0.0,dv), 1.0).rgb, LUM);
  // 地表距離：東西 2·du·2π·cosLat、南北 2·dv·π（半徑單位）；兩者相等（= 2π·dv）
  vec2 slope = uBump*vec2(hE,hN)/(6.2832*dv);
  vec3 east = normalize(vEastW - Ng0*dot(vEastW,Ng0) + 1e-6*vec3(1.0,0.0,0.0));
  vec3 north = cross(Ng0, east);
  vec3 Nb = normalize(Ng0 - slope.x*east - slope.y*north);
  // 近距程序化坑洞（只有已解析的層）：仍用螢幕空間微分疊加
  if(w1>0.003) Nb = bumpNormal(Nb, vPosW, micro*0.012*uRadius, 1.0);
  // 傾角上限（約 40°）：陡坡仍有明暗，但不會整片翻到背光側
  float tilt = dot(Nb,Ng0);
  if(tilt<0.77) Nb = normalize(mix(Ng0, Nb, 0.23/max(1.0-tilt,1e-3)));
  vec3 N = normalize(mix(Ng0, Nb, smoothstep(0.0,0.22,dot(Ng0,uSunDir))));
  vec3 V = normalize(-vPosW);
  float ndl = dot(N,uSunDir);
  float ndv = max(dot(N,V),0.0);
  float lam = max(ndl,0.0);
  float diff = mix(lam, 2.0*lam/(lam+ndv+0.05)*0.62, uRegolith) * limbTerm(dot(normalize(vNrmW),uSunDir));
  float sh = eclipse(vPosW-uCenter);
  vec3 col = alb*(diff*sh + uAmbient);
  if(uDust>0.01){
    vec3 q = normalize(vPosL);
    vec3 drift = vec3(uDustPhase*0.05, 0.0, uDustPhase*0.03);
    float n = fbm3(q*4.0+drift)-0.5;
    float cover = smoothstep(uDustCos-0.12, uDustCos+0.12, dot(q,uDustDir)+n*0.3);
    float hide = (1.0-exp(-0.45*uDust/max(dot(Ng0,V),0.25)))*cover;
    vec3 dustCol = vec3(0.78,0.50,0.29)*(0.92+0.45*(fbm3(q*9.0-drift*2.0)-0.5));
    col = mix(col, dustCol*(smoothstep(-0.08,1.0,dot(Ng0,uSunDir))*sh*0.92 + uAmbient), hide);
  }
  float rim = pow(clamp(1.0-dot(normalize(vNrmW),V),0.0,1.0), 3.0);
  col += uHaze*rim*(0.25+0.75*limbTerm(dot(normalize(vNrmW),uSunDir)))*sh;
${FRAG_TAIL}`;

/** 地球：日夜貼圖、海洋鏡面、動態雲與雲影、夜側燈光、極光橢圓（示意）。 */
export const EARTH_FRAG = /* glsl */ `
${FRAG_HEAD}
uniform sampler2D uMap;
uniform sampler2D uNight;
uniform sampler2D uClouds;
uniform vec3 uPole;        // 自轉軸（世界座標）
uniform float uCloudShift; // 雲相對地表的經向漂移（uv）
uniform float uAurora;
float cloudAt(vec2 uv){
#ifdef WORLD_LOW
  return texture2D(uClouds, uv + vec2(uCloudShift,0.0)).r;
#else
  vec2 w = vec2(fbm3(vec3(uv*14.0,uTime*0.012)), fbm3(vec3(uv*14.0+7.7,uTime*0.012)))-0.5;
  return texture2D(uClouds, uv + vec2(uCloudShift,0.0) + w*0.006).r;
#endif
}
void main(){
  #include <logdepthbuf_fragment>
  vec3 Ng = normalize(vNrmW);
  vec3 V = normalize(-vPosW);
  vec3 day = texture2D(uMap, vUv).rgb;
  float luma = dot(day, vec3(0.3,0.5,0.2));
  float water = smoothstep(0.015,0.07, day.b-day.r)*(1.0-smoothstep(0.35,0.6,luma));
  vec3 east = normalize(cross(uPole, Ng)+vec3(1e-6,0.0,0.0));
  vec3 north = cross(Ng, east);
  float cosLat = max(0.08, length(cross(uPole,Ng)));
  vec2 sunUv = vec2(dot(uSunDir,east)/(6.2832*cosLat), dot(uSunDir,north)/3.1416);
  float cloud = cloudAt(vUv);
  float cloudShadow = cloudAt(vUv + sunUv*0.012);
  vec3 N = bumpNormal(Ng, vPosW, luma*(1.0-water)*0.006*uRadius, 1.0);
  float ndlG = dot(Ng,uSunDir);
  float dayF = limbTerm(ndlG);
  float diff = max(dot(N,uSunDir),0.0)*dayF;
  float sh = eclipse(vPosW-uCenter);
  vec3 H = normalize(uSunDir+V);
  float spec = pow(max(dot(Ng,H),0.0), 320.0)*0.55 + pow(max(dot(Ng,H),0.0), 40.0)*0.05;
  float fres = pow(clamp(1.0-dot(Ng,V),0.0,1.0), 5.0);
  vec3 ground = day*(diff*(1.0-0.55*cloudShadow*smoothstep(0.2,0.7,cloudShadow)) + uAmbient);
  ground += water*(spec*vec3(1.0,0.95,0.85) + fres*vec3(0.25,0.4,0.6)*0.35)*dayF*(1.0-cloud);
  // 晨昏線：低角度陽光偏暖
  vec3 twilight = mix(vec3(1.0,0.55,0.3), vec3(1.0), smoothstep(0.0,0.18,ndlG));
  vec3 cloudCol = vec3(0.95)*(max(ndlG,0.0)*0.95+0.02)*twilight*dayF + vec3(uAmbient*0.6);
  vec3 col = mix(ground*sh, cloudCol*sh, clamp(cloud*1.25,0.0,1.0));
  // 夜側城市燈光（被雲遮蔽）
  vec3 lights = texture2D(uNight, vUv).rgb;
  col += lights*vec3(1.0,0.82,0.55)*1.4*(1.0-smoothstep(-0.12,0.06,ndlG))*(1.0-0.8*cloud);
  // 極光橢圓（概念示意）：以地磁極為中心、餘緯約 23° 的環，只在夜側明顯
  vec3 pl = normalize(vPosL);
#ifndef WORLD_LOW
  for(int hemi=0; hemi<2; hemi++){
    vec3 mp = normalize(vec3(0.0478, 0.9868, 0.1543)) * (hemi==0 ? 1.0 : -1.0); // IGRF-13 2020 偶極軸約 80.7°N、72.7°W
    float colat = acos(clamp(dot(pl,mp),-1.0,1.0)) + (fbm3(pl*5.0+uTime*0.01+float(hemi)*3.0)-0.5)*0.09;
    float ring = exp(-sq((colat-0.40)/0.028)) + 0.35*exp(-sq((colat-0.43)/0.07));
    float ang = atan(pl.z,pl.x);
    float folds = fbm3(vec3(ang*9.0+fbm3(pl*7.0)*5.0, colat*30.0, uTime*0.06+float(hemi)*9.0));
    float rays = 0.55+0.45*vnoise(vec3(ang*140.0, colat*8.0, uTime*0.25));
    col += mix(vec3(0.1,1.0,0.4), vec3(0.7,0.2,0.6), smoothstep(0.42,0.50,colat)*0.5)*ring*smoothstep(0.25,0.7,folds)*rays*uAurora*(1.0-smoothstep(-0.25,0.15,ndlG))*0.75;
  }

#endif
${FRAG_TAIL}`;

/** 氣體／冰巨行星與金星雲頂：貼圖＋依緯度的帶狀流動（雙相位混合，無接縫）。風速分布為示意。 */
export const GAS_FRAG = /* glsl */ `
${FRAG_HEAD}
uniform sampler2D uMap;
uniform sampler2D uRingMap;
uniform float uFlow;       // 帶狀剪切幅度（uv）
uniform float uBands;      // 噴流數
uniform float uTurb;
uniform float uHex;        // 土星北極六角形強度
uniform vec3 uPole;
uniform vec3 uRing;        // 內徑、外徑（天體半徑倍數）、強度
uniform vec3 uTint;        // 邊緣大氣色
uniform float uStorm;      // 程序化風暴（海王星暗斑、金星 Y 形）強度
vec3 flowTex(vec2 uv, float lat){
  float jet = sin(lat*uBands) + 0.35*sin(lat*uBands*2.3+1.3);
  float rate = 0.02;
  float ph = fract(uTime*rate), ph2 = fract(uTime*rate+0.5);
#ifdef WORLD_LOW
  vec2 turb = vec2(0.0);
#else
  vec2 turb = (vec2(fbm3(vec3(uv*vec2(28.0,14.0),uTime*0.02)), fbm3(vec3(uv*vec2(28.0,14.0)+3.1,uTime*0.02)))-0.5)*uTurb;
#endif
  vec3 c1 = texture2D(uMap, uv + vec2(jet*uFlow*(ph-0.5),0.0) + turb*ph).rgb;
  vec3 c2 = texture2D(uMap, uv + vec2(jet*uFlow*(ph2-0.5),0.0) + turb*ph2).rgb;
  return mix(c1,c2,abs(2.0*ph-1.0));
}
void main(){
  #include <logdepthbuf_fragment>
  vec3 N = normalize(vNrmW);
  vec3 V = normalize(-vPosW);
  vec3 pl = normalize(vPosL);
  float lat = asin(clamp(pl.y,-1.0,1.0));
  vec3 alb = flowTex(vUv, lat);
  if(uHex>0.0){
    float r = 1.5708-lat; float th = atan(pl.z,pl.x)+uTime*0.01;
    float hexR = r*cos(0.5236)/cos(mod(th,1.0472)-0.5236);
    float edge = exp(-sq((hexR-0.21)/0.018));
    float inner = smoothstep(0.26,0.05,hexR);
    alb = mix(alb, alb*vec3(0.86,0.9,0.98), inner*0.3*uHex);
    alb *= 1.0 + edge*0.28*uHex;
    alb *= 1.0 - 0.3*uHex*exp(-sq(r/0.03));
  }
  if(uStorm>0.0){
    vec3 sc = normalize(vec3(cos(uTime*0.004)*0.93, -0.36, sin(uTime*0.004)*0.93));
    float d = acos(clamp(dot(pl,sc),-1.0,1.0));
    alb *= 1.0 - uStorm*0.45*exp(-sq(d/0.11));
    alb += uStorm*0.25*exp(-sq((d-0.14)/0.03))*step(pl.y,sc.y);
  }
  float ndl = dot(N,uSunDir);
  float ndv = clamp(dot(N,V),0.0,1.0);
  // 厚大氣：柔和的晨昏線與臨邊昏暗
  float diff = 1.2*smoothstep(-0.10,0.35,ndl)*pow(max(ndl,0.0),0.85)*(0.6+0.4*pow(ndv,0.35));
  vec3 pRel = vPosW-uCenter;
  float sh = eclipse(pRel);
  // 環投在球面上的影子。Batch M 根因：原本把 texture2D 放在 if(rr 在環內) 之內，環內外緣那條等值線上
  // 2×2 像素群的貼圖微分未定義 → mip 選錯 → 沿內、外緣各一列規律虛線。改為無條件取樣＋平滑遮罩。
  {
    float dn = dot(uSunDir,uPole);
    float tR = -dot(pRel,uPole)/(abs(dn)<1e-4 ? 1e-4 : dn);
    float rrR = length(pRel+uSunDir*max(tR,0.0))/uRadius;
    float xR = (rrR-uRing.x)/max(uRing.y-uRing.x,1e-5);
    float fwR = fwidth(xR);
    float aR = texture2D(uRingMap, vec2(clamp(xR,0.0,1.0),0.5)).a;
    float inR = smoothstep(0.0,fwR+0.004,xR)*(1.0-smoothstep(1.0-fwR-0.004,1.0,xR))*step(0.0,tR);
    sh *= 1.0-0.82*aR*uRing.z*inR;
  }
  vec3 col = alb*(diff*sh + uAmbient);
  col += uTint*pow(clamp(1.0-ndv,0.0,1.0),3.5)*smoothstep(-0.1,0.3,ndl)*sh*0.6;
${FRAG_TAIL}`;

/**
 * 程序化衛星／小天體（示意）：兩色地表＋撞擊坑＋線狀構造＋斑點＋雙色半球。
 * 參數只表現各天體「可辨識的特徵」，不是實測地圖。
 */
export const PROC_FRAG = /* glsl */ `
${FRAG_HEAD}
uniform vec3 uColA;
uniform vec3 uColB;
uniform vec3 uColC;        // 線狀構造／斑點色
uniform vec4 uFeat;        // x 撞擊坑、y 線狀構造、z 斑點（Io 火山）、w 雙色半球
uniform vec4 uFeat2;       // x 極冠、y 亮盆地（冥王星）、z 熱點發光、w 表面粗糙度尺度
uniform vec3 uHaze;
void main(){
  #include <logdepthbuf_fragment>
  vec3 p = normalize(vPosL);
  vec3 Ng = normalize(vNrmW);
  vec3 V = normalize(-vPosW);
  float s = uFeat2.w;
  float n1 = fbm(p*2.2*s+uSeed);
  float n2 = fbm(p*7.0*s+uSeed*3.0);
  vec3 alb = mix(uColA, uColB, smoothstep(0.35,0.65,n1*0.7+n2*0.3));
#ifdef WORLD_LOW
  float n3 = 0.5;
#else
  float n3 = fbm(p*24.0*s+uSeed*7.0);
#endif
  alb *= 0.78+0.44*n3;
  float h = n1*0.5+n2*0.2+n3*0.08;
#ifndef WORLD_LOW
  if(uFeat.x>0.0){
    float c = craterField(p*5.0*s+uSeed,0.45)*1.0 + craterField(p*13.0*s+uSeed*2.0,0.5)*0.55 + craterField(p*34.0*s+uSeed*5.0,0.55)*0.3;
    float foot = length(fwidth(p));
    if(foot<0.003) c += craterField(p*110.0*s,0.55)*0.2*(1.0-smoothstep(0.001,0.003,foot));
    h += c*uFeat.x*0.5;
    alb *= 1.0 + c*uFeat.x*0.22;
  }

#endif
#ifndef WORLD_LOW
  if(uFeat.y>0.0){
    // 線狀裂紋：多組大圓／小圓弧（法向由種子決定）加上輕微彎曲，並以低頻遮罩截成線段；不是等值線圈
    vec3 wv = (vec3(fbm3(p*1.7+3.0),fbm3(p*1.7+9.0),fbm3(p*1.7+17.0))-0.5)*0.22;
    vec3 pw = normalize(p+wv);
    float lines = 0.0, halo = 0.0;
    for(int k=0;k<14;k++){
      float fk = float(k);
      vec3 nk = normalize(vec3(sin(uSeed*1.3+fk*2.39), cos(uSeed*0.7+fk*4.11), sin(uSeed*2.1+fk*1.73)));
      float off = 0.75*sin(uSeed+fk*3.7);
      float d = abs(dot(pw,nk)-off);
      float wdt = max(0.005+0.009*fract(sin(fk*12.9898+uSeed)*43758.5453), 1.5*fwidth(d));
      float seg = smoothstep(0.38,0.6, vnoise(pw*2.3+fk*7.1+uSeed));
      lines += (1.0-smoothstep(wdt*0.35,wdt,d))*seg*(0.55+0.45*fract(fk*0.618));
      halo += (1.0-smoothstep(wdt,wdt*5.0,d))*seg*0.6;
    }
    lines = clamp(lines,0.0,1.0);
    // 裂紋兩側的淡色暈染（紅褐色物質沿裂縫擴散）
    alb = mix(alb, mix(alb,uColC,0.35), clamp(halo,0.0,1.0)*uFeat.y*(0.5+0.5*fbm3(p*6.0+uSeed)));
    alb = mix(alb, uColC, clamp(lines*uFeat.y,0.0,0.85));
    h -= lines*0.15*uFeat.y;
  }

#endif
  vec3 emis = vec3(0.0);
#ifndef WORLD_LOW
  if(uFeat.z>0.0){
    vec3 ip=floor(p*6.0), fp=fract(p*6.0);
    for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++) for(int k=-1;k<=1;k++){
      vec3 g=vec3(float(i),float(j),float(k)); vec3 o=hash33(ip+g+uSeed);
      if(o.z>0.55) continue;
      float d=length(g+o-fp)*(0.8+0.6*vnoise(p*9.0+o*5.0));
      float ring=exp(-sq((d-0.16-0.1*o.x)/0.05));
      float core=smoothstep(0.07,0.02,d);
      alb = mix(alb, mix(uColC, vec3(0.9,0.25,0.08), o.y), ring*0.7*uFeat.z);
      alb = mix(alb, vec3(0.05,0.04,0.03), core*uFeat.z);
      emis += vec3(1.6,0.45,0.08)*smoothstep(0.03,0.0,d)*uFeat2.z*(0.6+0.4*sin(uTime*0.7+o.x*40.0));
    }
  }

#endif
  if(uFeat.w>0.0){
    float lead = smoothstep(-0.25,0.35, p.x + (n1-0.5)*0.6);
    alb = mix(alb, uColC, lead*uFeat.w);
  }
  if(uFeat2.x!=0.0){
    float cap = smoothstep(0.55,0.8, p.y*sign(uFeat2.x) + (n2-0.5)*0.25);
    alb = mix(alb, uColC, cap*abs(uFeat2.x));
  }
  if(uFeat2.y>0.0){
    vec3 c0 = normalize(vec3(-0.85,0.32,0.42));
    float basin = smoothstep(0.52,0.36, acos(clamp(dot(p,c0),-1.0,1.0)) + (n2-0.5)*0.18);
    alb = mix(alb, vec3(0.93,0.9,0.84), basin*uFeat2.y);
    h = mix(h, 0.3, basin*uFeat2.y);
  }
  // 晨昏線附近把擾動法線收回幾何法線：避免螢幕空間導數的 2×2 區塊在掠射光下被放大成鋸齒
  vec3 N = normalize(mix(Ng, bumpNormal(Ng, vPosW, h*0.03*uRadius, 1.0), smoothstep(0.0,0.22,dot(Ng,uSunDir))));
  float ndl = dot(N,uSunDir);
  float ndv = max(dot(N,V),0.0);
  float lam = max(ndl,0.0);
  float diff = 2.0*lam/(lam+ndv+0.05)*0.62*limbTerm(dot(Ng,uSunDir));
  float sh = eclipse(vPosW-uCenter);
  vec3 col = alb*(diff*sh + uAmbient) + emis;
  col += uHaze*pow(clamp(1.0-dot(Ng,V),0.0,1.0),2.5)*(0.2+0.8*limbTerm(dot(Ng,uSunDir)))*sh;
${FRAG_TAIL}`;

/** 大氣殼層（加法混合）：臨邊散射的解析近似（非完整 Rayleigh／Mie 積分；高度為視覺放大）。 */
export const ATMO_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vPosW;
void main(){
  vec4 w = modelMatrix*vec4(position,1.0);
  vPosW = w.xyz;
  gl_Position = projectionMatrix*viewMatrix*w;
  #include <logdepthbuf_vertex>
}`;

export const ATMO_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec3 uSunDir;
uniform vec3 uCenter;
uniform float uRadius;     // 行星半徑
uniform float uTop;        // 大氣頂半徑
uniform vec3 uRayleigh;    // 日間散射色
uniform vec3 uSunset;      // 晨昏色
uniform float uDensity;
varying vec3 vPosW;
void main(){
  #include <logdepthbuf_fragment>
  vec3 rd = normalize(vPosW);
  float tc = dot(uCenter, rd);
  vec3 closest = rd*tc - uCenter;          // 視線上最接近行星中心的點（相對中心）
  float b = length(closest);
  float tau; vec3 S;
  if(b < uRadius && tc > 0.0){
    float cosv = sqrt(max(0.0, 1.0-(b*b)/(uRadius*uRadius)));
    tau = 0.10/(cosv+0.12);
    S = normalize(closest - rd*sqrt(max(0.0,uRadius*uRadius-b*b)));
  } else {
    float hN = clamp((b-uRadius)/(uTop-uRadius), 0.0, 1.0);
    tau = exp(-hN*4.2)*(1.0-hN)*1.25;
    S = normalize(closest);
  }
  float mu = dot(S, uSunDir);
  float lit = smoothstep(-0.28, 0.25, mu);
  float cosT = dot(rd, uSunDir);
  float phase = 0.75*(1.0+cosT*cosT);
  float mie = pow(max(cosT,0.0), 24.0)*0.9;  // 朝太陽方向的前向散射
  // 晨昏色只留在晨昏線兩側的窄帶；日照充足的臨邊應為日間散射色（先前範圍過寬，臨邊整圈偏橘）
  vec3 tint = mix(uSunset, uRayleigh, smoothstep(-0.14, 0.12, mu));
  vec3 col = tint*tau*lit*(phase*0.75 + mie)*uDensity;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

/** 行星環：貼圖的徑向透明度、行星的影子、正面散射與背光透射、近距顆粒感（示意）。 */
export const RING_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform sampler2D uRingMap;
uniform vec3 uSunDir;
uniform vec3 uCenter;
uniform float uRadius;
uniform vec3 uPole;
uniform vec3 uRing;        // 內徑、外徑、強度
uniform float uSunAng;
uniform float uProc;       // >0：無貼圖的程序化細環（天王星、海王星）
uniform float uTime;
varying vec3 vPosW;
varying vec3 vPosL;
${NOISE}
void main(){
  #include <logdepthbuf_fragment>
  vec3 pRel = vPosW-uCenter;
  float rr = length(pRel)/uRadius;
  float x = (rr-uRing.x)/(uRing.y-uRing.x);
  // 微分與貼圖取樣都在 discard 之前（Batch M：避免環緣的未定義微分）
  float fwRr = fwidth(rr);
  float foot = length(fwidth(vPosL));
  vec4 tex = texture2D(uRingMap, vec2(clamp(x,0.0,1.0),0.5));
  if(x<0.0||x>1.0) discard;
  if(uProc>0.0){
    float a = 0.0;
    for(int i=0;i<9;i++){ float c = hash13(vec3(float(i),uProc,3.0)); float wd = 0.004+0.01*hash13(vec3(float(i),uProc,7.0)); float we = max(wd, fwRr/(uRing.y-uRing.x)); a += exp(-sq((x-c)/we))*(wd/we)*(0.35+0.65*hash13(vec3(float(i),9.0,uProc))); }
    tex = vec4(vec3(0.55,0.6,0.65), clamp(a,0.0,1.0)*uRing.z);
  } else {
    tex.a *= uRing.z;
  }
  // 近距顆粒感與徑向細紋（示意）：只在其週期大於約 3 像素時淡入。
  // Batch M 根因：原本細紋（週期 1/900 半徑）與顆粒（1/9000）在遠小於一個像素時仍全強度 → 掠射角下成為干涉紋。
  float grain = mix(1.0, 0.55+0.9*vnoise(vPosL*vec3(9000.0)), 1.0-smoothstep(0.000012,0.00004,foot));
  float fine = mix(1.0, 0.85+0.3*vnoise(vec3(rr*900.0,0.0,0.0)), 1.0-smoothstep(0.00012,0.0004,fwRr));
  float alpha = clamp(tex.a*grain*fine,0.0,1.0);
  // 行星本影
  float t = dot(-pRel,uSunDir);
  float sh = 1.0;
  if(t>0.0){ float d = length(pRel+uSunDir*t); float pen = max(t*uSunAng, uRadius*0.01); sh = smoothstep(uRadius-pen,uRadius+pen,d); }
  vec3 V = normalize(-vPosW);
  float sunSide = dot(uSunDir,uPole), viewSide = dot(V,uPole);
  float mu0 = abs(sunSide);
  float lit;
  if(sunSide*viewSide>0.0) lit = 0.5+0.5*smoothstep(0.0,0.35,mu0);
  else lit = (0.22+1.7*alpha*(1.0-alpha))*(0.45+0.55*smoothstep(0.0,0.3,mu0)); // 背光：中等光學厚度處最亮
  float fwd = pow(max(dot(-V,uSunDir),0.0),8.0)*0.6;
  vec3 col = tex.rgb*(lit+fwd)*sh + tex.rgb*0.015;
  gl_FragColor = vec4(col, alpha);
  #include <colorspace_fragment>
}`;

export const RING_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vPosW;
varying vec3 vPosL;
void main(){
  vPosL = position;
  vec4 w = modelMatrix*vec4(position,1.0);
  vPosW = w.xyz;
  gl_Position = projectionMatrix*viewMatrix*w;
  #include <logdepthbuf_vertex>
}`;

/**
 * 小天體族群（主帶、特洛伊、古柏帶）：每個點帶軌道要素，於頂點著色器解 Kepler 方程式，
 * 因此每顆都以各自的平均運動繞日（統計生成族群，非真實目錄）。
 */
export const BELT_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec4 aOrbit;   // a（AU）、e、i（rad）、Ω（rad）
attribute vec3 aPhase;   // ω（rad）、M0（rad）、大小
uniform float uDays;     // 距 J2000 的日數
uniform float uUnitsPerAu;
uniform vec3 uSunPos;    // 太陽（相機相對、場景單位）
uniform float uPx;       // 點大小基準（像素）
uniform float uBoost;
varying float vFade;
varying float vTone;
void main(){
  float a=aOrbit.x, e=aOrbit.y;
  float n = 0.01720209895/pow(a,1.5);            // 高斯重力常數 k（rad/day），n = k·a^-1.5
  float M = aPhase.y + n*uDays;
  float E = M + e*sin(M);
  for(int i=0;i<4;i++) E -= (E-e*sin(E)-M)/(1.0-e*cos(E));
  float xo = a*(cos(E)-e), yo = a*sqrt(1.0-e*e)*sin(E);
  float cw=cos(aPhase.x), sw=sin(aPhase.x), cO=cos(aOrbit.w), sO=sin(aOrbit.w), ci=cos(aOrbit.z), si=sin(aOrbit.z);
  // 黃道座標（X,Y 在黃道面）→ three 軸向（Y 朝上）：(x, z, -y)
  float xe = (cO*cw-sO*sw*ci)*xo + (-cO*sw-sO*cw*ci)*yo;
  float ye = (sO*cw+cO*sw*ci)*xo + (-sO*sw+cO*cw*ci)*yo;
  float ze = (sw*si)*xo + (cw*si)*yo;
  vec3 p = uSunPos + vec3(xe, ze, -ye)*uUnitsPerAu;
  vec4 mv = viewMatrix*vec4(p,1.0);
  gl_Position = projectionMatrix*mv;
  float d = length(p);
  gl_PointSize = clamp(uPx*aPhase.z*uBoost, 1.0, 6.0);
  vFade = smoothstep(0.0, uUnitsPerAu*0.002, d);
  vTone = fract(aPhase.z*7.31);
  #include <logdepthbuf_vertex>
}`;

export const BELT_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec3 uColor;
uniform float uOpacity;
varying float vFade;
varying float vTone;
void main(){
  #include <logdepthbuf_fragment>
  vec2 c = gl_PointCoord-0.5;
  float a = smoothstep(0.5,0.15,length(c));
  gl_FragColor = vec4(uColor*(0.6+0.6*vTone), a*uOpacity*vFade);
  #include <colorspace_fragment>
}`;

/** 彗髮與彗尾（公告板）：沿軸向的指數衰減亮度；離子尾細直、塵埃尾寬而彎（示意）。 */
export const TAIL_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec3 uColor;
uniform float uGain;
uniform float uWidth;      // 尾端相對寬度
uniform float uTime;
uniform float uStreak;
varying vec2 vUv;
${NOISE}
void main(){
  #include <logdepthbuf_fragment>
  float t = vUv.y;                         // 0＝彗核，1＝尾端
  float w = mix(0.06, uWidth, pow(max(t,0.0),0.7));
  float x = (vUv.x-0.5)/w;
  float body = exp(-x*x*2.2)*exp(-t*2.6)*(1.0-smoothstep(0.85,1.0,t));
  float streak = 1.0 + uStreak*(fbm3(vec3(vUv.x*40.0, t*3.0-uTime*0.15, 1.7))-0.5)*1.6;
  float a = body*streak*uGain;
  gl_FragColor = vec4(uColor*a, a);
  #include <colorspace_fragment>
}`;

export const TAIL_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 vUv;
void main(){
  vUv = uv;
  gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);
  #include <logdepthbuf_vertex>
}`;
