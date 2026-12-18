import { ionosphere } from '../../science';
import { seededRandom } from './labClock';
import type { ParticleBuffers } from './windSim';

/**
 * 電離層 3D 動畫（D6）的純函式部分（不 import three）。座標：地球中心、+X 指向太陽、+Z 為北，單位 R_E。
 *
 * - 電子密度點雲：點的疏密依既有 Chapman 多層模型（`science/earth/ionosphere`）的日夜剖面取樣——
 *   日側濃、夜側只剩 F2 殘留；F 區再乘上既有的赤道噴泉概念剖面（磁緯 ±15° 雙峰）。
 * - 電波射線：同一頻率、不同仰角；是否反射用等效垂直頻率 f·cos i（正割定律）與既有的反射高度函式判定。
 *   射線形狀是示意（平面分層、直線加圓滑折返），不是射線追蹤。
 * - 高度誇大 `IONO_HEIGHT_EXAGGERATION` 倍，否則 100–400 km 在全球視角下不到 1 像素。
 */
export const IONO_HEIGHT_EXAGGERATION = 8;
export const IONO_CAPACITY = 7000;
export const FOUNTAIN_CAPACITY = 420;
export const RE_KM = 6371;
export const RAY_ELEVATIONS_DEG = [12, 25, 40, 60, 80] as const;
const DEG = Math.PI / 180;
const TAU = Math.PI * 2;
const hr = (hKm: number): number => 1 + (hKm / RE_KM) * IONO_HEIGHT_EXAGGERATION;
const smooth = (a: number, b: number, x: number): number => {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

/** 由太陽方向餘弦（cos 天頂角）得到日照比例：晨昏線附近平滑過渡（概念處理）。 */
export const daylightOf = (cosZenith: number): number => smooth(-0.12, 0.18, cosZenith);

/** 某地（cos 天頂角）某高度的電子密度（m⁻³），含 F 區的赤道噴泉因子。 */
export function densityAt(heightKm: number, cosZenith: number, magLatDeg: number, fountain: number): number {
  const z = Math.min(Math.acos(Math.min(1, Math.max(-1, cosZenith))), ionosphere.MAX_CHAPMAN_ZENITH_RAD);
  const ne = ionosphere.electronDensityM3(heightKm, z, daylightOf(cosZenith));
  return heightKm > 180 ? ne * ionosphere.fountainRelativeDensity(magLatDeg, fountain) : ne;
}

/** 電子密度點雲：以拒絕取樣讓點的疏密隨電子密度增加（開根號壓縮動態範圍，否則夜側完全看不到）。 */
export class IonoCloud {
  readonly count: number;
  private readonly data: Float32Array; // xyz, height, phase
  constructor(fountain: number, seed: number) {
    if (!Number.isFinite(fountain) || fountain < 0 || fountain > 1) throw new RangeError('fountain 需在 0–1');
    const rand = seededRandom(seed ^ 0x1b873593);
    this.data = new Float32Array(IONO_CAPACITY * 5);
    let n = 0;
    for (let tries = 0; tries < 90000 && n < IONO_CAPACITY; tries += 1) {
      const z = 2 * rand() - 1;
      const s = Math.sqrt(1 - z * z);
      const a = rand() * TAU;
      const x = s * Math.cos(a);
      const h = 70 + 480 * rand();
      const u = rand();
      const p = Math.sqrt(Math.min(1, densityAt(h, x, Math.asin(z) / DEG, fountain) / 1.2e12));
      if (u > p) continue;
      const r = hr(h);
      this.data.set([x * r, s * Math.sin(a) * r, z * r, h, rand() * TAU], n * 5);
      n += 1;
    }
    this.count = n;
  }

  /** 日側（x>0）與夜側的點數。 */
  split(): { day: number; night: number } {
    let day = 0;
    for (let i = 0; i < this.count; i += 1) if (this.data[i * 5]! > 0) day += 1;
    return { day, night: this.count - day };
  }

  write(tS: number, out: ParticleBuffers, offset = 0): number {
    for (let i = 0; i < this.count; i += 1) {
      const k = offset + i;
      const w = k * 3;
      out.position.set(this.data.subarray(i * 5, i * 5 + 3), w);
      out.tail.set(this.data.subarray(i * 5, i * 5 + 3), w);
      const f = Math.min(1, Math.max(0, (this.data[i * 5 + 3]! - 90) / 260)); // 0＝D/E 區、1＝F2 區
      out.color[w] = 0.25 + 0.55 * f;
      out.color[w + 1] = 1.0 - 0.45 * f;
      out.color[w + 2] = 0.75 + 0.5 * f;
      out.size[k] = 0.016;
      out.alpha[k] = 0.5 + 0.3 * Math.sin(tS * 1.7 + this.data[i * 5 + 4]!);
    }
    return this.count;
  }
}

/** 赤道噴泉示蹤（概念）：日側磁赤道上方的電漿被 E×B 上抬，再沿磁力線滑向南北兩側。 */
export class FountainFlow {
  private readonly lon: Float32Array;
  private readonly phase: Float32Array;
  private readonly side: Float32Array;
  constructor(seed: number) {
    const rand = seededRandom(seed ^ 0x7f4a7c15);
    this.lon = new Float32Array(FOUNTAIN_CAPACITY);
    this.phase = new Float32Array(FOUNTAIN_CAPACITY);
    this.side = new Float32Array(FOUNTAIN_CAPACITY);
    for (let i = 0; i < FOUNTAIN_CAPACITY; i += 1) {
      this.lon[i] = (rand() * 2 - 1) * 65 * DEG; // 只在日側
      this.phase[i] = rand();
      this.side[i] = rand() < 0.5 ? -1 : 1;
    }
  }

  /** 示蹤點 i 在相位 u 的（磁緯度°、高度 km）。 */
  static path(u: number, strength: number): { latDeg: number; heightKm: number } {
    const top = 260 + 520 * strength;
    if (u < 0.4) return { latDeg: 0, heightKm: 260 + (top - 260) * (u / 0.4) };
    const s = (u - 0.4) / 0.6;
    return { latDeg: 15 * s, heightKm: top - (top - 300) * s * s };
  }

  write(tS: number, strength: number, out: ParticleBuffers, offset = 0): number {
    const n = Math.round(FOUNTAIN_CAPACITY * Math.min(1, Math.max(0, strength)));
    for (let i = 0; i < n; i += 1) {
      const k = offset + i;
      const w = k * 3;
      const u = (tS * 0.12 + this.phase[i]!) % 1;
      const put = (uu: number, dst: Float32Array): void => {
        const p = FountainFlow.path(Math.max(0, uu), strength);
        const lat = p.latDeg * this.side[i]! * DEG;
        const r = hr(p.heightKm);
        dst[w] = r * Math.cos(lat) * Math.cos(this.lon[i]!);
        dst[w + 1] = r * Math.cos(lat) * Math.sin(this.lon[i]!);
        dst[w + 2] = r * Math.sin(lat);
      };
      put(u, out.position);
      put(u - 0.035, out.tail);
      out.color[w] = 1.3;
      out.color[w + 1] = 1.1;
      out.color[w + 2] = 0.5;
      out.size[k] = 0.03;
      out.alpha[k] = 0.9 * Math.sin(u * Math.PI) ** 0.5;
    }
    return n;
  }
}

export interface RadioSummary {
  readonly foF2DayMHz: number;
  readonly foF2NightMHz: number;
  readonly dayReflected: number;
  readonly nightReflected: number;
  readonly perSide: number;
}

/** 某地的臨界頻率 foF2（Hz）：掃描 100–500 km 的最大電子密度。 */
export function criticalFrequencyHz(cosZenith: number): number {
  // 與 radioRays 的反射判定用同一個剖面（不含噴泉的緯度因子）
  const z = Math.min(Math.acos(Math.min(1, Math.max(-1, cosZenith))), ionosphere.MAX_CHAPMAN_ZENITH_RAD);
  let max = 0;
  for (let h = 100; h <= 500; h += 2) max = Math.max(max, ionosphere.electronDensityM3(h, z, daylightOf(cosZenith)));
  return ionosphere.plasmaFrequencyHz(max);
}

/** 電波射線：日側與夜側各一個發射點（北緯 20°），向南北兩個方向各 5 個仰角。 */
export function radioRays(frequencyMHz: number): { positions: Float32Array; rgba: Float32Array; flow: Float32Array; summary: RadioSummary } {
  if (!Number.isFinite(frequencyMHz) || frequencyMHz < 1 || frequencyMHz > 60) throw new RangeError('frequencyMHz 需在 1–60');
  const steps = 22;
  const pos: number[] = [];
  const col: number[] = [];
  const flow: number[] = [];
  const reflected = [0, 0];
  [1, -1].forEach((sign, side) => {
    const lat = 20 * DEG;
    const p = [sign * Math.cos(lat), 0, Math.sin(lat)] as const; // 日側 +X、夜側 −X
    const north = [-sign * Math.sin(lat), 0, Math.cos(lat)] as const;
    const cosZ = p[0];
    const zen = Math.min(Math.acos(cosZ), ionosphere.MAX_CHAPMAN_ZENITH_RAD);
    const day = daylightOf(cosZ);
    for (const dirSign of [1, -1]) {
      for (const el of RAY_ELEVATIONS_DEG) {
        const inc = Math.min((90 - el) * DEG, ionosphere.MAX_CHAPMAN_ZENITH_RAD);
        const h = ionosphere.reflectionHeightKm(frequencyMHz * 1e6 * Math.cos(inc), zen, day);
        const ok = h !== null;
        if (ok) reflected[side]! += 1;
        const top = ok ? h : 900;
        const reach = top / Math.tan(el * DEG) / RE_KM; // 到折返點（或 900 km）的地心角
        const at = (s: number): [number, number, number] => {
          // s∈[0,1] 上行；(1,2] 下行（只有反射時）
          const up = s <= 1 ? s : 2 - s;
          const height = ok ? top * Math.sin((up * Math.PI) / 2) : top * s;
          const ang = reach * s * dirSign;
          const r = hr(height);
          return [(p[0] * Math.cos(ang) + north[0] * Math.sin(ang)) * r, 0, (p[2] * Math.cos(ang) + north[2] * Math.sin(ang)) * r];
        };
        const total = ok ? steps * 2 : steps;
        const sMax = ok ? 2 : 1;
        for (let i = 0; i < total; i += 1) {
          pos.push(...at((i / total) * sMax), ...at(((i + 1) / total) * sMax));
          const c = ok ? [0.45, 1.25, 0.5, 0.85] : [1.3, 0.4, 0.95, 0.75];
          col.push(...c, ...c);
          flow.push((i / total) * sMax, ((i + 1) / total) * sMax);
        }
      }
    }
  });
  return {
    positions: new Float32Array(pos),
    rgba: new Float32Array(col),
    flow: new Float32Array(flow),
    summary: { foF2DayMHz: criticalFrequencyHz(Math.cos(20 * DEG)) / 1e6, foF2NightMHz: criticalFrequencyHz(-Math.cos(20 * DEG)) / 1e6, dayReflected: reflected[0]!, nightReflected: reflected[1]!, perSide: RAY_ELEVATIONS_DEG.length * 2 },
  };
}
