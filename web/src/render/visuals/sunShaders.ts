/**
 * 程序化太陽光球著色器（SpaceLab P1A.1 改版）。**全部為 `concept` 視覺示意，不是觀測影像、也不是 MHD 模擬**。
 * 形態參考 DKIST 光球（連續光譜）影像的「米粒＋暗徑」，但數值與動態皆為示意。
 * - 米粒：平滑加權 Voronoi（power diagram，log-sum-exp 求平滑胞界距離，無 F2 換手折痕）＋兩層 domain warping
 *   （消除直線多邊形）＋米粒生命週期（誕生／擴張／消散，世代雜湊換位置，週期無縫）＋胞內碎裂細紋與暗徑亮點。
 *   候選方案比較見 docs/spacelab/P1A1_REPORT.md 與 docs/spacelab/p1a1/candidates/。
 * - 尺度：`uGranuleFreq`＝540／單位半徑 ≈ 米粒間距 1.3 Mm（太陽半徑 696 Mm；米粒典型 1–1.5 Mm，`approx`）。
 *   `uTeachScale`>1 為教學放大，**必須在 UI 另外標示**。
 * - LOD：依像素足跡（fwidth）逐層淡出；米粒小於約 2.5 像素時只剩平均亮度（全日面不會出現放大的胞格）。
 * - 大尺度（超米粒／中米粒）僅數個百分點的亮度起伏；臨邊附近的光斑為示意。
 * - 肢體昏暗：二次律、逐通道係數為示意值（`approx`，**待查證**）；暗處偏紅的溫度色亦為示意。
 * - 動畫由 `uPhase`（整數週期的 fract）驅動，週期無縫。
 */
export const SUN_VERTEX = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vDir;
varying vec3 vViewNormal;
varying vec3 vViewPos;
void main() {
  vDir = normalize(position);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vViewPos = mv.xyz;
  vViewNormal = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}
`;

export const SUN_FRAGMENT = /* glsl */ `
precision highp float;
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec3 vDir;
varying vec3 vViewNormal;
varying vec3 vViewPos;
uniform vec3 uPhase;
uniform int uCellLayers;
uniform int uOctaves;
uniform float uGain;
uniform float uInternalTone;
uniform float uDimming;
uniform float uGranuleFreq; // 米粒格點頻率（每單位半徑）
uniform float uTeachScale;  // 教學放大倍率（1＝接近真實尺度）
uniform float uSpotScale;   // 黑子教學放大（上限 4；1＝示意真實尺度）
uniform int uSpotCount;
uniform vec4 uSpotA[24];    // xyz＝方向（物件座標）, w＝半影半徑（太陽半徑單位）
uniform vec4 uSpotB[24];    // x＝本影／半影比, y＝種子
uniform int uRegionCount;
uniform vec4 uRegion[8];    // xyz＝方向, w＝光斑影響半徑

const float TAU = 6.2831853;
const mat3 ROT = mat3(0.00, 0.80, 0.60, -0.80, 0.36, -0.48, -0.60, -0.48, 0.64);

vec3 hash33(vec3 p3) {
  p3 = fract(p3 * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yxx) * p3.zyx);
}
// 梯度噪聲（quintic），約 [-1, 1]
float gnoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  #define G(o) dot(hash33(i + o) * 2.0 - 1.0, f - o)
  float n = mix(mix(mix(G(vec3(0,0,0)), G(vec3(1,0,0)), u.x), mix(G(vec3(0,1,0)), G(vec3(1,1,0)), u.x), u.y),
                mix(mix(G(vec3(0,0,1)), G(vec3(1,0,1)), u.x), mix(G(vec3(0,1,1)), G(vec3(1,1,1)), u.x), u.y), u.z);
  #undef G
  return n * 1.6;
}
// 像素足跡 LOD 權重：週期接近 2 像素（Nyquist）前淡出
float lodW(float cyclesPerPx) { return 1.0 - smoothstep(0.18, 0.45, cyclesPerPx); }
// 帶 LOD 的 fBm（每個 octave 依自身頻率淡出），回傳約 [-1, 1]
float fbmLod(vec3 p, int oct, float freq, float fw) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 8; i++) {
    if (i >= oct) break;
    float w = lodW(freq * fw);
    if (w <= 0.0) break;
    s += a * w * gnoise(p);
    p = ROT * p * 2.03 + 1.7;
    freq *= 2.03;
    a *= 0.5;
  }
  return s;
}

