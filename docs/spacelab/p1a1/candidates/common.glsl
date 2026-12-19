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
