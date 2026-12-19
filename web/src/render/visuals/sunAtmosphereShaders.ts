/**
 * 太陽大氣著色器（SpaceLab P1C）：色球層、非均勻日冕、日冕環、日珥／暗紋。
 * **全部為 `concept`（外觀示意）**：形態參考 SDO/AIA 171 Å（日冕環）、304 Å（色球、日珥）與日全食白光日冕，
 * 但亮度比例、顏色、動態速度皆為藝術化示意，不是輻射轉移或 MHD 模擬。
 *
 * 架構：
 * 1. `ATMO_MARCH_*`：在半解析度浮點 RT 中，以外殼球（背面）覆蓋日冕範圍，逐像素 ray march。
 *    - 光線與光球（r=1）解析求交，進入光球即終止 → 光球遮擋其後方的日冕／日珥。
 *    - 日冕：單段步進，取樣點集中在最近點（臨邊）附近；強度＝徑向密度×磁場對齊的細絲。
 *      細絲座標＝沿「偶極＋源面」混合場線守恆的足點位置（q＝sin²θ／min(r, Rs)），
 *      使細絲沿閉合場線成拱、在源面外沿徑向（冕流／極羽），而非等向噪聲光暈。
 *    - 日冕環與日珥：每條圓弧有包圍球，只在光線穿過包圍球的區間內細步進（與日冕步數無關），
 *      薄結構不會因大步長而漏取樣；日珥同時發光與吸收（日面前方即呈暗紋）。
 *    - 色球層：以臨邊衝擊參數解析積分（指數大氣），乘上針狀物（spicule）紋理，不靠步進取樣。
 *    - 輸出：rgb＝預乘發光、a＝1−透射率；光線命中光球的像素 a 加 2 作為旗標（供深度感知上採樣）。
 * 2. `ATMO_COMPOSITE_*`：主場景中以同一外殼網格合成，4 點雙線性上採樣只採用「命中光球與否」相同的樣本，
 *    避免日面邊緣的光暈滲漏；混合式 dst = dst·T + E（ONE, ONE_MINUS_SRC_ALPHA）。
 */

const NOISE = /* glsl */ `
const float TAU = 6.2831853;
const float PI = 3.14159265;
vec3 hash33(vec3 p3) {
  p3 = fract(p3 * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yxx) * p3.zyx);
}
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
// 細絲：脊狀噪聲（0–1，細亮線）
float ridge(vec3 p, float sharp) { return pow(clamp(1.0 - abs(gnoise(p)), 0.0, 1.0), sharp); }
// 流動噪聲：兩層錯相位交叉淡化，週期無縫（ph 為 0–1 循環相位）
float flowRidge(vec3 p, vec3 flowDir, float ph, float sharp) {
  float f0 = fract(ph);
  float f1 = fract(ph + 0.5);
  float w0 = 1.0 - abs(2.0 * f0 - 1.0);
  return w0 * ridge(p + flowDir * f0, sharp) + (1.0 - w0) * ridge(p + flowDir * f1 + vec3(17.1, 5.3, 9.7), sharp);
}
vec2 raySphere(vec3 ro, vec3 rd, float R) {
  float b = dot(ro, rd);
  float c = dot(ro, ro) - R * R;
  float h = b * b - c;
  if (h < 0.0) return vec2(1e9, -1e9);
  h = sqrt(h);
  return vec2(-b - h, -b + h);
}
`;

export const ATMO_VERTEX = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vObj;
void main() {
  vObj = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}
`;

/** 最大圓弧數（日冕環＋日珥），每條 5 個 vec4。 */
export const MAX_ARCS = 20;

export const ATMO_MARCH_FRAGMENT = /* glsl */ `
precision highp float;
varying vec3 vObj;
uniform vec3 uCamObj;
uniform float uOuter;
uniform int uSteps;        // 日冕步數
uniform int uArcSteps;     // 每條圓弧區間的步數
uniform int uOctaves;      // 日冕細絲層數（1–3）
uniform vec3 uPhase;       // 視覺時鐘相位（0–1，整數週期）
uniform vec3 uDipole;      // 全域偶極軸（物件座標）
uniform float uExposure;
uniform float uPixelAngle; // 每個 RT 像素對應的視角（弧度），供細節 LOD
uniform int uArcCount;
uniform vec4 uArcs[${MAX_ARCS * 5}];
${NOISE}

