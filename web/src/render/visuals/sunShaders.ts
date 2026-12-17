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
  vec3 q = p + 0.42 * vec3(gnoise(p * 0.4 + fl), gnoise(p * 0.4 + 4.3 - fl), gnoise(p * 0.4 + 8.1 + fl.yzx));
  q += 0.1 * vec3(gnoise(q * 2.1 + 1.1), gnoise(q * 2.1 + 6.6), gnoise(q * 2.1 + 3.7)) * lodW(gf * 2.1 * fw);
  vec3 ip = floor(q);
  vec3 fp = fract(q);
  float d[27];
  float best = 1e9, bestLife = 0.0, bestH = 0.0, bestR = 0.0;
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
    vec3 pt = g + 0.12 + 0.76 * hj + 0.18 * (L - 0.5) * (h * 2.0 - 1.0);
    float r = length(pt - fp);
    float dd = r - 0.22 * life * (0.6 + 0.8 * hj.x) + 0.5 * (1.0 - life);
    d[n] = dd;
    if (dd < best) { best = dd; bi = n; bestLife = life; bestH = hj.y; bestR = r; }
    n++;
  }
  // 平滑的「到胞界距離」：對其他胞做 log-sum-exp（無 F2 換手造成的折痕）
  float s = 0.0;
  for (int m = 0; m < 27; m++) if (m != bi) s += exp(-14.0 * (d[m] - best));
  float edge = max(-log(max(s, 1e-6)) / 14.0, 0.0);
  // 暗徑寬度沿胞界變化（真實暗徑約為米粒間距的 1/5–1/10）
  float lw = 0.03 + 0.045 * (0.5 + 0.5 * gnoise(q * 1.7 + 4.4));
  float lane = 1.0 - smoothstep(0.0, lw, edge);
  float core = (0.35 + 0.9 * bestH) * (0.3 + 0.7 * bestLife);
  // 米粒呈圓頂狀：中心亮、向胞界逐漸變暗；邊緣保留暗環過渡
  float dome = smoothstep(0.0, 0.6, edge) * (0.6 + 0.4 * exp(-bestR * bestR / 0.12));
  float c = mix(-0.24 + 0.62 * core * dome + 0.08 * dome, -0.58 - 0.14 * smoothstep(0.5, 1.0, lane), lane);
  // 大米粒中心變暗（「爆發米粒」示意）
  c -= 0.18 * smoothstep(0.55, 0.95, bestH) * bestLife * exp(-bestR * bestR / 0.03);
  if (uCellLayers >= 2) {
    // 胞內細紋與胞界亮點（示意）
    c += 0.16 * fbmLod(q * 2.6 + 2.0, uOctaves, gf * 2.6, fw) * (1.0 - 0.6 * lane);
    // 米粒內部的細暗紋（碎裂中的米粒；噪聲零交線，示意）
    float nz = gnoise(q * 1.9 + 21.0);
    c -= 0.14 * exp(-nz * nz / 0.012) * smoothstep(0.08, 0.3, edge) * lodW(gf * 1.9 * 6.0 * fw);
    float bp = smoothstep(0.45, 0.8, gnoise(q * 2.6 + 9.0)) * lane * lodW(gf * 5.0 * fw);
    c += 0.55 * bp;
  }
  return c;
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
  float fw = max(length(fwidth(dir)), 1e-7);
  vec3 N = normalize(vViewNormal);
  float mu = clamp(dot(N, normalize(-vViewPos)), 0.0, 1.0);

  // 大尺度（超米粒／中米粒）亮度起伏：連續光譜下對比僅數個百分點
  vec3 flow = 0.5 * vec3(sin(TAU * uPhase.x), cos(TAU * uPhase.x), sin(TAU * uPhase.y + 1.3));
  float large = 0.05 * fbmLod(dir * 9.0 + flow * 0.05, 4, 9.0, fw) + 0.035 * fbmLod(dir * 70.0 + flow * 0.2, 3, 70.0, fw);

  // 米粒（各候選方案只有這裡不同）
  float gf = uGranuleFreq / max(uTeachScale, 1.0);
  float c = 0.0;
  float vis = lodW(gf * fw * 0.9); // 米粒小於約 2.5 像素時淡出到平均亮度（未解析時只剩平均值）
  if (uCellLayers >= 1 && vis > 0.0) c = vis * granulation(dir * gf, gf, fw);

  // 光斑（示意）：只在臨邊附近顯現的網絡狀亮區
  float fac = smoothstep(0.15, 0.55, fbmLod(dir * 38.0 + 3.1, 3, 38.0, fw)) * pow(1.0 - mu, 2.0) * smoothstep(0.0, 0.08, mu);
  float I = (1.0 + c) * (1.0 + large) + 0.35 * fac;

  // 溫度色：暗處偏紅（各通道不同的響應），HDR
  vec3 base = vec3(0.56, 0.285, 0.06); // 線性值；乘 uGain(1.95) 後日心約 (1.09, 0.56, 0.12)：日心落在色調映射的線性段，肢體昏暗才不被壓平；亮米粒（HDR）才進入 Bloom
  vec3 col = base * vec3(pow(max(I, 0.0), 1.0), pow(max(I, 0.0), 1.5), pow(max(I, 0.0), 2.0));
  // 肢體昏暗（二次律，各通道係數為示意值 approx，待查證）
  float x = 1.0 - mu;
  vec3 limb = 1.0 - vec3(0.55, 0.72, 0.88) * x - vec3(0.25, 0.18, 0.10) * x * x;
  col *= max(limb, 0.0);
  col *= uGain * (1.0 - 0.3 * uDimming);
  if (uInternalTone > 0.5) col = neutralTone(col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;