const float LIFE_N = 5.0;
float granulation(vec3 p, float gf, float fw) {
  // 兩層域扭曲：大尺度彎曲胞界、小尺度抖動邊緣（消除直線多邊形）
  vec3 fl = 0.5 * vec3(sin(TAU * uPhase.y), cos(TAU * uPhase.y), sin(TAU * uPhase.x + 2.1));
  vec3 q = p + 0.46 * vec3(gnoise(p * 0.4 + fl), gnoise(p * 0.4 + 4.3 - fl), gnoise(p * 0.4 + 8.1 + fl.yzx));
  q += 0.12 * vec3(gnoise(q * 2.1 + 1.1), gnoise(q * 2.1 + 6.6), gnoise(q * 2.1 + 3.7)) * lodW(gf * 2.1 * fw);
  vec3 ip = floor(q);
  vec3 fp = fract(q);
  float d[27];
  float best = 1e9, bestLife = 0.0, bestH = 0.0, bestR = 0.0, bestL = 0.0;
  vec3 bestPt = vec3(0.0);
  int bi = 0;
  int n = 0;
  float ph = uPhase.z * LIFE_N;
  for (int k = -1; k <= 1; k++)
  for (int j = -1; j <= 1; j++)
  for (int i = -1; i <= 1; i++) {
    vec3 g = vec3(float(i), float(j), float(k));
    vec3 h = hash33(ip + g);
    float L = fract(ph + h.z);
    float gen = mod(floor(ph + h.z), LIFE_N);
    vec3 hj = hash33(ip + g + gen * 17.31 + 0.37);
    float life = smoothstep(0.0, 0.2, L) * (1.0 - smoothstep(0.6, 1.0, L));
    // 米粒由中心向外擴張（對流上湧—橫向外流）：位置隨年齡向外漂移
    vec3 pt = g + 0.12 + 0.76 * hj + 0.22 * (L - 0.5) * (h * 2.0 - 1.0);
    float r = length(pt - fp);
    // 大小差異大（真實米粒大小為對數常態分布，不是均勻卵石）
    float sz = 0.16 + 0.2 * hj.x * hj.x + 0.1 * hj.z;
    float dd = r - sz * life + 0.5 * (1.0 - life);
    d[n] = dd;
    if (dd < best) { best = dd; bi = n; bestLife = life; bestH = hj.y; bestR = r; bestL = L; bestPt = pt - fp; }
    n++;
  }
  // 平滑的「到胞界距離」：對其他胞做 log-sum-exp（無 F2 換手造成的折痕）；s 同時指示頂點（多個胞相鄰）
  float s = 0.0;
  for (int m = 0; m < 27; m++) if (m != bi) s += exp(-8.0 * (d[m] - best));
  float edge = max(-log(max(s, 1e-6)) / 8.0, 0.0);
  float vtx = smoothstep(1.1, 2.6, s); // 頂點：暗徑交會處最暗、最寬
  // 暗徑：寬而柔的過渡（不是細輪廓線）；沿徑的深淺與寬度由低頻噪聲調變，局部斷開（真實暗徑非連續等深）
  float lnoise = 0.5 + 0.5 * gnoise(q * 1.3 + 4.4);
  float lw = (0.075 + 0.09 * lnoise) * (1.0 + 1.3 * vtx);
  // 高斯剖面：胞界處平滑（不是 V 形折痕或細輪廓線），暗徑呈柔和的寬帶
  float lane = exp(-edge * edge / (0.9 * lw * lw)) * (0.5 + 0.5 * lnoise);
  float laneDepth = 0.55 + 0.35 * vtx + 0.1 * lnoise;
  // 米粒內部：中心亮、向暗徑逐漸變暗；亮度不對稱（上湧流在一側較亮），非完美圓頂
  float asym = dot(normalize(bestPt + 1e-4), normalize(hash33(floor(q) + 3.0) * 2.0 - 1.0 + 1e-3));
  float dome = smoothstep(0.0, 0.7, edge) * (0.55 + 0.45 * exp(-bestR * bestR / 0.16)) * (1.0 + 0.12 * asym * bestR);
  float core = (0.45 + 0.75 * bestH) * (0.35 + 0.65 * bestLife);
  float c = mix(-0.2 + 0.62 * core * dome + 0.06, -laneDepth, lane);
  // 米粒內部的低頻亮度起伏（上湧流不均）
  c += 0.07 * gnoise(q * 1.1 + 31.0) * (1.0 - lane);
  // 生命週期：年輕米粒均勻明亮；老米粒（L 大）中心變暗並被暗紋切開（碎裂）
  float age = smoothstep(0.45, 0.95, bestL);
  c -= 0.2 * age * bestH * bestLife * exp(-bestR * bestR / 0.05);
  if (uCellLayers >= 2) {
    // 胞內細紋（示意）：沿流向略拉長的小尺度亮度紋理
    c += 0.13 * fbmLod(q * vec3(2.4, 3.2, 2.8) + 2.0, uOctaves, gf * 2.8, fw) * (1.0 - 0.7 * lane);
    // 碎裂暗紋：噪聲零交線；老米粒更明顯
    float nz = gnoise(q * 1.9 + 21.0);
    c -= (0.07 + 0.2 * age) * exp(-nz * nz / 0.014) * smoothstep(0.08, 0.3, edge) * lodW(gf * 1.9 * 6.0 * fw);
    // 暗徑內的亮點（磁亮點／窄亮絲，示意）
    float bp = smoothstep(0.5, 0.82, gnoise(q * 2.6 + 9.0)) * lane * lodW(gf * 5.0 * fw);
    c += 0.32 * bp;
  }
  return c;
}

