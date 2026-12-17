/**
 * 太陽內部結構剖面（SL-M1）。資料層級：`simulated`（標準太陽模型 Model S 的輸出，不是觀測）。
 *
 * 資料：Christensen-Dalsgaard et al. (1996) Model S 公開表 `cptrho.l5bi.d.15c` 的 25 列抽樣
 * （2026-12-18 直接下載並逐列抄錄，未改數值）。列間以 r 線性內插（ρ、p、T 於對數空間內插）。
 * 限制：抽樣表，列間內插誤差在梯度大的近表層較大；r/R > 1 與 r < 0 不提供。
 * 分層邊界（核心、輻射層、對流層）是教學分區：對流層底取 Model S 常引用的 ≈0.713 R☉，
 * 核心外緣 0.25 R☉ 為教學慣用值（`concept`，能量產生率並無銳利邊界）。
 */
import { requireFinite } from '../physics';
import { sci } from '../types';

export interface InteriorRow {
  /** r/R☉ */
  readonly r: number;
  /** 絕熱聲速（cm/s） */
  readonly soundSpeedCmS: number;
  /** 密度（g/cm³） */
  readonly densityGCm3: number;
  /** 壓力（dyn/cm²） */
  readonly pressureDynCm2: number;
  /** 絕熱指數 Γ1 */
  readonly gamma1: number;
  /** 溫度（K） */
  readonly temperatureK: number;
}

const row = (r: number, c: number, rho: number, p: number, g: number, t: number): InteriorRow => ({
  r,
  soundSpeedCmS: c,
  densityGCm3: rho,
  pressureDynCm2: p,
  gamma1: g,
  temperatureK: t,
});

/** Model S 抽樣（r 遞增）。數值逐列抄自原始表。 */
export const MODEL_S_SAMPLE: readonly InteriorRow[] = [
  row(0.0, 5.0465569e7, 1.5388936e2, 2.3492475e17, 1.6682847, 1.566847e7),
  row(0.0249489, 5.0639287e7, 1.4659092e2, 2.2532877e17, 1.6682671, 1.5456143e7),
  row(0.0497638, 5.0968211e7, 1.2881041e2, 2.0058142e17, 1.668242, 1.4879076e7),
  row(0.0749741, 5.1099276e7, 1.0734796e2, 1.6801906e17, 1.6682638, 1.4043964e7),
  row(0.0995961, 5.0787249e7, 8.7678003e1, 1.3556825e17, 1.6681767, 1.3103567e7),
  row(0.1498327, 4.8724559e7, 5.625475e1, 8.0060758e16, 1.6681509, 1.1135507e7),
  row(0.1996552, 4.5529096e7, 3.5052888e1, 4.3557965e16, 1.6681468, 9.3927482e6),
  row(0.2499539, 4.2110412e7, 2.0868394e1, 2.2183803e16, 1.6681381, 7.9458523e6),
  row(0.2997464, 3.9004661e7, 1.2086554e1, 1.1024726e16, 1.6678913, 6.7970855e6),
  row(0.3499797, 3.627039e7, 6.8694118, 5.4192529e15, 1.6675719, 5.869818e6),
  row(0.3991724, 3.392397e7, 3.9671441, 2.7384458e15, 1.6671979, 5.1315619e6),
  row(0.4495908, 3.1796816e7, 2.293828, 1.3913813e15, 1.6667941, 4.505148e6),
  row(0.4997651, 2.9901555e7, 1.3564155, 7.2779761e14, 1.6663632, 3.9811025e6),
  row(0.5495608, 2.8178095e7, 8.2265142e-1, 3.921163e14, 1.6658052, 3.5328443e6),
  row(0.5991948, 2.6545706e7, 5.1069841e-1, 2.1609796e14, 1.665338, 3.1331964e6),
  row(0.6496615, 2.4864241e7, 3.2181351e-1, 1.1950711e14, 1.6647956, 2.7474278e6),
  row(0.6994406, 2.2999216e7, 2.0947188e-1, 6.6566856e13, 1.6645381, 2.3309119e6),
  row(0.7126379, 2.2381742e7, 1.8869531e-1, 5.6789284e13, 1.664495, 2.1985569e6),
  row(0.7494824, 2.0380699e7, 1.4234149e-1, 3.5520859e13, 1.6645092, 1.8255622e6),
  row(0.7994891, 1.7638654e7, 9.212541e-2, 1.7216724e13, 1.6647913, 1.3704001e6),
  row(0.8499561, 1.475905e7, 5.384262e-2, 7.0381846e12, 1.6664119, 9.6177978e5),
  row(0.8999156, 1.1625208e7, 2.6296568e-2, 2.1309536e12, 1.6677332, 5.9965116e5),
  row(0.949886, 7.7886133e6, 7.9419773e-3, 2.8966576e11, 1.6632279, 2.7430139e5),
  row(0.9799893, 4.4462103e6, 1.441559e-3, 1.8068515e10, 1.5772116, 9.9653192e4),
  row(0.9899796, 2.826555e6, 3.2609988e-4, 1.7368053e9, 1.5000799, 4.5812556e4),
  row(1.0, 7.8925512e5, 1.9979759e-7, 7.608476e4, 1.6357894, 5.7775075e3),
];