const float RS = 2.5;           // 源面半徑（太陽半徑；PFSS 慣用值 2.5，approx）
const vec3 COL_CORONA = vec3(1.0, 0.92, 0.80);  // 白光日冕：光球光的散射（偏暖白，示意）
const vec3 COL_LOOP = vec3(1.0, 0.74, 0.42);    // 日冕環：藝術化暖金色（非單一波段的真實顏色）
const vec3 COL_HALPHA = vec3(1.0, 0.26, 0.36);  // 色球：Hα 656 nm 為主的粉紅（示意）
const vec3 COL_PROM = vec3(1.0, 0.30, 0.27);
const float FILAMENT_WHITE_LIGHT = 0.10; // 白光下暗條的吸收比例（示意；Hα 視圖應為 1）    // 日珥：Hα 紅（略偏橘，示意）

// 日冕形態（P1C.1）：內冕陡降層改為解析線積分（見 main），此處只回傳「步進部分」（盔狀冕流、冕流柄、極羽），
// 並以 out 參數回傳該點的角度／細絲調制（供內冕解析積分使用）。
float belt(vec3 foot) {
  vec3 drift = 0.35 * vec3(cos(TAU * uPhase.z), sin(TAU * uPhase.z), 0.0);
  // 冕流帶只在少數經度明顯：門檻提高並取次方，其餘經度明顯變暗（方向性冕流）
  return pow(smoothstep(-0.25, 0.85, gnoise(foot * 1.3 + drift + 3.0)), 1.6);
}
vec3 footOf(vec3 p, float r, out float q) {
  vec3 d = p / r;
  float ct = dot(d, uDipole);
  float s2 = max(1.0 - ct * ct, 1e-5);
  q = s2 / min(r, RS);                              // 沿場線守恆量（偶極內、源面外為徑向）
  vec3 perp = (d - ct * uDipole) * inversesqrt(s2);
  return perp * sqrt(min(q, 1.0)) + uDipole * sqrt(max(1.0 - q, 0.0)); // 場線足點（南北對稱）
}
float strandsAt(vec3 foot, float r, float lod) {
  vec3 fp = foot * 14.0 + vec3(0.0, 0.0, r * 0.5) + 0.12 * vec3(sin(TAU * uPhase.y), cos(TAU * uPhase.y), 0.0);
  // 細絲密度本身不均勻：低頻遮罩讓部分區域細絲密集、部分稀疏
  float density = smoothstep(-0.45, 0.55, gnoise(foot * 4.5 + 21.0));
  float sC = 0.18 + (0.5 + 1.1 * density) * ridge(fp, 3.0);
  if (uOctaves >= 2) sC *= mix(1.0, 0.45 + 1.1 * ridge(fp * 2.7 + 7.0, 4.0), lod);
  if (uOctaves >= 3) sC *= mix(1.0, 0.65 + 0.7 * ridge(fp * 7.1 + 2.0, 4.0), lod * lod);
  return sC;
}
float coronaEmit(vec3 p, float r, float lod) {
  float q;
  vec3 foot = footOf(p, r, q);
  float closed = smoothstep(0.37, 0.47, q);
  float sheet = exp(-pow((0.4 - min(q, 0.4)) / 0.045, 2.0)) * smoothstep(1.25, 2.3, r); // 冕流柄
  float bl = belt(foot);
  float helmet = closed * 0.075 * exp(-(r - 1.0) / 0.34) * (0.08 + 1.8 * bl);
  float stalk = sheet * 0.08 * pow(r, -2.2) * (0.05 + 2.2 * bl);
  float plume = (1.0 - closed) * 0.009 * exp(-(r - 1.0) / 0.45);
  float sH = 0.1 + 1.8 * ridge(foot * 30.8 + vec3(11.0, 0.0, r * 0.4), 6.0);
  // Batch M（V-01）：步進部分的細絲對比降低——逐點取樣的脊狀噪聲在近距離呈蟲狀煙紋；
  // 盔狀冕流改為以平滑密度為主、細絲只作輕微調制（放射狀細紋仍由內冕解析積分提供）。
  return (helmet + stalk) * mix(0.75, strandsAt(foot, r, lod), 0.28) + plume * mix(0.6, sH, 0.5);
}
// 內冕（陡降層）在某點的角度×細絲調制（乘上解析線積分）
float innerShape(vec3 p, float r, float lod) {
  float q;
  vec3 foot = footOf(p, r, q);
  float closed = smoothstep(0.37, 0.47, q);
  return mix(0.14, 1.0, closed) * (0.3 + 1.1 * belt(foot)) * strandsAt(foot, r, lod);
}