// 黑子場：回傳 x＝亮度倍率（1＝光球）、y＝覆蓋度（0–1，用來壓抑米粒）。本影／半影／絲狀結構皆為 concept 示意
vec2 sunspots(vec3 dir, float fw) {
  float inten = 1.0;
  float cover = 0.0;
  for (int i = 0; i < 24; i++) {
    if (i >= uSpotCount) break;
    vec4 A = uSpotA[i];
    float R = A.w * uSpotScale;
    vec3 v = dir - A.xyz;
    float r0 = length(v);
    if (r0 > 1.9 * R) continue;
    // 像素足跡：半影小於約 1.5 像素時淡出（避免遠距離閃爍）
    float vis = smoothstep(0.4, 1.6, R / fw);
    if (vis <= 0.0) continue;
    vec4 B = uSpotB[i];
    vec3 t1 = normalize(cross(A.xyz, vec3(0.0, 1.0, 0.0)));
    vec3 t2 = cross(A.xyz, t1);
    vec2 lp = vec2(dot(v, t1), dot(v, t2)) / R; // 以半影半徑歸一的局部座標
    // 不規則的外形：低頻＋中頻噪聲扭曲半徑（不是正圓）
    float rr0 = length(lp) * (1.0 + 0.22 * gnoise(vec3(lp * 1.2, B.y)) + 0.09 * gnoise(vec3(lp * 3.1, B.y + 7.0)));
    if (rr0 > 1.3) continue;
    float th = atan(lp.y, lp.x);
    // 絲狀結構略為扭轉（螺旋）：角度隨半徑偏移，並讓不同絲的長度不同
    float tw = th + 0.28 * gnoise(vec3(rr0 * 1.7, B.y, 2.0)) + 0.12 * (rr0 - 0.5);
    vec2 cs = vec2(cos(tw), sin(tw));
    float fil = gnoise(vec3(cs * 13.0, rr0 * 2.2 + B.y + 0.6 * sin(TAU * uPhase.x))) * 0.6
              + gnoise(vec3(cs * 29.0, rr0 * 3.6 + B.y * 1.7)) * 0.4;
    // 外緣被絲尖撕裂（不是平滑圓邊）
    float rr = rr0 + 0.07 * fil * smoothstep(0.6, 1.0, rr0);
    if (rr > 1.2) continue;
    float ur = B.x;
    float penMask = 1.0 - smoothstep(0.93, 1.0, rr);
    float rrU = length(lp) * (1.0 + 0.3 * gnoise(vec3(lp * 2.3, B.y + 13.0)) + 0.12 * gnoise(vec3(lp * 5.7, B.y + 17.0)));
    float umbMask = 1.0 - smoothstep(ur * 0.9, ur * 1.0, rrU);
    // 半影：徑向絲狀結構（沿徑向拉長；角向高頻），內側較暗偏紅、外側較亮；緩慢演化
    float filW = (uCellLayers >= 1) ? lodW(13.0 * fw / (R * 0.7)) : 0.0;
    // 半影：內側暗紅、外側較亮；亮暗絲交錯（對比大）＋低頻不均
    float patchN = gnoise(vec3(lp * 1.6, B.y + 5.0));
    float penI = mix(0.42, 0.88, smoothstep(ur, 1.0, rr)) * (1.0 + (0.34 * fil + 0.1 * patchN) * filW);
    // 本影：暗紅，含低頻斑駁、本影點（umbral dots）與偶發光橋（light bridge）
    float dots = smoothstep(0.58, 0.82, gnoise(vec3(lp * 10.0, B.y + 3.0))) * lodW(10.0 / max(R / fw, 1.0)) * (uCellLayers >= 2 ? 1.0 : 0.0);
    float bridge = exp(-pow(gnoise(vec3(lp * 1.8, B.y + 11.0)), 2.0) / 0.006) * step(0.6, fract(B.y * 0.137)) * smoothstep(0.1, 0.35, rr / ur);
    float mott = 0.5 + 0.5 * gnoise(vec3(lp * 4.2, B.y + 9.0)) + 0.4 * gnoise(vec3(lp * 9.0, B.y + 21.0));
    float rn = rrU / ur;
    float umbI = 0.07 + 0.12 * rn * rn + 0.07 * mott + 0.16 * dots + 0.32 * bridge;
    float sI = mix(1.0, penI, penMask);
    sI = mix(sI, umbI, umbMask);
    sI = mix(1.0, sI, vis);
    inten = min(inten, sI);
    cover = max(cover, max(umbMask, penMask * (0.55 + 0.4 * (1.0 - smoothstep(0.6, 1.0, rr)))) * vis);
  }
  return vec2(inten, cover);
}

