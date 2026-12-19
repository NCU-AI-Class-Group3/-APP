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