// 一條圓弧（日冕環／日珥）在點 p 的密度；kind 0＝環、1＝薄片日珥、2＝扭轉拱
float arcDensity(int i, vec3 p, float r, float kind, float lod) {
  vec4 A0 = uArcs[i * 5];
  vec4 A1 = uArcs[i * 5 + 1];
  vec4 A2 = uArcs[i * 5 + 2];
  vec4 A3 = uArcs[i * 5 + 3];
  vec3 q = p - A0.xyz;
  vec3 n = cross(A1.xyz, A2.xyz);
  float x = dot(q, A1.xyz);
  float y = dot(q, A2.xyz);
  float z = dot(q, n);
  float rho = length(vec2(x, y));
  // 以弧頂（+u）為 0 的極角，避免弧超過半圓時 atan 在 ±π 折返（會把高拱的一條腿截斷）
  float s01 = 0.5 - atan(x, y) / (PI - 2.0 * A1.w);
  // 日冕環的外股半徑較大，在 s01 超出 [0,1] 後才觸及表面：環以 r<1（光球）截止，不以 s01 截止
  if (r < 1.0 || s01 < (kind < 0.5 ? -0.3 : -0.02) || s01 > (kind < 0.5 ? 1.3 : 1.02)) return 0.0;
  float seed = A3.y;
  float edge = smoothstep(0.0, 0.05, s01) * smoothstep(1.0, 0.95, s01);
  if (kind < 0.5) {
    // 日冕環：環束由多股高度不同的細環組成（徑向巢狀＋側向錯開），每股亮度沿長度起伏；足點較亮
    float wl = A3.x;
    // Batch M：環束不再是一片平面圓盤——沿弧長做側向擺動（S 形）與徑向起伏，
    // 側看不會是筆直光束，沿軸看不會是同心圓。
    float sw = sin(s01 * 4.3 + seed * 2.7) + 0.5 * sin(s01 * 9.1 + seed * 5.3);
    // 只在 High 以上（uOctaves ≥ 2）啟用：擺動需要加厚裁切板，Medium（內顯／軟體渲染預設）維持原本的步進成本
    float cl = (z + (uOctaves >= 2 ? wl * 0.85 * sw : 0.0)) / wl;
    if (abs(cl) > 1.25) return 0.0;
    float cr = (rho - A0.w + A2.w * 0.9 * sin(s01 * 5.7 + seed * 1.9 + cl * 1.4)) / A2.w;
    if (abs(cr) > 3.2) return 0.0;
    float env = exp(-cr * cr * 0.5) * smoothstep(1.25, 0.6, abs(cl));
    // 細股：徑向×側向的脊狀噪聲，沿弧方向只緩慢變化 → 細長的股
    // 不對稱曲率：每股的半徑偏移沿長度線性＋低頻變化（股與股交錯，不再是同心圓）
    float sid = gnoise(vec3(cl * 2.1, cr * 0.45 + seed, 0.0));
    float warp = 3.2 * (s01 - 0.5) * sid + 1.1 * gnoise(vec3(s01 * 2.6, cl * 1.3, seed)) + 0.5 * gnoise(vec3(s01 * 7.0, cr, seed + 3.0));
    vec3 sc = vec3(cr * (0.75 + 0.5 * sid) + cl * 1.5 + warp + seed, cl * 2.3 - cr * 0.9, s01 * 1.7);
    float strands = ridge(sc, mix(3.0, 9.0, lod));
    // 每股的亮度沿長度變化（加熱不均），並有沿環流動的亮點
    float along = 0.15 + 1.1 * smoothstep(-0.35, 0.75, gnoise(vec3(cr * 1.5 + seed, cl * 1.5, s01 * 4.0)));
    // 局部寬度：部分股段變細變暗
    env *= 0.55 + 0.45 * smoothstep(-0.6, 0.3, gnoise(vec3(s01 * 3.0, seed, 5.0)));
    float pulse = 0.75 + 0.6 * flowRidge(vec3(s01 * 5.0, cr * 1.2 + cl, seed), vec3(1.4, 0.0, 0.0), uPhase.x * 2.0, 3.0);
    float foot = 1.0 + 1.2 * (1.0 - smoothstep(0.0, 0.16, min(abs(s01), abs(1.0 - s01))));
    // 高處較稀薄：亮度由足點向弧頂遞減（足點最亮），弧頂不再是一圈等亮的環
    float apexFade = mix(1.0, 0.16, smoothstep(0.08, 0.5, 0.5 - abs(s01 - 0.5)));
    return env * strands * along * pulse * foot * apexFade * smoothstep(1.0, 1.004, r) * 1.6;
  }
  if (kind < 1.5) {
    // 靜態日珥（hedgerow）：直立、略彎曲的薄片，內部為垂直細絲，物質沿細絲下流
    float wl = A3.x;
    float sway = 0.6 * wl * sin(TAU * (uPhase.y + seed * 0.01));
    float zw = z - 1.6 * wl * gnoise(vec3(x * 9.0, y * 6.0, seed)) - sway;
    float hApex = length(A0.xyz + A2.xyz * A0.w) - 1.0;
    float h = (r - 1.0) / max(hApex, 1e-3);
    float lat = exp(-pow(zw / wl, 2.0) * 1.2);
    if (lat < 0.01) return 0.0;
    lat *= 0.45 + 0.9 * smoothstep(-0.4, 0.6, gnoise(vec3(x * 40.0, h * 3.0, z * 90.0 + seed))); // 側向厚度內的團塊
    float top = smoothstep(0.0, 0.22, (A0.w - rho) / max(hApex, 1e-3) - 0.1 + 0.32 * gnoise(vec3(x * 14.0, seed, 1.0)) + 0.12 * gnoise(vec3(x * 60.0, seed, 2.0)));
    float threads = flowRidge(vec3(x * 130.0 + seed, h * 2.2, zw * 45.0), vec3(0.0, 0.9, 0.0), uPhase.x, mix(2.5, 7.0, lod));
    float knots = 0.15 + 1.3 * smoothstep(-0.2, 0.8, gnoise(vec3(x * 22.0, h * 4.0 + seed, z * 20.0)));
    float barbs = 1.0 + 0.6 * smoothstep(0.5, 0.0, h);
    return lat * top * edge * threads * knots * barbs * 2.8;
  }
  // 扭轉拱日珥：磁通管＋螺旋細絲（粗細沿長度變化、局部斷開），物質由頂部沿兩腿排泄
  float w = A2.w * (0.75 + 0.45 * gnoise(vec3(s01 * 7.0, seed, 3.0)));
  float dR = rho - A0.w;
  float d = length(vec2(dR, z)) / w;
  if (d > 1.7) return 0.0;
  float prof = exp(-d * d * 2.0);
  float psi = atan(z, dR) + s01 * TAU * 1.6 + 0.4 * sin(TAU * uPhase.y);
  float drain = abs(s01 - 0.5) * 7.0;
  float threads = flowRidge(vec3(cos(psi) * 2.6 + d * 0.8, sin(psi) * 2.6, drain + seed), vec3(0.0, 0.0, 1.0), uPhase.x, mix(3.5, 9.0, lod));
  float clumps = smoothstep(-0.55, 0.65, gnoise(vec3(s01 * 14.0, d * 1.5, seed))) * 1.5;
  float gaps = smoothstep(-0.65, -0.2, gnoise(vec3(s01 * 5.0 + seed, 1.7, 0.0)));
  float knots = 0.6 + 0.9 * smoothstep(0.1, 0.8, gnoise(vec3(s01 * 30.0, psi, seed + 9.0)));
  return prof * (0.04 + threads * knots) * clumps * gaps * edge * 2.8;
}

