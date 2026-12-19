import type { Vec3 } from '../core/vector';

/**
 * 主世界太陽的活動區目錄與幾何（E–L 17:00 輪；純函式、不依賴 three）。
 *
 * 活動區來自太陽視覺的示意佈局（render/visuals/sunSpots.ts，決定性種子）：黑子、光斑、日冕環足點、
 * Hα 譜斑與 EUV 亮區都以同一組活動區為中心。這裡給每一區一個**持續 ID**（AR-01…）與日面座標，
 * 讓「選取的活動區」「事件的來源」「返回來源」指的是同一個位置。
 *
 * 限制（教學簡化，介面上會標示）：
 * - 佈局是示意，不是真實太陽的活動區；活動區不會生成、衰亡或漂移，只隨太陽自轉（剛體，單一自轉率）。
 * - 日面經度是太陽本體座標（SUN_BODY）的經度，不是 Carrington 經度。
 * - CME 沿「噴發當下活動區的徑向」直線傳播（不偏轉）；是否掃過地球只看該方向與日地連線的夾角是否小於半張角。
 */
export interface RegionInfo {
  /** 持續 ID：AR-01…（由佈局的 region id 決定，重整後不變）。 */
  readonly id: string;
  readonly index: number;
  readonly latitudeDeg: number;
  /** 太陽本體座標的經度（度）。 */
  readonly longitudeDeg: number;
  /** 活動區中心的方向（太陽本體座標的單位向量）。 */
  readonly dirBody: readonly [number, number, number];
  readonly spotCount: number;
  readonly radiusRad: number;
}

export const regionIdOf = (layoutId: number): string => `AR-${String(layoutId + 1).padStart(2, '0')}`;

export function buildRegions(layout: { readonly regions: ReadonlyArray<{ id: number; dir: readonly [number, number, number]; latitudeDeg: number; longitudeDeg: number; faculaRadius: number }>; readonly spots: ReadonlyArray<{ regionId: number }> }): RegionInfo[] {
  return layout.regions.map((r, index) => ({
    id: regionIdOf(r.id), index, latitudeDeg: r.latitudeDeg, longitudeDeg: r.longitudeDeg, dirBody: r.dir,
    spotCount: layout.spots.filter((s) => s.regionId === r.id).length, radiusRad: r.faculaRadius,
  }));
}

const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
const norm = (a: Vec3): number => Math.hypot(a.x, a.y, a.z);

/** 兩個方向的夾角（度）；任一為零向量回傳 NaN。 */
export function angleDeg(a: Vec3, b: Vec3): number {
  const n = norm(a) * norm(b);
  if (!(n > 0)) return Number.NaN;
  return (Math.acos(Math.min(1, Math.max(-1, dot(a, b) / n))) * 180) / Math.PI;
}

export interface RegionGeometry {
  /** 活動區徑向與「太陽→地球」方向的夾角（度）：0＝日面中央（從地球看）。 */
  readonly earthAngleDeg: number;
  /** 從地球看得到（在面向地球的半球；不含臨邊折射等效應）。 */
  readonly visibleFromEarth: boolean;
  /** 從這裡沿徑向噴發、半張角為 halfWidthDeg 的 CME 會不會掃過地球。 */
  readonly hitsEarth: boolean;
}

/** `dirWorld`：活動區此刻的徑向（任何與 `sunToEarth` 相同座標軸的向量）。 */
export function regionGeometry(dirWorld: Vec3, sunToEarth: Vec3, halfWidthDeg: number): RegionGeometry {
  const earthAngleDeg = angleDeg(dirWorld, sunToEarth);
  return { earthAngleDeg, visibleFromEarth: earthAngleDeg < 90, hitsEarth: Number.isFinite(earthAngleDeg) && earthAngleDeg <= halfWidthDeg };
}

/** 給介面與助教的一句話說明。 */
export function describeGeometry(g: RegionGeometry, halfWidthDeg: number): string {
  if (!Number.isFinite(g.earthAngleDeg)) return '方向無法判定';
  const where = g.visibleFromEarth ? `在面向地球的半球，離日面中央 ${g.earthAngleDeg.toFixed(0)}°` : `在背向地球的半球（離日面中央 ${g.earthAngleDeg.toFixed(0)}°，從地球看不到）`;
  return `${where}；從這裡噴發、半張角 ${halfWidthDeg}° 的 CME ${g.hitsEarth ? '會掃過地球' : '不會掃過地球'}（直線徑向傳播的教學簡化）`;
}
