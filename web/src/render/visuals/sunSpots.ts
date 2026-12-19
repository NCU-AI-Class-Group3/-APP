/**
 * 太陽黑子／活動區的**示意**佈局（純函式，不依賴 three；P1B，`concept`）。
 *
 * 這不是某一天的實際黑子分布，也不是 MHD 模擬；只是依下列定性規律產生的「看起來合理」的樣本，用於視覺：
 * - 緯度帶（Spörer 定律，`approx`）：活動區集中在約 ±5°–±35°，極區與赤道附近沒有；兩半球皆有。
 * - 雙極結構：每個活動區由領先（leading）與跟隨（following）黑子成對組成，另有小黑子（pore）；領先黑子較大。
 * - Joy 定律（`approx`）：成對黑子的連線相對東西向傾斜，領先者較靠近赤道（傾角 ≈ 0.5° × 緯度的量級）。
 * - 本影／半影半徑比約 0.4（典型值 0.3–0.5，`approx`）。
 * - 尺寸：半影半徑以「太陽半徑」為單位（弧度近似）。真實黑子半影半徑約 5–60 Mm（太陽半徑 696 Mm），此處 0.008–0.032。
 * 磁極性（Hale 定律）與極性對應的磁場拓樸屬 P1D，此處**不**繪製。
 * 物件座標系：Y 向上（自轉軸），與 `SunVisual` 網格的物件座標相同（網格隨科學層的自轉角旋轉）。
 */
export interface SunSpot {
  /** 單位向量（物件座標）。 */
  readonly dir: readonly [number, number, number];
  /** 半影半徑（太陽半徑單位，≈弧度）。 */
  readonly penumbraRadius: number;
  /** 本影半徑／半影半徑。 */
  readonly umbraRatio: number;
  /** 形狀／絲狀結構的亂數種子（0–1000）。 */
  readonly seed: number;
  readonly role: 'leading' | 'following' | 'pore';
  readonly regionId: number;
  readonly latitudeDeg: number;
  readonly longitudeDeg: number;
}

export interface ActiveRegion {
  readonly id: number;
  readonly dir: readonly [number, number, number];
  readonly latitudeDeg: number;
  readonly longitudeDeg: number;
  /** 光斑（facula）影響半徑（太陽半徑單位）。 */
  readonly faculaRadius: number;
}

export interface SunSpotLayout {
  readonly regions: readonly ActiveRegion[];
  readonly spots: readonly SunSpot[];
}

/** shader 陣列上限（uniform 數量）。 */
export const MAX_SPOTS = 24;
export const MAX_REGIONS = 8;
/** 活動區緯度範圍（度，絕對值；`approx`）。 */
export const ACTIVE_LAT_MIN_DEG = 6;
export const ACTIVE_LAT_MAX_DEG = 30;
export const UMBRA_RATIO = 0.4;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DEG = Math.PI / 180;

function toDir(latDeg: number, lonDeg: number): [number, number, number] {
  const p = latDeg * DEG;
  const l = lonDeg * DEG;
  return [Math.cos(p) * Math.sin(l), Math.sin(p), Math.cos(p) * Math.cos(l)];
}

function angularSepDeg(a: readonly number[], b: readonly number[]): number {
  const d = a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
  return Math.acos(Math.min(1, Math.max(-1, d))) / DEG;
}

/** 產生黑子佈局（決定性；同一 seed 永遠相同）。 */
export function generateSunSpotLayout(seed = 20261217, regionCount = 7): SunSpotLayout {
  const rnd = mulberry32(seed);
  const n = Math.min(MAX_REGIONS, Math.max(0, regionCount));
  const regions: ActiveRegion[] = [];
  const spots: SunSpot[] = [];
  let guard = 0;
  while (regions.length < n && guard++ < 500) {
    const hemi = regions.length % 2 === 0 ? 1 : -1; // 兩半球交替（北 4 南 3）
    const lat = hemi * (ACTIVE_LAT_MIN_DEG + (ACTIVE_LAT_MAX_DEG - ACTIVE_LAT_MIN_DEG) * (0.15 + 0.85 * rnd() ** 1.3) * 1);
    const clampedLat = Math.sign(lat) * Math.min(Math.abs(lat), ACTIVE_LAT_MAX_DEG);
    const lon = rnd() * 360 - 180;
    const dir = toDir(clampedLat, lon);
    if (regions.some((r) => angularSepDeg(r.dir, dir) < 24)) continue;
    const id = regions.length;
    // 成對黑子：沿東西向（經度）分開 5–9°，Joy 傾角使領先者（經度較大）靠近赤道
    const sepDeg = 5 + 4 * rnd();
    const tiltDeg = 0.5 * Math.abs(clampedLat) * (0.6 + 0.8 * rnd());
    const hemiSign = Math.sign(clampedLat);
    const dLat = (sepDeg / 2) * Math.sin(tiltDeg * DEG);
    const dLon = (sepDeg / 2) * Math.cos(tiltDeg * DEG) / Math.max(0.2, Math.cos(clampedLat * DEG));
    const big = 0.018 + 0.014 * rnd();
    const leadLat = clampedLat - hemiSign * dLat;
    const folLat = clampedLat + hemiSign * dLat;
    const mk = (role: SunSpot['role'], la: number, lo: number, r: number): SunSpot => ({
      dir: toDir(la, lo), penumbraRadius: r, umbraRatio: UMBRA_RATIO + 0.06 * (rnd() - 0.5), seed: rnd() * 1000, role, regionId: id, latitudeDeg: la, longitudeDeg: lo,
    });
    spots.push(mk('leading', leadLat, lon + dLon, big));
    spots.push(mk('following', folLat, lon - dLon, big * (0.5 + 0.25 * rnd())));
    if (rnd() < 0.7 && spots.length + 1 <= MAX_SPOTS) {
      // 小黑子（pore）：在兩者之間或旁邊
      spots.push(mk('pore', clampedLat + (rnd() - 0.5) * 3, lon + (rnd() - 0.5) * 6, 0.006 + 0.004 * rnd()));
    }
    regions.push({ id, dir, latitudeDeg: clampedLat, longitudeDeg: lon, faculaRadius: (sepDeg * DEG) * 0.5 + big * 3.2 });
  }
  return { regions, spots: spots.slice(0, MAX_SPOTS) };
}
