/**
 * SpaceLab 共用物理常數（SI）。純資料；每筆帶單位、來源與查證狀態。
 * 太陽層（R☉、無因次 B）與地球層（R_E、Tesla）共用本檔與 `core/vector` 的 Vec3，不各自定義常數。
 */
import { sci } from './types';

const N = 'CODATA 2018／2019 SI；本輪未重新開啟來源頁核對。';

export const ELEMENTARY_CHARGE_C = sci(1.602176634e-19, 'C', 'secondary', ['codata2018'], `2019 SI 定義值（精確）。${N}`);
export const BOLTZMANN_J_PER_K = sci(1.380649e-23, 'J/K', 'secondary', ['codata2018'], `2019 SI 定義值（精確）。${N}`);
export const ELECTRON_MASS_KG = sci(9.1093837015e-31, 'kg', 'secondary', ['codata2018'], N);
export const PROTON_MASS_KG = sci(1.67262192369e-27, 'kg', 'secondary', ['codata2018'], N);
export const VACUUM_PERMITTIVITY_F_PER_M = sci(8.8541878128e-12, 'F/m', 'secondary', ['codata2018'], N);
export const VACUUM_PERMEABILITY_H_PER_M = sci(1.25663706212e-6, 'H/m', 'secondary', ['codata2018'], N);
export const SPEED_OF_LIGHT_M_PER_S = sci(299792458, 'm/s', 'secondary', ['codata2018'], `SI 定義值（精確）。${N}`);
export const GM_SUN_M3_PER_S2 = sci(1.3271244e20, 'm^3/s^2', 'secondary', ['codata2018'], 'IAU 2015 Resolution B3 標稱值 (GM)☉ᴺ。');
export const SOLAR_RADIUS_M = sci(6.957e8, 'm', 'secondary', ['codata2018'], 'IAU 2015 Resolution B3 標稱太陽半徑。');
export const ASTRONOMICAL_UNIT_M = sci(1.495978707e11, 'm', 'secondary', ['codata2018'], 'IAU 2012 定義值（精確）。');
export const EARTH_RADIUS_M = sci(6.3712e6, 'm', 'secondary', ['slMagPrototype'], '地磁學慣用參考半徑 6371.2 km（IGRF 慣例）；本輪未讀 IGRF 原文。');
/** 地球偶極赤道表面場強（Tesla）。教學用圓整值；實際 IGRF 偶極項隨年代變化。 */
export const EARTH_DIPOLE_EQUATOR_T = sci(3.1e-5, 'T', 'secondary', ['slMagPrototype'], '教學慣用圓整值 ≈0.31 G；與 SL-MAG 原型一致。非特定年代 IGRF 值。');

export const PHYSICS = {
  e: ELEMENTARY_CHARGE_C.value,
  kB: BOLTZMANN_J_PER_K.value,
  me: ELECTRON_MASS_KG.value,
  mp: PROTON_MASS_KG.value,
  eps0: VACUUM_PERMITTIVITY_F_PER_M.value,
  mu0: VACUUM_PERMEABILITY_H_PER_M.value,
  c: SPEED_OF_LIGHT_M_PER_S.value,
  gmSun: GM_SUN_M3_PER_S2.value,
  rSunM: SOLAR_RADIUS_M.value,
  auM: ASTRONOMICAL_UNIT_M.value,
  rEarthM: EARTH_RADIUS_M.value,
  bEqEarthT: EARTH_DIPOLE_EQUATOR_T.value,
} as const;

/** 有限值檢查：不合法輸入一律拋 RangeError（與 P1D 契約一致）。 */
export function requireFinite(value: number, name: string, min = -Infinity, max = Infinity): number {
  if (!Number.isFinite(value) || value < min || value > max) throw new RangeError(`${name} 需為 [${min}, ${max}] 內的有限值（收到 ${value}）`);
  return value;
}