// 光斑／活動區亮網：活動區周圍的亮色網絡；臨邊（muu 小）對比最大，近日面中心幾乎看不見（觀看熱壁的幾何效應，approx）
float faculae(vec3 dir, float mu, float fw) {
  float f = 0.0;
  for (int i = 0; i < 8; i++) {
    if (i >= uRegionCount) break;
    vec4 Rg = uRegion[i];
    float x = length(dir - Rg.xyz) / (Rg.w * uSpotScale);
    if (x > 1.0) continue;
    float w = 1.0 - smoothstep(0.2, 1.0, x);
    float net = smoothstep(-0.25, 0.35, fbmLod(dir * 120.0 + Rg.xyz * 11.0, 3, 120.0, fw) + 0.3 * gnoise(dir * 420.0) * lodW(420.0 * fw));
    f += w * (0.3 + 0.7 * net);
  }
  float limbBoost = 0.18 + 1.5 * pow(1.0 - mu, 1.4);
  return f * limbBoost;
}

vec3 neutralTone(vec3 c) {
  float peak = max(c.r, max(c.g, c.b));
  float start = 0.8;
  if (peak < start) return c;
  float d = 1.0 - start;
  float np = 1.0 - d * d / (peak + d - start);
  c *= np / peak;
  float g = 1.0 - 1.0 / (0.15 * (peak - np) + 1.0);
  return mix(c, vec3(np), g);
}
void main() {
  #include <logdepthbuf_fragment>
  vec3 dir = normalize(vDir);
  // 像素足跡（P1C.1）：length(fwidth) 在臨邊受透視壓縮方向主導，使米粒在近臨邊大面積提早淡成平滑區；
  // 改用兩軸足跡的幾何平均（日面中央等方向時與原值相同：×√2）
  float fw = max(sqrt(length(dFdx(dir)) * length(dFdy(dir))) * 1.4142, 1e-7);
  vec3 N = normalize(vViewNormal);
  float mu = clamp(dot(N, normalize(-vViewPos)), 0.0, 1.0);

  // 大尺度（超米粒／中米粒）亮度起伏：連續光譜下對比僅數個百分點
  vec3 flow = 0.5 * vec3(sin(TAU * uPhase.x), cos(TAU * uPhase.x), sin(TAU * uPhase.y + 1.3));
  float large = 0.085 * fbmLod(dir * 6.0 + flow * 0.05, 4, 6.0, fw) + 0.06 * fbmLod(dir * 46.0 + flow * 0.2, 3, 46.0, fw);

  // 米粒（各候選方案只有這裡不同）
  float gf = uGranuleFreq / max(uTeachScale, 1.0);
  float c = 0.0;
  if (uCellLayers >= 2) {
    // Batch M：尺度階梯。米粒未解析時不再淡成單一色塊，而是改畫「放大一到數個倍頻」的胞狀對流圖樣
    // （相鄰兩階交叉淡化；胞格在畫面上維持約 6–12 像素），對比隨放大倍率遞減。
    // 物理上對應中米粒／超米粒尺度的對流胞，但白光下的真實對比遠低於此處——屬 concept 示意，不是觀測影像。
    float L = max(log2(max(gf * fw * 4.0, 1e-4)), 0.0);
    float k0 = floor(L);
    float f = L - k0;
    float s0 = exp2(-k0);
    c = granulation(dir * (gf * s0), gf * s0, fw) * (1.0 - f);
    if (f > 0.002) c += granulation(ROT * dir * (gf * s0 * 0.5) + 13.7, gf * s0 * 0.5, fw) * f;
    c /= sqrt(f * f + (1.0 - f) * (1.0 - f));
    // 全日面（L≈4）時只留下細緻的橘皮質感，不出現放大的胞格圖案
    c *= mix(1.0, 0.13, smoothstep(0.0, 3.2, L));
    // 對比不均勻：大尺度調變（部分區域胞格清楚、部分較平），避免整面等強度的卵石紋
    c *= 0.72 + 0.5 * fbmLod(dir * 5.0 + 17.0, 3, 5.0, fw);
    // 臨邊：胞格被透視壓扁，對比降低（真實米粒在臨邊也因視線斜穿而對比下降）
    c *= 0.35 + 0.65 * smoothstep(0.05, 0.45, mu);
  } else {
    float vis = lodW(gf * fw * 0.9); // 低畫質：米粒小於約 2.5 像素時淡出到平均亮度
    if (uCellLayers >= 1 && vis > 0.0) c = vis * granulation(dir * gf, gf, fw);
  }

  // 黑子與活動區（P1B）：黑子壓抑米粒；光斑在臨邊增亮
  vec2 sp = (uSpotCount > 0) ? sunspots(dir, fw) : vec2(1.0, 0.0);
  c *= (1.0 - 0.92 * sp.y);
  float fac = (uRegionCount > 0) ? faculae(dir, mu, fw) : 0.0;
  // 全日面的微弱網絡（示意，臨邊較明顯）
  float net0 = smoothstep(0.15, 0.55, fbmLod(dir * 38.0 + 3.1, 3, 38.0, fw)) * pow(1.0 - mu, 2.0) * smoothstep(0.0, 0.08, mu);
  float I = (1.0 + c) * (1.0 + large) * sp.x + 0.12 * net0 + 0.22 * fac;

  // 溫度色：暗處偏紅（各通道不同的響應），HDR
  vec3 base = vec3(0.57, 0.345, 0.095); // 線性值；乘 uGain(1.95) 後日心約 (1.09, 0.56, 0.12)：日心落在色調映射的線性段，肢體昏暗才不被壓平；亮米粒（HDR）才進入 Bloom
  vec3 col = base * vec3(pow(max(I, 0.0), 1.0), pow(max(I, 0.0), 1.5), pow(max(I, 0.0), 2.0));
  // 肢體昏暗（二次律，各通道係數為示意值 approx，待查證）
  float x = 1.0 - mu;
  vec3 limb = 1.0 - vec3(0.50, 0.74, 0.90) * x - vec3(0.30, 0.20, 0.08) * x * x;
  col *= max(limb, 0.0);
  col *= uGain * (1.0 - 0.3 * uDimming);
  if (uInternalTone > 0.5) col = neutralTone(col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;
