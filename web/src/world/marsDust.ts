import { create } from 'zustand';
import type { EphemerisProvider } from '../contracts/ephemeris';
import { AU_KM } from '../core/units';
import { length, scale, sub, vec3, type Vec3 } from '../core/vector';

/**
 * 火星全球沙塵暴（I：環境變化模組）。純計算，不依賴 three；畫面與面板讀同一份結果。
 *
 * 模型與限制（面板會列出）：
 * - 直射光：Beer–Lambert，I = S·cosθ·exp(−τ/cosθ)。S＝1361 W/m²（IAU 2015 B3 標稱太陽常數）÷ 火星此刻日距²（星曆）。
 * - 直射＋漫射：不吸收、只散射的二流（Eddington）近似 T = 1/(1+¾(1−g)τ)，g＝0.65。真實沙塵會吸收，所以這是**上限**。
 * - 光學厚度 τ 隨時間的變化是教學示意（擴張 20 日、之後以 45 日的 e 折時間落塵），不是某一次沙塵暴的重播或預報。
 * - 時間取自世界時間（JD TDB）：暫停、倒轉、倍率、跳日期都一致；開始之前就是平時的天空。
 *
 * 來源：NASA/NSSDCA Mars Fact Sheet（地表空氣密度約 0.020 kg/m³、沙塵暴風速 17–30 m/s）、Earth Fact Sheet（1.217 kg/m³）；
 * NASA/JPL 2018-06 機會號（Opportunity）量到 τ≈10.8，平時約 0.5。
 */
export const SOLAR_CONSTANT_W_M2 = 1361;
export const CLEAR_TAU = 0.5;
export const RECORD_TAU = 10.8;
export const PEAK_TAU_LIMITS = { min: 1, max: 11 } as const;
export const GROW_DAYS = 20;
export const DECAY_DAYS = 45;
/** 時間軸長度（日）。 */
export const STORM_DAYS = 160;
const ASYMMETRY_G = 0.65;
const RHO_MARS_KG_M3 = 0.02;
const RHO_EARTH_KG_M3 = 1.217;
/** 火星北極（IAU WGCCRE；ICRF 赤經、赤緯）。 */
const POLE_RA_DEG = 317.68143;
const POLE_DEC_DEG = 52.8865;
const DEG = Math.PI / 180;

/** 起點（示意）：北半球 Acidalia 一帶，沙塵暴常見的南下路徑。 */
export const SEED_LAT_DEG = 40;
export const SEED_LON_DEG = -30;

export interface DustState {
  /** 起始範圍內的光學厚度。 */
  readonly tau: number;
  /** 沙塵鋒面離起點的角半徑（度）；180＝覆蓋全球。 */
  readonly radiusDeg: number;
  readonly phase: 'clear' | 'growing' | 'global' | 'decaying';
}

/** 沙塵暴開始後 `days` 日的狀態；開始之前是平時的天空。 */
export function dustAt(days: number, peakTau: number): DustState {
  if (!Number.isFinite(days) || days <= 0) return { tau: CLEAR_TAU, radiusDeg: 0, phase: 'clear' };
  if (days < GROW_DAYS) {
    const x = days / GROW_DAYS;
    const s = x * x * (3 - 2 * x);
    return { tau: CLEAR_TAU + (peakTau - CLEAR_TAU) * s, radiusDeg: 180 * s, phase: 'growing' };
  }
  const tau = CLEAR_TAU + (peakTau - CLEAR_TAU) * Math.exp(-(days - GROW_DAYS) / DECAY_DAYS);
  return { tau, radiusDeg: 180, phase: tau > CLEAR_TAU + (peakTau - CLEAR_TAU) * 0.75 ? 'global' : 'decaying' };
}

