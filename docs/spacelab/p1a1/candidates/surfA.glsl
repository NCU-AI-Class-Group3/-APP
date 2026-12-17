float granulation(vec3 p, float gf, float fw) {
  vec3 fl = 0.6 * vec3(sin(TAU * uPhase.z), cos(TAU * uPhase.z), sin(TAU * uPhase.y));
  vec3 q = vec3(gnoise(p * 0.7 + fl), gnoise(p * 0.7 + 5.2 - fl), gnoise(p * 0.7 + 9.7 + fl.zxy));
  vec3 r = p + 1.2 * q;
  vec3 s = vec3(gnoise(r * 1.3 + 3.3), gnoise(r * 1.3 + 7.1), gnoise(r * 1.3 + 1.9));
  float f = fbmLod(r + 0.8 * s, uOctaves, gf, fw);
  float ridge = 1.0 - abs(f);
  float lane = smoothstep(0.55, 0.95, ridge);
  return 0.22 * f - 0.35 * lane * (1.0 - smoothstep(0.0, 0.3, f));
}
