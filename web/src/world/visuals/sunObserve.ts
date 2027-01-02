import * as THREE from 'three';
import type { SunVisual } from '../../render/visuals/sunVisual';
import { buildRegions, type RegionInfo } from '../activeRegions';
import type { SunBand, SunCutaway } from '../sunObserveState';

/**
 * 主世界太陽的觀測外觀、內部剖面與活動區標示（E–L 17:00 輪；延遲載入，不進首屏 chunk）。
 *
 * 全部掛在既有太陽網格底下（同一個世界、同一台相機、跟著太陽自轉）：
 * - **Hα／EUV 合成外觀**：一層略高於光球的不透明球殼，依同一組活動區、黑子與日冕環／日珥足點畫出
 *   譜斑、暗條、色球網絡（Hα），或活動區磁環、冕洞、臨邊增亮（EUV）。白光模式下這層關閉，直接看原本的光球。
 *   `concept`：程序化合成、假色，不是儀器影像，亮度沒有物理定標。
 * - **內部剖面**：把光球網格換成缺一個楔形的球面，兩個切面依半徑著色（核心、輻射層、對流層；邊界取
 *   science/sun/interior.ts 的 0.25 與 0.713 R☉），可開關能量傳遞動畫（示意）並顯示探針半徑。
 *   關閉時換回原本的完整球面；相機、時鐘、觀測模式都不動。
 * - **活動區標示**：每個活動區一個細環（選取者加亮），位置就是黑子與光斑所在的同一個方向。
 */
