/**
 * 太陽大氣（P1C）的**示意**幾何佈局：活動區日冕環與日珥（純函式、決定性、不依賴 three）。
 *
 * 全部為 `concept`（外觀示意），不是某日的觀測、也不是 MHD／PFSS 計算：
 * - 日冕環：連接活動區的領先與跟隨黑子（雙極），以「拱廊」（數條共平面、略有扭轉的環束）表現；
 *   頂點高度約為足點間距的 0.5–0.9 倍（`approx`，SDO 171 Å 影像中活動區環高約數十 Mm 的量級）。
 * - 日珥：避開活動區、位於中高緯度（靜態日珥／極冠帶的定性規律，`approx`），高度約 0.04–0.12 R☉（30–85 Mm），
 *   兩種形態：`hedgerow`（直立薄片＋垂直細絲，靜態日珥）與 `arch`（扭轉的磁通管拱，活動日珥）。
 * - 物件座標：Y＝自轉軸，單位＝太陽半徑，與 `SunVisual` 網格相同（隨自轉一起轉）。
 */
import type { SunSpotLayout } from './sunSpots';

export type Vec3T = readonly [number, number, number];

export type ArcKind = 'loop' | 'hedgerow' | 'arch';

/** 圓弧形磁拱（物件座標）。shader 端以 (center, radius, a, u) 求點到圓弧的距離與沿弧參數。 */
export interface AtmosphereArc {
  readonly kind: ArcKind;
  readonly foot1: Vec3T;
  readonly foot2: Vec3T;
  /** 頂點離表面高度（太陽半徑）。 */
  readonly apexHeight: number;
  readonly center: Vec3T;
  readonly radius: number;
  /** 弦方向（foot1→foot2）。 */
  readonly a: Vec3T;
  /** 弧平面內、垂直於弦、朝外的方向。 */
  readonly u: Vec3T;
  /** 足點在弧平面的極角（另一足點為 π − theta0）。 */
  readonly theta0: number;
  /** 徑向（弧截面）半寬（太陽半徑）。 */
  readonly widthRadial: number;
  /** 側向（垂直弧平面）半寬：拱廊／薄片的厚度。 */
  readonly widthLateral: number;
  readonly seed: number;
  readonly intensity: number;
  readonly regionId: number;
}

export interface SunAtmosphereLayout {
  readonly loops: readonly AtmosphereArc[];
  readonly prominences: readonly AtmosphereArc[];
  /** 全域偶極軸相對自轉軸的傾角（弧度）與方位；使冕流帶呈波浪狀（`concept`）。 */
  readonly dipoleTiltRad: number;
  readonly dipoleAzimuthRad: number;
}

export const MAX_LOOPS = 14;
export const MAX_PROMINENCES = 6;
/** 日珥緯度範圍（度，絕對值；`approx`）。 */
export const PROMINENCE_LAT_MIN_DEG = 18;
export const PROMINENCE_LAT_MAX_DEG = 62;

function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DEG = Math.PI / 180;
const add = (p: Vec3T, q: Vec3T): Vec3T => [p[0] + q[0], p[1] + q[1], p[2] + q[2]];
const sub = (p: Vec3T, q: Vec3T): Vec3T => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
const mul = (p: Vec3T, k: number): Vec3T => [p[0] * k, p[1] * k, p[2] * k];
const dot = (p: Vec3T, q: Vec3T): number => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
const len = (p: Vec3T): number => Math.sqrt(dot(p, p));
const norm = (p: Vec3T): Vec3T => mul(p, 1 / Math.max(len(p), 1e-12));
const cross = (p: Vec3T, q: Vec3T): Vec3T => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];

function toDir(latDeg: number, lonDeg: number): Vec3T {
  const p = latDeg * DEG;
  const l = lonDeg * DEG;
  return [Math.cos(p) * Math.sin(l), Math.sin(p), Math.cos(p) * Math.cos(l)];
}

/** 繞軸 k（單位向量）旋轉 v（Rodrigues）。 */
function rotate(v: Vec3T, k: Vec3T, ang: number): Vec3T {
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  return add(add(mul(v, c), mul(cross(k, v), s)), mul(k, dot(k, v) * (1 - c)));
}

/**
 * 由兩個足點（單位向量）與頂點高度建立圓弧。圓心落在弦中點沿 u 的直線上，圓通過兩足點與頂點
 * （頂點＝弦中點方向的表面點再往外 apexHeight）。
 */
export function makeArc(
  kind: ArcKind, foot1: Vec3T, foot2: Vec3T, apexHeight: number,
  widthRadial: number, widthLateral: number, seed: number, intensity: number, regionId: number,
): AtmosphereArc {
  const f1 = norm(foot1);
  const f2 = norm(foot2);
  const m = mul(add(f1, f2), 0.5);
  const a = norm(sub(f2, f1));
  const mu = norm(m);
  const u = norm(sub(mu, mul(a, dot(mu, a))));
  const s = len(sub(f2, f1)) / 2;
  const apex = mul(mu, 1 + apexHeight);
  const yA = dot(sub(apex, m), u);
  const t = (yA * yA - s * s) / (2 * yA);
  const center = add(m, mul(u, t));
  const radius = yA - t;
  const theta0 = Math.atan2(-t, s);
  return { kind, foot1: f1, foot2: f2, apexHeight, center, radius, a, u, theta0, widthRadial, widthLateral, seed, intensity, regionId };
}

