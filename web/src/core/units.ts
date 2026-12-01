/**
 * 單位與物理常數（科學計算層）。
 *
 * 規範：
 * - 距離一律以 km 為單位（變數名稱加上 `Km` 後綴）。
 * - 速度 km/s、角度在計算中一律使用 rad（`Rad` 後綴），僅在 UI 顯示時轉為度。
 * - 時間見 ./time.ts。
 */

/** IAU 2012 天文單位定義（精確值）。 */
export const AU_KM = 149_597_870.7;

/** 光速（km/s，精確值）。 */
export const SPEED_OF_LIGHT_KM_S = 299_792.458;

/** 光年（km），以儒略年 365.25 日計。 */
export const LIGHT_YEAR_KM = SPEED_OF_LIGHT_KM_S * 86_400 * 365.25;

/** 秒差距（km）= 648000/π AU（IAU 2015 B2）。 */
export const PARSEC_KM = (648_000 / Math.PI) * AU_KM;

/**
 * J2000 平黃赤交角 84381.448″（IAU 1976）。
 * 與 JPL Horizons `REF_PLANE=ECLIPTIC`（Ecliptic of J2000.0）及 NAIF `ECLIPJ2000` 相同，
 * 讓本專案的 ECLIPJ2000 可直接與 Horizons／SPICE 黃道輸出比對（Issue #8 D1 定案）。
 * IAU 2006 值為 84381.406″，相差 0.042″；科學層只輸出 ICRF，不受影響。
 */
export const OBLIQUITY_J2000_RAD = (84_381.448 / 3600) * (Math.PI / 180);

export const DEG_TO_RAD = Math.PI / 180;
export const RAD_TO_DEG = 180 / Math.PI;

export const kmToAu = (km: number): number => km / AU_KM;
export const auToKm = (au: number): number => au * AU_KM;