const OVERLAY_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vObj;
varying vec3 vN;
varying vec3 vV;
void main() {
  vObj = normalize(position);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
  #include <logdepthbuf_vertex>
}`;

const NOISE = /* glsl */ `
float hash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vnoise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float fbm(vec3 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 7.1; a *= 0.5; }
  return s;
}`;

const OVERLAY_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform int uBand;
uniform float uTime;
uniform float uGain;
uniform int uRegionCount;
uniform vec4 uRegion[8];
uniform int uSpotCount;
uniform vec4 uSpot[24];
uniform int uFilCount;
uniform vec3 uFilA[8];
uniform vec3 uFilB[8];
uniform int uLoopCount;
uniform vec3 uLoopA[12];
uniform vec3 uLoopB[12];
varying vec3 vObj;
varying vec3 vN;
varying vec3 vV;
${NOISE}
// 球面上到大圓弧段 a→b 的角距離（弧度）
float segDist(vec3 p, vec3 a, vec3 b) {
  vec3 n = normalize(cross(a, b));
  float sp = dot(p, n);
  vec3 q = normalize(p - n * sp);
  if (dot(cross(a, q), n) >= 0.0 && dot(cross(q, b), n) >= 0.0) return asin(clamp(abs(sp), 0.0, 1.0));
  return min(acos(clamp(dot(p, a), -1.0, 1.0)), acos(clamp(dot(p, b), -1.0, 1.0)));
}
void main() {
  #include <logdepthbuf_fragment>
  vec3 p = normalize(vObj);
  float mu = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
  float plage = 0.0;
  float nearAr = 0.0;
  for (int i = 0; i < 8; i++) {
    if (i >= uRegionCount) break;
    float ang = acos(clamp(dot(p, uRegion[i].xyz), -1.0, 1.0));
    float w = ang / max(uRegion[i].w, 1e-3);
    plage += exp(-w * w / 2.6);
    nearAr = max(nearAr, exp(-w * w / 9.0));
  }
  vec3 col;
  if (uBand == 1) {
    // ---- Hα：色球網絡、譜斑、暗條、黑子、邊緣的針狀體 ----
    float net = fbm(p * 34.0 + vec3(0.0, uTime * 0.01, 0.0));
    float fibril = fbm(p * 130.0 + net * 2.0);
    float I = 0.50 + 0.34 * net + 0.20 * fibril;
    I += plage * (0.55 + 0.75 * fbm(p * 85.0 + 3.0));
    for (int i = 0; i < 24; i++) {
      if (i >= uSpotCount) break;
      float ang = acos(clamp(dot(p, uSpot[i].xyz), -1.0, 1.0));
      float r = uSpot[i].w;
      I *= mix(0.30, 1.0, smoothstep(r * 0.35, r * 0.55, ang)) * mix(0.72, 1.0, smoothstep(r * 0.8, r * 1.1, ang));
    }
    // 暗條：沿日珥足點連線、帶彎曲的細暗帶
    vec3 pw = normalize(p + 0.012 * (vec3(fbm(p * 22.0), fbm(p * 22.0 + 5.0), fbm(p * 22.0 + 9.0)) - 0.5));
    for (int i = 0; i < 8; i++) {
      if (i >= uFilCount) break;
      float d = segDist(pw, uFilA[i], uFilB[i]);
      I *= 1.0 - 0.78 * smoothstep(0.016, 0.005, d);
    }
    I *= 0.52 + 0.48 * pow(mu, 0.45);
    I += 0.55 * smoothstep(0.22, 0.0, mu) * (0.6 + 0.8 * fbm(p * 180.0 + vec3(uTime * 0.05)));
    col = mix(vec3(0.78, 0.07, 0.03), vec3(1.0, 0.42, 0.16), smoothstep(0.7, 1.8, I)) * I;
  } else {
    // ---- EUV：暗日面、活動區磁環、冕洞、臨邊增亮 ----
    float bg = 0.10 + 0.13 * fbm(p * 18.0 + vec3(uTime * 0.004)) + 0.06 * fbm(p * 64.0);
    float hole = smoothstep(0.98, 1.22, abs(asin(clamp(p.y, -1.0, 1.0))) + 0.32 * (fbm(p * 4.5) - 0.5));
    bg *= 1.0 - 0.8 * hole;
    float I = bg + plage * (0.16 + 0.50 * fbm(p * 46.0 + 1.7)) + 0.04 * nearAr;
    for (int i = 0; i < 12; i++) {
      if (i >= uLoopCount) break;
      float d = segDist(p, uLoopA[i], uLoopB[i]);
      float w = d / 0.0075;
      I += (1.3 + 0.5 * sin(uTime * 0.4 + float(i) * 1.7)) * exp(-w * w) + 0.18 * exp(-w * w / 10.0);
    }
    I *= 1.0 + 1.3 * pow(1.0 - mu, 3.0);
    col = mix(vec3(0.95, 0.66, 0.16), vec3(1.0, 0.97, 0.82), smoothstep(0.9, 2.2, I)) * I;
  }
  gl_FragColor = vec4(col * uGain, 1.0);
}`;