/** 圓弧上參數 s∈[0,1] 的點（s=0 在 foot2、s=1 在 foot1；測試與除錯用，shader 用相同定義）。 */
export function arcPoint(arc: AtmosphereArc, s: number): Vec3T {
  const th = arc.theta0 + s * (Math.PI - 2 * arc.theta0);
  return add(arc.center, add(mul(arc.a, arc.radius * Math.cos(th)), mul(arc.u, arc.radius * Math.sin(th))));
}

function angularSepDeg(p: Vec3T, q: Vec3T): number {
  return Math.acos(Math.min(1, Math.max(-1, dot(norm(p), norm(q))))) / DEG;
}

/** 產生日冕環與日珥佈局（決定性；同一 seed 與黑子佈局永遠相同）。 */
export function generateAtmosphereLayout(spots: SunSpotLayout, seed = 20261218): SunAtmosphereLayout {
  const rnd = mulberry32(seed);
  const loops: AtmosphereArc[] = [];

  // 活動區日冕環：每區 2 束（主拱廊＋外側較高、較暗的環），以領先／跟隨黑子為足點附近
  for (const region of spots.regions) {
    const lead = spots.spots.find((s) => s.regionId === region.id && s.role === 'leading');
    const fol = spots.spots.find((s) => s.regionId === region.id && s.role === 'following');
    if (!lead || !fol) continue;
    const axis = norm(region.dir);
    for (let k = 0; k < 2 && loops.length < MAX_LOOPS; k++) {
      // 足點略為散開（環束根植於黑子周圍的磁網），並使第二束繞活動區中心轉一個角度（拱廊不全共平面）
      const spin = (k === 0 ? 0 : (rnd() - 0.5) * 0.9) + (rnd() - 0.5) * 0.15;
      const spread = 1 + k * (0.35 + 0.25 * rnd());
      const f1 = rotate(norm(add(axis, mul(sub(lead.dir, axis), spread))), axis, spin);
      const f2 = rotate(norm(add(axis, mul(sub(fol.dir, axis), spread))), axis, spin);
      const chord = len(sub(f2, f1));
      const h = chord * (0.5 + 0.4 * rnd()) * (k === 0 ? 1 : 1.25);
      loops.push(makeArc('loop', f1, f2, h, 0.006 + 0.004 * rnd(), 0.010 + 0.012 * rnd(), rnd() * 1000, k === 0 ? 1 : 0.6, region.id));
    }
  }

  // 日珥：中高緯度、避開活動區（≥ 20°），兩半球皆有；薄片與扭轉拱各半
  const prominences: AtmosphereArc[] = [];
  let guard = 0;
  while (prominences.length < 5 && guard++ < 400) {
    const hemi = prominences.length % 2 === 0 ? 1 : -1;
    const lat = hemi * (PROMINENCE_LAT_MIN_DEG + (PROMINENCE_LAT_MAX_DEG - PROMINENCE_LAT_MIN_DEG) * rnd());
    const lon = rnd() * 360 - 180;
    const c = toDir(lat, lon);
    if (spots.regions.some((r) => angularSepDeg(r.dir, c) < 20)) continue;
    if (prominences.some((p) => angularSepDeg(norm(add(p.foot1, p.foot2)), c) < 40)) continue;
    const kind: ArcKind = prominences.length % 2 === 0 ? 'hedgerow' : 'arch';
    // 走向：靜態日珥大致沿東西向（與極冠帶平行）並帶隨機偏轉
    const east = norm(cross([0, 1, 0], c));
    const dirOnSurface = rotate(east, c, (rnd() - 0.5) * 1.1);
    const halfLenRad = kind === 'hedgerow' ? (0.12 + 0.10 * rnd()) : (0.07 + 0.05 * rnd());
    const f1 = rotate(c, norm(cross(c, dirOnSurface)), -halfLenRad);
    const f2 = rotate(c, norm(cross(c, dirOnSurface)), halfLenRad);
    const h = kind === 'hedgerow' ? 0.06 + 0.05 * rnd() : 0.08 + 0.06 * rnd();
    const wr = kind === 'hedgerow' ? 0 : 0.015 + 0.008 * rnd();
    const wl = kind === 'hedgerow' ? 0.005 + 0.004 * rnd() : wr;
    prominences.push(makeArc(kind, f1, f2, h, wr, wl, rnd() * 1000, 0.8 + 0.4 * rnd(), -1));
  }

  return { loops, prominences, dipoleTiltRad: (8 + 10 * rnd()) * DEG, dipoleAzimuthRad: rnd() * Math.PI * 2 };
}

/** 打包成 shader uniform：每條弧 4 個 vec4（center+R、a+theta0、u+widthRadial、widthLateral/seed/intensity/kind）。 */
export function packArcs(arcs: readonly AtmosphereArc[], max: number): number[][] {
  const out: number[][] = [];
  const kindCode: Record<ArcKind, number> = { loop: 0, hedgerow: 1, arch: 2 };
  for (let i = 0; i < max; i++) {
    const a = arcs[i];
    if (!a) {
      out.push([0, 0, 0, 0], [1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 0, -1]);
      continue;
    }
    out.push([...a.center, a.radius], [...a.a, a.theta0], [...a.u, a.widthRadial], [a.widthLateral, a.seed, a.intensity, kindCode[a.kind]]);
  }
  return out;
}