/** 對流層底（r/R☉）。Model S 與日震學常引用 ≈0.713；本輪未讀日震反演原文，列 secondary。 */
export const CONVECTION_ZONE_BASE_R = sci(0.713, 'R_sun', 'secondary', ['modelS1996'], '日震學常引用值 ≈0.713 R☉；本輪僅由 Model S 表在該處取樣，未讀反演原文。');
/** 核心外緣（教學分區）。 */
export const CORE_OUTER_R = sci(0.25, 'R_sun', 'pending', [], '教學慣用分區；能量產生率隨半徑連續下降，無銳利邊界。');

export type InteriorZone = 'core' | 'radiative' | 'convective';

export function interiorZone(rOverR: number): InteriorZone {
  requireFinite(rOverR, 'r/R', 0, 1);
  if (rOverR < CORE_OUTER_R.value) return 'core';
  return rOverR < CONVECTION_ZONE_BASE_R.value ? 'radiative' : 'convective';
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const logLerp = (a: number, b: number, t: number): number => Math.exp(lerp(Math.log(a), Math.log(b), t));

/** 內插 Model S 剖面。r/R 需在 [0, 1]。 */
export function interiorAt(rOverR: number): InteriorRow {
  requireFinite(rOverR, 'r/R', 0, 1);
  const rows = MODEL_S_SAMPLE;
  let i = 0;
  while (i < rows.length - 2 && rows[i + 1]!.r < rOverR) i += 1;
  const a = rows[i]!;
  const b = rows[i + 1]!;
  const t = (rOverR - a.r) / (b.r - a.r);
  if (t <= 0) return a;
  if (t >= 1) return b;
  return {
    r: rOverR,
    soundSpeedCmS: lerp(a.soundSpeedCmS, b.soundSpeedCmS, t),
    densityGCm3: logLerp(a.densityGCm3, b.densityGCm3, t),
    pressureDynCm2: logLerp(a.pressureDynCm2, b.pressureDynCm2, t),
    gamma1: lerp(a.gamma1, b.gamma1, t),
    temperatureK: logLerp(a.temperatureK, b.temperatureK, t),
  };
}

/**
 * pp 鏈淨反應 4p → ⁴He 的質量虧損比例與每次反應釋能（教學計算）。
 * 質量採原子質量單位：¹H 1.007825 u、⁴He 4.002602 u（通行值；`secondary`，本輪未核對 AME 表）。
 */
export function ppChainEnergy(): { massDefectFraction: number; energyMeV: number } {
  const mH = 1.007825;
  const mHe = 4.002602;
  const dm = 4 * mH - mHe;
  return { massDefectFraction: dm / (4 * mH), energyMeV: dm * 931.494 };
}