const CUT_VERT = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vP;
void main() {
  vP = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}`;

const CUT_FRAG = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
uniform float uTime;
uniform float uEnergy;
uniform float uProbe;
uniform float uCore;
uniform float uCz;
varying vec3 vP;
${NOISE}
void main() {
  #include <logdepthbuf_fragment>
  float r = length(vP);
  float a = atan(vP.y, length(vP.xz));          // 切面上的緯度角
  vec3 col;
  if (r < uCore) {
    // 核心：氫融合（質子－質子鏈）產生能量；越靠中心越亮
    float k = r / uCore;
    col = mix(vec3(1.9, 1.8, 1.55), vec3(1.5, 1.05, 0.42), k * k);
    col *= 1.0 + 0.10 * uEnergy * sin(uTime * 3.0 + vnoise(vP * 40.0) * 20.0);
  } else if (r < uCz) {
    // 輻射層：能量靠光子一再被吸收、再發射向外擴散（隨機行走）
    float k = (r - uCore) / (uCz - uCore);
    col = mix(vec3(1.35, 0.82, 0.26), vec3(0.95, 0.38, 0.08), k);
    vec2 g = vec2(r * 46.0, a * 30.0);
    vec2 cell = floor(g);
    float step_ = floor(uTime * 2.5 + hash3(vec3(cell, 1.0)) * 7.0);
    vec2 jit = vec2(hash3(vec3(cell, step_)), hash3(vec3(cell, step_ + 31.0)));
    float dot_ = smoothstep(0.16, 0.05, length(fract(g) - 0.2 - 0.6 * jit));
    col += uEnergy * dot_ * vec3(1.2, 1.0, 0.55) * step(0.55, hash3(vec3(cell, 9.0)));
  } else {
    // 對流層：熱電漿上升、冷卻後下沉（翻騰的對流胞）
    float k = (r - uCz) / (1.0 - uCz);
    float cellPhase = a * 16.0 + 0.6 * sin(r * 30.0);
    float up = sin(cellPhase);                   // > 0 上升流、< 0 下沉流
    float flow = sin((r * 60.0 - sign(up) * uTime * 2.2) + 2.0 * vnoise(vP * 25.0));
    col = mix(vec3(0.95, 0.34, 0.07), vec3(0.72, 0.20, 0.04), k);
    col *= 1.0 + 0.30 * up + uEnergy * 0.22 * flow * abs(up);
  }
  // 邊界線：對流層底（實線）、核心外緣（淡；能量產生率沒有銳利邊界）、光球
  col = mix(col, vec3(1.6, 1.4, 0.9), smoothstep(0.004, 0.0015, abs(r - uCz)));
  col = mix(col, vec3(1.5, 1.3, 1.0), 0.45 * smoothstep(0.004, 0.0015, abs(r - uCore)) * step(0.5, fract(a * 14.0)));
  col = mix(col, vec3(2.0, 1.7, 0.9), smoothstep(0.985, 0.998, r));
  // 探針所在的半徑
  col = mix(col, vec3(0.2, 1.6, 2.0), smoothstep(0.006, 0.002, abs(r - uProbe)));
  gl_FragColor = vec4(col, 1.0);
}`;

function padVec3(list: readonly (readonly [number, number, number])[], n: number): THREE.Vector3[] {
  const out = list.slice(0, n).map((v) => new THREE.Vector3(v[0], v[1], v[2]).normalize());
  while (out.length < n) out.push(new THREE.Vector3(0, 1, 0));
  return out;
}