export interface Sunlight {
  /** 大氣頂、垂直入射（W/m²）。 */
  readonly topWM2: number;
  /** 地面水平面的直射光（W/m²）。 */
  readonly directWM2: number;
  /** 地面水平面的直射＋漫射光上限（W/m²；忽略沙塵吸收）。 */
  readonly totalMaxWM2: number;
}

export function sunlight(distanceAu: number, tau: number, sunElevationDeg = 90): Sunlight {
  const topWM2 = SOLAR_CONSTANT_W_M2 / (distanceAu * distanceAu);
  const mu = Math.sin(Math.max(0, Math.min(90, sunElevationDeg)) * DEG);
  if (mu <= 0) return { topWM2, directWM2: 0, totalMaxWM2: 0 };
  const directWM2 = topWM2 * mu * Math.exp(-tau / mu);
  return { topWM2, directWM2, totalMaxWM2: Math.max(directWM2, (topWM2 * mu) / (1 + 0.75 * (1 - ASYMMETRY_G) * tau)) };
}

/** 風的動壓 ½ρv²（Pa）與「地球上吹起來一樣用力」的等效風速（m/s）。 */
export function windPush(speedMS: number): { readonly pressurePa: number; readonly earthEquivalentMS: number } {
  return { pressurePa: 0.5 * RHO_MARS_KG_M3 * speedMS * speedMS, earthEquivalentMS: speedMS * Math.sqrt(RHO_MARS_KG_M3 / RHO_EARTH_KG_M3) };
}

const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: Vec3, b: Vec3): Vec3 => vec3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
const unit = (v: Vec3): Vec3 => scale(v, 1 / length(v));

/** 火星的季節角 Ls（度；0＝北半球春分）與日距（AU），由星曆的位置（前後兩日定出軌道面）與自轉軸計算。 */
export function marsSeason(provider: EphemerisProvider, jdTdb: number): { readonly lsDeg: number; readonly distanceAu: number } {
  const helio = (jd: number): Vec3 => sub(provider.getState('mars', jd).positionKm, provider.getState('sun', jd).positionKm);
  const r = helio(jdTdb);
  const n = unit(cross(r, helio(jdTdb + 2)));
  const pole = vec3(Math.cos(POLE_DEC_DEG * DEG) * Math.cos(POLE_RA_DEG * DEG), Math.cos(POLE_DEC_DEG * DEG) * Math.sin(POLE_RA_DEG * DEG), Math.sin(POLE_DEC_DEG * DEG));
  const x = unit(cross(pole, n)); // 春分時從火星看太陽的方向
  const y = cross(n, x);
  const sun = scale(r, -1);
  const ls = Math.atan2(dot(sun, y), dot(sun, x)) / DEG;
  return { lsDeg: (ls + 360) % 360, distanceAu: length(r) / AU_KM };
}

/** Ls 180–330：火星南半球春夏、接近近日點，全球沙塵暴多半發生在這段期間。 */
export const isDustSeason = (lsDeg: number): boolean => lsDeg >= 180 && lsDeg <= 330;

interface MarsDustStore {
  readonly startJdTdb: number | null;
  readonly peakTau: number;
  start(jdTdb: number): void;
  setPeak(tau: number): void;
  stop(): void;
}

export const useMarsDust = create<MarsDustStore>()((set) => ({
  startJdTdb: null,
  peakTau: 8,
  start: (jdTdb) => set({ startJdTdb: jdTdb }),
  setPeak: (t) => Number.isFinite(t) && set({ peakTau: Math.min(PEAK_TAU_LIMITS.max, Math.max(PEAK_TAU_LIMITS.min, t)) }),
  stop: () => set({ startJdTdb: null }),
}));

/** 目前世界時間的沙塵狀態（畫面與面板共用）。 */
export function currentDust(jdTdb: number): DustState & { readonly days: number } {
  const s = useMarsDust.getState();
  const days = s.startJdTdb === null ? 0 : jdTdb - s.startJdTdb;
  return { ...dustAt(days, s.peakTau), days };
}