void main() {
  vec3 ro = uCamObj;
  vec3 rd = normalize(vObj - uCamObj);
  vec2 tOut = raySphere(ro, rd, uOuter);
  vec2 tSun = raySphere(ro, rd, 1.0);
  bool hit = tSun.x < tSun.y && tSun.y > 0.0;
  float t0 = max(tOut.x, 0.0);
  float t1 = hit ? max(tSun.x, 0.0) : tOut.y;
  if (t1 <= t0) { gl_FragColor = vec4(0.0, 0.0, 0.0, hit ? 2.0 : 0.0); return; }
  // 每像素固定的抖動：P1C 用 interleaved gradient noise，上採樣後呈規律斜向網格（P1C.1 審查），改為雜湊白噪聲；不隨時間變化，避免閃爍
  float jit = hash33(vec3(gl_FragCoord.xy, 7.0)).x;
  float tc = clamp(-dot(ro, rd), t0, t1);
  float b = length(ro + rd * (-dot(ro, rd)));        // 衝擊參數（最近點半徑）
  vec3 tangentDir = normalize(ro + rd * (-dot(ro, rd)));

  // ── 日冕：兩半段，取樣點以平方律集中在最近點（臨邊／光球表面）附近 ──
  vec3 E = vec3(0.0);
  float corona = 0.0;
  int half_ = max(uSteps / 2, 2);
  for (int side = 0; side < 2; side++) {
    float L = side == 0 ? tc - t0 : t1 - tc;
    float sgn = side == 0 ? -1.0 : 1.0;
    if (L <= 1e-5) continue;
    for (int i = 0; i < 64; i++) {
      if (i >= half_) break;
      float x0 = float(i) / float(half_);
      float x1 = float(i + 1) / float(half_);
      float xm = mix(x0, x1, jit);
      float t = tc + sgn * L * xm * xm;
      float ds = L * (x1 * x1 - x0 * x0);
      vec3 p = ro + rd * t;
      float r = length(p);
      if (r < 1.0 || r > uOuter) continue;
      // 細節 LOD：此處細絲的視角大小與像素角比較
      float lod = clamp(1.6 - uPixelAngle * t * 60.0, 0.0, 1.0);
      corona += coronaEmit(p, r, lod) * ds * smoothstep(uOuter, uOuter * 0.82, r);
    }
  }

  // ── 日冕環與日珥：只在光線穿過各自包圍球的區間細步進 ──
  // 日面前方的發光（日冕、日珥）降低：白光中日冕比日面暗約百萬倍，此處為了讓日冕在太空背景可見已大幅誇張，
  // 若不降低會在日面上形成一層霧。臨邊（mu→0）恢復為 1，與日面外連續、不產生亮環。
  float veil = 1.0;
  if (hit) {
    float muHit = clamp(-dot(normalize(ro + rd * tSun.x), rd), 0.0, 1.0);
    veil = mix(1.0, 0.06, smoothstep(0.0, 0.3, muHit));
  }
  vec3 Ea = vec3(0.0);
  float T = 1.0;
  for (int k = 0; k < ${MAX_ARCS}; k++) {
    if (k >= uArcCount) break;
    vec4 B = uArcs[k * 5 + 4];
    float kind = uArcs[k * 5 + 3].w;
    vec2 tb = raySphere(ro - B.xyz, rd, B.w);
    float a0 = max(tb.x, t0);
    float a1 = min(tb.y, t1);
    if (a1 <= a0) continue;
    // 再以弧平面的厚度板（|z| < zMax）裁切區間：正面觀看時區間極短，步長足以解析薄片／細環
    vec3 nrm = cross(uArcs[k * 5 + 1].xyz, uArcs[k * 5 + 2].xyz);
    float zMax = kind < 0.5 ? uArcs[k * 5 + 3].x * (uOctaves >= 2 ? 2.9 : 1.25) : (kind < 1.5 ? uArcs[k * 5 + 3].x * 4.2 : uArcs[k * 5 + 2].w * 2.1);
    float dz = dot(rd, nrm);
    float z0 = dot(ro - uArcs[k * 5].xyz, nrm);
    if (abs(dz) > 1e-5) {
      float sa = (-zMax - z0) / dz;
      float sb = (zMax - z0) / dz;
      a0 = max(a0, min(sa, sb));
      a1 = min(a1, max(sa, sb));
    } else if (abs(z0) > zMax) continue;
    if (a1 <= a0) continue;
    float ds = (a1 - a0) / float(uArcSteps);
    float lod = clamp(1.6 - uPixelAngle * a0 * 300.0, 0.0, 1.0);
    float intensity = uArcs[k * 5 + 3].z;
    float loopSum = 0.0;
    for (int i = 0; i < 64; i++) {
      if (i >= uArcSteps) break;
      vec3 p = ro + rd * (a0 + (float(i) + jit) * ds);
      float r = length(p);
      float dens = arcDensity(k, p, r, kind, lod);
      if (dens <= 0.0) continue;
      if (kind < 0.5) {
        loopSum += dens * intensity * ds * 26.0;
      } else {
        // Batch M：日面前方的日珥（暗條）在白光下幾乎看不見（它是 Hα 等譜線的吸收特徵）；
        // 原本以全強度吸收 → 日面中央一條純黑橫痕。可見光視圖只保留很淡的暗影。
        float tau = dens * ds * 70.0 * (hit ? FILAMENT_WHITE_LIGHT : 1.0);
        // 低處較亮較熱（底部與日冕的過渡層）
        // 高密度核心偏白熱（HDR，進入 Bloom）；低處（與色球相接）較亮
        vec3 c = mix(COL_PROM, vec3(1.0, 0.72, 0.6), smoothstep(0.9, 2.2, dens));
        Ea += T * c * dens * intensity * ds * 34.0 * veil * (1.0 + 0.5 * smoothstep(1.05, 1.0, r));
        T *= exp(-tau);
      }
    }
    // 光學薄但側視路徑長時亮度軟飽和（P1C：側視像實心發光棒）
    if (loopSum > 0.0) Ea += T * COL_LOOP * veil * 0.55 * (1.0 - exp(-loopSum / 0.55));
  }

  // ── 色球層：指數大氣的解析線積分 × 針狀物紋理 ──
  const float HC = 0.0042;      // 發光標高（太陽半徑）≈ 3 Mm（示意）
  float chromo = 0.0;
  float spLod = clamp(1.4 - uPixelAngle * max(tc, 0.1) * 500.0, 0.0, 1.0);
  if (!hit) {
    float hgt = b - 1.0;
    if (hgt < 12.0 * HC) {
      // 高度兩尺度變化：大尺度（網絡邊界處較高）＋單根針狀物
      float rim = 0.5 + 0.5 * gnoise(tangentDir * 45.0 + 4.0);
      float spicTop = HC * (1.6 + 2.6 * rim + 2.2 * (0.5 + 0.5 * gnoise(tangentDir * 520.0 + vec3(0.0, 0.0, uPhase.x * 4.0))));
      float bright = 0.45 + 1.0 * smoothstep(0.2, 0.8, 0.5 + 0.5 * gnoise(tangentDir * 70.0 + 9.0));
      float spic = mix(0.6, (0.12 + 1.5 * ridge(tangentDir * 900.0 + vec3(hgt * 120.0, 0.0, 0.0), 4.0)) * smoothstep(spicTop, spicTop * 0.5, hgt), spLod);
      chromo = sqrt(TAU * HC) * exp(-hgt / (HC * (0.8 + 0.7 * rim))) * spic * bright;
    }
  } else {
    float mu = clamp(-dot(normalize(ro + rd * tSun.x), rd), 0.02, 1.0);
    chromo = HC / mu * 0.5 * smoothstep(0.35, 0.0, mu); // 只在臨邊附近（日面上的色球在白光中不可見）
  }

  // 內冕陡降層（標高 HI）解析線積分：日面外 ≈ sqrt(2π HI b)·exp(−(b−1)/HI)；日面上取前半段並封頂，臨邊連續
  const float HI = 0.065;
  float innerLos;
  vec3 pRep;
  if (!hit) { innerLos = sqrt(TAU * HI * b) * exp(-(b - 1.0) / HI); pRep = tangentDir * max(b, 1.0); }
  else {
    vec3 ps = ro + rd * tSun.x;
    float muS = clamp(-dot(normalize(ps), rd), 0.0, 1.0);
    innerLos = min(HI / max(muS, 1e-3), 0.5 * sqrt(TAU * HI)); pRep = ps * 1.001;
  }
  float lodRep = clamp(1.6 - uPixelAngle * max(tc, 0.05) * 60.0, 0.0, 1.0);
  // 細絲調制沿視線取 3 點平均（單點取樣會在畫面上形成蠕蟲狀紋理；沿視線積分應使細絲呈放射／拱狀條紋）
  // 日面外：細絲只依位置角取樣（固定在 1.08 R☉ 的足點），隨衝擊參數不變 → 放射狀條紋（日全食內冕的外觀），
  // 不再出現單點取樣的煙霧／蠕蟲紋理（P1C.1 第二輪）
  // Batch M（V-01 根因，隔離實驗 exp-sun-nostrands）：近距離時透視使 tangentDir 隨衝擊參數改變，
  // 細絲圖樣成為二維的脊狀噪聲 → 蟲狀煙紋。改用「繞相機—日心軸的位置角」取樣：圖樣只隨位置角變化，
  // 任何距離都是放射狀條紋。
  vec3 axisC = normalize(-ro);
  vec3 paDir = tangentDir - axisC * dot(tangentDir, axisC);
  paDir = normalize(paDir + 1e-5 * tangentDir);
  float shp = hit ? innerShape(pRep, length(pRep), lodRep) : innerShape(paDir * 1.08, 1.08, lodRep);
  corona += 0.34 * innerLos * shp * (b < uOuter ? 1.0 : 0.0);
  vec3 Ec = COL_CORONA * corona;
  vec3 Eh = COL_HALPHA * chromo * 1.5; // Batch M：白光視圖下色球只是很淡的粉紅邊（原 3.2 形成整圈洋紅描邊）
  // 合成：日珥在前方遮住後方日冕（近似：日冕約一半位於日珥之後）
  vec3 col = (Ea + (Ec * veil + Eh) * (0.5 + 0.5 * T)) * uExposure;
  float alpha = 1.0 - T;
  gl_FragColor = vec4(col, alpha + (hit ? 2.0 : 0.0));
}
`;

export const ATMO_COMPOSITE_FRAGMENT = /* glsl */ `
precision highp float;
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec3 vObj;
uniform vec3 uCamObj;
uniform sampler2D uAtmo;
uniform vec2 uAtmoSize;      // RT 像素數
uniform vec2 uInvViewport;   // 1／主 RT 像素數
uniform vec3 uCamFwdObj;     // 相機前方（物件座標，單位向量）
uniform float uObjScale;     // 物件座標 1 單位＝多少場景單位（太陽半徑）
uniform float uOuter;
vec2 rs(vec3 ro, vec3 rd, float R) {
  float b = dot(ro, rd);
  float h = b * b - (dot(ro, ro) - R * R);
  if (h < 0.0) return vec2(1e9, -1e9);
  h = sqrt(h);
  return vec2(-b - h, -b + h);
}
void main() {
  vec3 rd = normalize(vObj - uCamObj);
  vec2 tS = rs(uCamObj, rd, 1.0);
  bool hit = tS.x < tS.y && tS.y > 0.0;
  // 深度（P1C.1）：合成片段的深度＝大氣的代表深度（命中光球→光球表面；否則→外殼出口），
  // 一律做深度測試：任何比它近的不透明天體（行星）會遮住大氣；相機在外殼內也成立（P1C 為關閉深度測試）。
  #if defined( USE_LOGARITHMIC_DEPTH_BUFFER )
    float tRep = hit ? max(tS.x, 0.0) * 0.999 : rs(uCamObj, rd, uOuter).y;
    float wv = max(tRep * dot(rd, uCamFwdObj) * uObjScale, 1e-6);
    gl_FragDepth = log2(1.0 + wv) * logDepthBufFC * 0.5;
  #endif
  vec2 st = gl_FragCoord.xy * uInvViewport * uAtmoSize - 0.5;
  ivec2 i0 = ivec2(floor(st));
  vec2 f = fract(st);
  ivec2 mx = ivec2(uAtmoSize) - 1;
  vec4 acc = vec4(0.0);
  float wsum = 0.0;
  for (int k = 0; k < 4; k++) {
    ivec2 o = ivec2(k & 1, k >> 1);
    vec4 s = texelFetch(uAtmo, clamp(i0 + o, ivec2(0), mx), 0);
    bool sh = s.a >= 1.5;
    s.a -= sh ? 2.0 : 0.0;
    float w = (o.x == 1 ? f.x : 1.0 - f.x) * (o.y == 1 ? f.y : 1.0 - f.y);
    w *= (sh == hit) ? 1.0 : 1e-3;   // 深度感知：不混用「命中光球」與「未命中」的樣本
    acc += s * w;
    wsum += w;
  }
  acc /= max(wsum, 1e-6);
  gl_FragColor = vec4(max(acc.rgb, 0.0), clamp(acc.a, 0.0, 1.0));
}
`;