/** 切面：通過自轉軸、方位角 phi 的半圓盤（頂點在太陽本體座標，半徑 1）。 */
function halfDisc(phi: number, segments = 72): THREE.BufferGeometry {
  const e = new THREE.Vector3(-Math.cos(phi), 0, Math.sin(phi));
  const pos: number[] = [0, 0, 0];
  for (let i = 0; i <= segments; i += 1) {
    const th = (i / segments) * Math.PI;
    pos.push(e.x * Math.sin(th), Math.cos(th), e.z * Math.sin(th));
  }
  const idx: number[] = [];
  for (let i = 1; i <= segments; i += 1) idx.push(0, i, i + 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

/**
 * EUV 合成外觀的活動區日冕環（示意）：每個活動區一束細環，足點成對落在活動區兩側（代表兩個磁極性），
 * 各環的足點間距、高度、方位與傾角都不同——避免「同心套索」的樣子。
 * 回傳太陽本體座標（光球半徑 = 1）的折線點；純計算，沒有隨機數（同一輸入必得同一結果）。
 * 形狀為教學示意，不是由磁場外推（如 PFSS）算出的。
 */
export function coronalLoopPoints(dirBody: readonly [number, number, number], radiusRad: number, index: number, count: number, segments = 20): number[][][] {
  const n = Math.hypot(dirBody[0], dirBody[1], dirBody[2]) || 1;
  const d: [number, number, number] = [dirBody[0] / n, dirBody[1] / n, dirBody[2] / n];
  // 切平面基底：東西向（繞自轉軸 +Y）與南北向
  let ex: [number, number, number] = [d[2], 0, -d[0]];
  const el = Math.hypot(ex[0], ex[2]);
  ex = el > 1e-6 ? [ex[0] / el, 0, ex[2] / el] : [1, 0, 0];
  const ny: [number, number, number] = [d[1] * ex[2] - d[2] * ex[1], d[2] * ex[0] - d[0] * ex[2], d[0] * ex[1] - d[1] * ex[0]];
  const frac = (x: number): number => x - Math.floor(x);
  const rnd = (k: number): number => frac(Math.sin((index + 1) * 12.9898 + k * 78.233) * 43758.5453);
  const loops: number[][][] = [];
  const base = Math.max(0.035, radiusRad);
  for (let j = 0; j < count; j += 1) {
    const half = base * (0.55 + 0.75 * rnd(j * 3 + 1));
    const height = half * (0.7 + 0.9 * rnd(j * 3 + 2));
    // 大致東西向（活動區的前導／後隨黑子），各環偏轉 ±35°
    const az = (rnd(j * 3 + 3) - 0.5) * 1.2;
    const tilt = (rnd(j * 3 + 4) - 0.5) * 0.9;
    const side = (rnd(j * 3 + 5) - 0.5) * base * 0.8;
    const t: [number, number, number] = [ex[0] * Math.cos(az) + ny[0] * Math.sin(az), ex[1] * Math.cos(az) + ny[1] * Math.sin(az), ex[2] * Math.cos(az) + ny[2] * Math.sin(az)];
    const b: [number, number, number] = [-ex[0] * Math.sin(az) + ny[0] * Math.cos(az), -ex[1] * Math.sin(az) + ny[1] * Math.cos(az), -ex[2] * Math.sin(az) + ny[2] * Math.cos(az)];
    const pts: number[][] = [];
    for (let i = 0; i <= segments; i += 1) {
      const th = (i / segments) * Math.PI;
      const a = half * Math.cos(th);
      const h = height * Math.sin(th);
      const lat = side + tilt * h;
      const v = [d[0] + t[0] * a + b[0] * lat, d[1] + t[1] * a + b[1] * lat, d[2] + t[2] * a + b[2] * lat];
      const vl = Math.hypot(v[0]!, v[1]!, v[2]!);
      const r = 1.001 + h;
      pts.push([(v[0]! / vl) * r, (v[1]! / vl) * r, (v[2]! / vl) * r]);
    }
    loops.push(pts);
  }
  return loops;
}

/**
 * 把多條折線各自包成細管（每個點一圈 sides 個頂點），回傳合併後的頂點與索引。
 * 截面的兩個軸取「環所在平面的法向」與「切線 × 法向」，足點處切線接近徑向時也不會退化。
 */
export function loopTubes(loops: readonly (readonly (readonly number[])[])[], radius: number, sides: number): { positions: number[]; indices: number[] } {
  const positions: number[] = [];
  const indices: number[] = [];
  const sub = (a: readonly number[], b: readonly number[]): number[] => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
  const cross = (a: readonly number[], b: readonly number[]): number[] => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
  const unit = (a: readonly number[]): number[] => { const l = Math.hypot(a[0]!, a[1]!, a[2]!) || 1; return [a[0]! / l, a[1]! / l, a[2]! / l]; };
  for (const pts of loops) {
    const n = pts.length;
    if (n < 3) continue;
    const base = positions.length / 3;
    const first = pts[0]!;
    const normal = unit(cross(sub(pts[n - 1]!, first), sub(pts[n >> 1]!, first)));
    for (let i = 0; i < n; i += 1) {
      const t = unit(sub(pts[Math.min(n - 1, i + 1)]!, pts[Math.max(0, i - 1)]!));
      const m = unit(cross(t, normal));
      const p = pts[i]!;
      for (let k = 0; k < sides; k += 1) {
        const a = (k / sides) * Math.PI * 2;
        const c = Math.cos(a) * radius;
        const sn = Math.sin(a) * radius;
        positions.push(p[0]! + normal[0]! * c + m[0]! * sn, p[1]! + normal[1]! * c + m[1]! * sn, p[2]! + normal[2]! * c + m[2]! * sn);
      }
    }
    for (let i = 0; i < n - 1; i += 1) {
      for (let k = 0; k < sides; k += 1) {
        const a = base + i * sides + k;
        const b = base + i * sides + ((k + 1) % sides);
        indices.push(a, b, a + sides, b, b + sides, a + sides);
      }
    }
  }
  return { positions, indices };
}

/**
 * 疊加球與太陽本體（128×64）用相同細分。低畫質曾用 64×32：每個面的中心比球面凹進約 0.24%，
 * 超過 0.15% 的外推量，會穿到本體底下，Hα／EUV 出現規則網點。
 */
export const OVERLAY_SEGMENTS = [128, 64] as const;
export const OVERLAY_SCALE = 1.0015;

export class SunObserve {
  readonly regions: readonly RegionInfo[];
  private readonly overlay: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly fullSphere: THREE.SphereGeometry;
  private readonly cutGroup = new THREE.Group();
  private readonly cutMaterial: THREE.ShaderMaterial;
  /** 缺口後方看到的球殼內壁（示意：暗橙色），避免從缺口直接看穿成黑色。 */
  private readonly innerWall: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly markerGroup = new THREE.Group();
  private readonly loopGroup = new THREE.Group();
  private loopCount = 0;
  private readonly loopMaterial = new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  private readonly markers: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>[] = [];
  private cutGeometry: THREE.SphereGeometry | null = null;
  private cutKey = '';
  private band: SunBand = 'white';
  private disposed = false;
  private readonly tmp = new THREE.Vector3();
  private readonly tmpQ = new THREE.Quaternion();

  constructor(private readonly sun: SunVisual, low: boolean) {
    if (!sun.mesh) throw new Error('SunObserve: sun mesh is not attached');
    this.regions = buildRegions(sun.spotLayout);
    const layout = sun.spotLayout;
    const atmo = sun.atmosphereLayout;
    this.fullSphere = new THREE.SphereGeometry(1, ...OVERLAY_SEGMENTS);
    this.overlay = new THREE.Mesh(
      this.fullSphere,
      new THREE.ShaderMaterial({
        vertexShader: OVERLAY_VERT,
        fragmentShader: OVERLAY_FRAG,
        uniforms: {
          uBand: { value: 1 },
          uTime: { value: 0 },
          uGain: { value: 1.35 },
          uRegionCount: { value: Math.min(8, layout.regions.length) },
          uRegion: { value: Array.from({ length: 8 }, (_, i) => { const r = layout.regions[i]; return r ? new THREE.Vector4(r.dir[0], r.dir[1], r.dir[2], r.faculaRadius) : new THREE.Vector4(0, 1, 0, 0.01); }) },
          uSpotCount: { value: Math.min(24, layout.spots.length) },
          uSpot: { value: Array.from({ length: 24 }, (_, i) => { const s = layout.spots[i]; return s ? new THREE.Vector4(s.dir[0], s.dir[1], s.dir[2], s.penumbraRadius) : new THREE.Vector4(0, 1, 0, 0.001); }) },
          uFilCount: { value: Math.min(8, atmo.prominences.length) },
          uFilA: { value: padVec3(atmo.prominences.map((a) => a.foot1), 8) },
          uFilB: { value: padVec3(atmo.prominences.map((a) => a.foot2), 8) },
          uLoopCount: { value: Math.min(12, atmo.loops.length) },
          uLoopA: { value: padVec3(atmo.loops.map((a) => a.foot1), 12) },
          uLoopB: { value: padVec3(atmo.loops.map((a) => a.foot2), 12) },
        },
      }),
    );
    this.overlay.name = 'sun-observe-overlay';
    this.overlay.scale.setScalar(OVERLAY_SCALE);
    this.overlay.visible = false;
    sun.mesh.add(this.overlay);

    this.cutMaterial = new THREE.ShaderMaterial({
      vertexShader: CUT_VERT,
      fragmentShader: CUT_FRAG,
      side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 }, uEnergy: { value: 1 }, uProbe: { value: 0.5 }, uCore: { value: 0.25 }, uCz: { value: 0.713 } },
    });
    this.innerWall = new THREE.Mesh(this.fullSphere, new THREE.MeshBasicMaterial({ color: 0x4a1a06, side: THREE.BackSide, toneMapped: false }));
    this.innerWall.name = 'sun-observe-inner-wall';
    this.innerWall.scale.setScalar(0.998);
    this.innerWall.visible = false;
    sun.mesh.add(this.innerWall);
    this.cutGroup.name = 'sun-observe-cutaway';
    this.cutGroup.visible = false;
    sun.mesh.add(this.cutGroup);

    for (const r of this.regions) {
      const inner = Math.max(0.03, r.radiusRad * 1.25);
      const m = new THREE.Mesh(new THREE.RingGeometry(inner, inner * 1.07, 64), new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }));
      m.position.set(r.dirBody[0], r.dirBody[1], r.dirBody[2]).multiplyScalar(1.004);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(r.dirBody[0], r.dirBody[1], r.dirBody[2]).normalize());
      m.name = `sun-region-${r.id}`;
      this.markers.push(m);
      this.markerGroup.add(m);
    }
    this.markerGroup.name = 'sun-observe-regions';
    sun.mesh.add(this.markerGroup);

    // EUV 的活動區日冕環：細管，只在 EUV 模式顯示
    // 自己組管狀幾何並合併成一個網格（一次繪製）：不用 TubeGeometry／CatmullRomCurve3，
    // 因為 three 在首屏主 chunk，延遲 chunk 用到主 chunk 沒用過的類別會讓首屏變大（A10）。
    const perRegion = low ? 2 : 4;
    const all: number[][][] = [];
    this.regions.forEach((r, i) => all.push(...coronalLoopPoints(r.dirBody, r.radiusRad, i, perRegion, low ? 12 : 24)));
    const tube = loopTubes(all, 0.0016, 4);
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(tube.positions, 3));
    lg.setIndex(tube.indices);
    this.loopCount = all.length;
    this.loopGroup.add(new THREE.Mesh(lg, this.loopMaterial));
    this.loopGroup.name = 'sun-observe-loops';
    this.loopGroup.visible = false;
    sun.mesh.add(this.loopGroup);
  }

  /** 核心外緣與對流層底（r/R☉）；由科學層的值設定，不在繪製層另訂常數。 */
  setZones(coreR: number, convectionBaseR: number): void {
    this.cutMaterial.uniforms['uCore']!.value = coreR;
    this.cutMaterial.uniforms['uCz']!.value = convectionBaseR;
  }

  setBand(band: SunBand): void {
    this.band = band;
    this.overlay.visible = band !== 'white';
    this.loopGroup.visible = band === 'euv';
    this.overlay.material.uniforms['uBand']!.value = band === 'euv' ? 2 : 1;
    // 白光看 K 冕（示意）；Hα 是窄頻色球影像，日冕幾乎看不到；EUV 的日冕較亮
    this.sun.atmosphereGain = band === 'halpha' ? 0.3 : band === 'euv' ? 1.25 : 1;
  }

  /**
   * 開關剖面。`centerPhi`：楔形中心的方位角（太陽本體座標，x=−cos φ、z=sin φ），通常取相機或選取活動區的方位，
   * 讓切口朝向觀察者。回傳實際採用的楔形中心。
   */
  setCutaway(c: SunCutaway, centerPhi: number): number {
    const mesh = this.sun.mesh;
    if (!mesh) return centerPhi;
    this.cutMaterial.uniforms['uEnergy']!.value = c.energy ? 1 : 0;
    this.cutMaterial.uniforms['uProbe']!.value = c.probeR;
    if (!c.on) {
      if (this.cutGeometry) {
        this.sun.setGeometryOverride(null);
        this.overlay.geometry = this.fullSphere;
        this.cutGeometry.dispose();
        this.cutGeometry = null;
        for (const m of this.cutGroup.children) (m as THREE.Mesh).geometry.dispose();
        this.cutGroup.clear();
        this.cutKey = '';
      }
      this.cutGroup.visible = false;
      this.innerWall.visible = false;
      this.innerWall.geometry = this.fullSphere;
      return centerPhi;
    }
    const w = (c.wedgeDeg * Math.PI) / 180;
    const key = `${w.toFixed(4)}|${centerPhi.toFixed(4)}`;
    if (key !== this.cutKey) {
      const phi0 = centerPhi - w / 2;
      const next = new THREE.SphereGeometry(1, 128, 64, phi0 + w, Math.PI * 2 - w);
      this.sun.setGeometryOverride(next);
      this.overlay.geometry = next;
      this.innerWall.geometry = next;
      this.cutGeometry?.dispose();
      this.cutGeometry = next;
      for (const m of this.cutGroup.children) (m as THREE.Mesh).geometry.dispose();
      this.cutGroup.clear();
      for (const phi of [phi0, phi0 + w]) this.cutGroup.add(new THREE.Mesh(halfDisc(phi), this.cutMaterial));
      this.cutKey = key;
    }
    this.cutGroup.visible = true;
    this.innerWall.visible = true;
    return centerPhi;
  }

  setMarkers(on: boolean, selectedId: string | null): void {
    this.markerGroup.visible = on || selectedId !== null;
    this.markers.forEach((m, i) => {
      const sel = this.regions[i]!.id === selectedId;
      m.visible = on || sel;
      m.material.color.setHex(sel ? 0xffd166 : 0x9fe8ff);
      m.material.opacity = sel ? 0.95 : 0.45;
      m.scale.setScalar(sel ? 1.12 : 1);
    });
  }

  update(timeS: number, reducedMotion: boolean): void {
    const t = reducedMotion ? 0 : timeS;
    this.overlay.material.uniforms['uTime']!.value = t;
    this.cutMaterial.uniforms['uTime']!.value = t;
  }

  /** 活動區此刻在場景座標軸（Three.js 世界軸向）的徑向單位向量；含太陽自轉。 */
  regionWorldDir(id: string): THREE.Vector3 | null {
    const r = this.regions.find((x) => x.id === id);
    const mesh = this.sun.mesh;
    if (!r || !mesh) return null;
    mesh.getWorldQuaternion(this.tmpQ);
    return new THREE.Vector3(r.dirBody[0], r.dirBody[1], r.dirBody[2]).normalize().applyQuaternion(this.tmpQ);
  }

  /** 把場景座標軸的方向換成太陽本體座標的方位角 φ（剖面用）。 */
  bodyPhiOfWorldDir(dirWorld: { x: number; y: number; z: number }): number {
    const mesh = this.sun.mesh;
    if (!mesh) return 0;
    mesh.getWorldQuaternion(this.tmpQ).invert();
    this.tmp.set(dirWorld.x, dirWorld.y, dirWorld.z).applyQuaternion(this.tmpQ);
    return Math.atan2(this.tmp.z, -this.tmp.x);
  }

  bodyPhiOfRegion(id: string): number | null {
    const r = this.regions.find((x) => x.id === id);
    return r ? Math.atan2(r.dirBody[2], -r.dirBody[0]) : null;
  }

  stats(): { band: SunBand; overlayVisible: boolean; cutawayOpen: boolean; cutFaces: number; markersVisible: number; regions: number; loops: number } {
    return { band: this.band, overlayVisible: this.overlay.visible, cutawayOpen: this.cutGroup.visible, cutFaces: this.cutGroup.children.length, markersVisible: this.markerGroup.visible ? this.markers.filter((m) => m.visible).length : 0, regions: this.regions.length, loops: this.loopGroup.visible ? this.loopCount : 0 };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.sun.setGeometryOverride(null);
    this.sun.atmosphereGain = 1;
    this.overlay.removeFromParent();
    this.overlay.material.dispose();
    this.fullSphere.dispose();
    this.cutGeometry?.dispose();
    for (const m of this.cutGroup.children) (m as THREE.Mesh).geometry.dispose();
    this.cutGroup.removeFromParent();
    this.innerWall.removeFromParent();
    this.innerWall.material.dispose();
    this.cutMaterial.dispose();
    for (const m of this.markers) {
      m.geometry.dispose();
      m.material.dispose();
    }
    this.markerGroup.removeFromParent();
    for (const m of this.loopGroup.children) (m as THREE.Mesh).geometry.dispose();
    this.loopGroup.removeFromParent();
    this.loopMaterial.dispose();
  }
}
