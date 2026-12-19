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
