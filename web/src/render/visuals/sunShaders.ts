/**
 * 程序化太陽表面著色器（SpaceLab P1A）。**全部為 `concept` 視覺示意，不是觀測影像、也不是 MHD 模擬**：
 * - 外觀：3D 噪聲＋Worley 對流胞（以單位球方向為座標，無 UV 接縫）。胞尺度為示意放大（真實米粒約 1000 km，見 docs/spacelab）。
 * - 肢體昏暗 I(μ)=1−u(1−μ)：係數 u 為示意值（`approx`，**待查證**文獻值），逐通道不同以產生肢緣偏紅。
 * - 動畫由 `uPhase`（整數週期的 fract）以三角函數驅動，週期無縫。
 * - 細節以像素足跡（fwidth）淡出，避免遠距閃爍（aliasing）。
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
uniform float uDimming; // 近距離曝光補償（0..1）

float hash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}
vec3 hash33(vec3 p3) {
  p3 = fract(p3 * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yxx) * p3.zyx);
}
float vnoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash13(i), hash13(i + vec3(1,0,0)), f.x), mix(hash13(i + vec3(0,1,0)), hash13(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash13(i + vec3(0,0,1)), hash13(i + vec3(1,0,1)), f.x), mix(hash13(i + vec3(0,1,1)), hash13(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p, int oct) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 8; i++) {
    if (i >= oct) break;
    s += a * vnoise(p);
    p = p * 2.03 + vec3(1.7, 9.2, 3.1);
    a *= 0.5;
  }
  return s;
}
// Worley：回傳 (F1, F2, 胞 id 雜湊)；胞心隨相位沿三角函數振盪（週期無縫）
vec3 worley(vec3 p, float ph) {
  vec3 ip = floor(p);
  vec3 fp = fract(p);
  float f1 = 8.0, f2 = 8.0, id = 0.0;
  for (int k = -1; k <= 1; k++)
  for (int j = -1; j <= 1; j++)
  for (int i = -1; i <= 1; i++) {
    vec3 g = vec3(float(i), float(j), float(k));
    vec3 h = hash33(ip + g);
    vec3 pt = g + 0.5 + 0.42 * sin(6.2831853 * (ph + h));
    float d = dot(pt - fp, pt - fp);
    if (d < f1) { f2 = f1; f1 = d; id = h.x; }
    else if (d < f2) { f2 = d; }
  }
  return vec3(sqrt(f1), sqrt(f2), id);
}
float footprintFade(float freq, float fw) {
  float a = freq * fw; // 每像素占胞的比例
  return 1.0 - smoothstep(0.22, 0.6, a);
}
vec3 plasmaRamp(float h) {
  // 示意黑體色帶（暗徑 → 橘 → 金 → 近白）；HDR：h>0.8 超過 1
  vec3 c0 = vec3(0.10, 0.012, 0.002);
  vec3 c1 = vec3(0.62, 0.115, 0.012);
  vec3 c2 = vec3(1.00, 0.36, 0.045);
  vec3 c3 = vec3(1.25, 0.72, 0.22);
  vec3 c4 = vec3(1.55, 1.18, 0.62);
  vec3 c = mix(c0, c1, smoothstep(0.0, 0.25, h));
  c = mix(c, c2, smoothstep(0.2, 0.5, h));
  c = mix(c, c3, smoothstep(0.45, 0.8, h));
  c = mix(c, c4, smoothstep(0.78, 1.0, h));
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
  float fw = length(fwidth(dir));
  vec3 N = normalize(vViewNormal);
  float mu = clamp(dot(N, normalize(-vViewPos)), 0.0, 1.0);

  // 慢速渦動（對流「沸騰」）：由相位驅動的低頻位移
  vec3 drift = 0.35 * vec3(sin(6.2831853 * uPhase.x), cos(6.2831853 * uPhase.y), sin(6.2831853 * uPhase.z + 1.3));
  vec3 warp = vec3(fbm(dir * 3.0 + drift, 3), fbm(dir * 3.0 + drift + 7.1, 3), fbm(dir * 3.0 + drift + 13.7, 3)) - 0.5;
  vec3 q = dir + 0.16 * warp;

  // 低頻斑駁（大尺度亮暗不均）
  float mott = fbm(q * 5.0 + drift * 0.6, uOctaves);
  float h = 0.52 + 0.55 * (mott - 0.5);

  // convection cells (super/meso/granule; scales are exaggerated for legibility). Details fade to their MEAN (not to 1) with pixel footprint.
  float lane = 1.0;
  if (uCellLayers >= 1) {
    vec3 w = worley(q * 22.0, uPhase.x);
    float body = smoothstep(0.0, 0.55, w.y - w.x);
    float life = 0.8 + 0.2 * sin(6.2831853 * (uPhase.y * 2.0 + w.z));
    float fade = footprintFade(22.0, fw);
    h += fade * (0.20 * (body - 0.5) * life);
    lane *= mix(0.81, 0.62 + 0.38 * body, fade);
  }
  if (uCellLayers >= 2) {
    vec3 wp = vec3(vnoise(q * 60.0), vnoise(q * 60.0 + 5.2), vnoise(q * 60.0 + 9.4)) - 0.5;
    vec3 w = worley((q + 0.0075 * wp) * 80.0 + 3.7, uPhase.y);
    float body = smoothstep(0.0, 0.5, w.y - w.x);
    float life = 0.75 + 0.25 * sin(6.2831853 * (uPhase.z * 3.0 + w.z));
    float fade = footprintFade(80.0, fw);
    float tex = fbm(q * 380.0, 2) - 0.5;
    h += fade * (0.30 * (body - 0.5) * life + 0.10 * tex * footprintFade(380.0, fw));
    lane *= mix(0.74, 0.40 + 0.60 * pow(body, 0.8), fade);
  }
  if (uCellLayers >= 3) {
    vec3 wp = vec3(vnoise(q * 190.0), vnoise(q * 190.0 + 5.2), vnoise(q * 190.0 + 9.4)) - 0.5;
    vec3 w = worley((q + 0.0028 * wp) * 280.0 + 9.1, uPhase.z);
    float body = smoothstep(0.0, 0.45, w.y - w.x);
    float fade = footprintFade(280.0, fw);
    h += fade * 0.2 * (body - 0.5);
    lane *= mix(0.75, 0.5 + 0.5 * body, fade);
    if (uOctaves >= 7) h += footprintFade(900.0, fw) * 0.18 * (fbm(q * 900.0, 3) - 0.5);
  }

  h = clamp(h, 0.0, 1.0);

  // 細緻亮點（HDR 熱點，供 Bloom）
  float hot = pow(clamp(h, 0.0, 1.0), 4.0);
  vec3 col = plasmaRamp(h) * lane;
  col += hot * vec3(0.35, 0.2, 0.06);

  // 肢體昏暗（逐通道，u 為示意值，待查證）
  vec3 u = vec3(0.46, 0.64, 0.82);
  vec3 limb = 1.0 - u * (1.0 - mu);
  col *= limb;
  col *= uGain * (1.0 - 0.45 * uDimming);

  if (uInternalTone > 0.5) col = neutralTone(col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}
`;
