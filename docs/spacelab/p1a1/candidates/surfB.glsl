float granulation(vec3 p, float gf, float fw) {
  vec3 fl = 0.6 * vec3(sin(TAU * uPhase.z), cos(TAU * uPhase.z), sin(TAU * uPhase.y));
  vec3 w = vec3(gnoise(p * 0.5 + fl), gnoise(p * 0.5 + 4.3 - fl), gnoise(p * 0.5 + 8.1 + fl.yzx));
  vec3 q = p + 0.45 * w;
  float n1 = gnoise(q * 0.9);
  float n2 = gnoise(q * 0.9 * 1.7 + 11.3);
  float lanes = exp(-pow(n1 / 0.16, 2.0)) + 0.6 * exp(-pow(n2 / 0.12, 2.0)) * smoothstep(-0.2, 0.3, abs(n1));
  float body = smoothstep(0.0, 0.6, abs(n1));
  float tex = uCellLayers >= 2 ? fbmLod(q * 4.0, uOctaves, gf * 4.0, fw) : 0.0;
  return 0.20 * body + 0.06 * tex - 0.45 * clamp(lanes, 0.0, 1.0) - 0.05;
}
