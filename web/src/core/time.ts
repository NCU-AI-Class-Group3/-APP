/**
 * 時間規範（科學計算層）。
 *
 * - 內部模擬時間以「儒略日 TDB」(Julian Date, Barycentric Dynamical Time) 表示。
 * - JavaScript `Date` 為 UTC（無閏秒），只在 UI 輸入／顯示時使用。
 * - UTC → TT 需加上 ΔAT（累積閏秒）+ 32.184 s；TDB 與 TT 差距 < 2 ms，本專案視為相等。
 * - Phase 2 起若需高精度，改用 astronomy-engine 或後端 Skyfield 的時間尺度轉換。
 */

/** J2000.0 曆元（2000-01-01 12:00:00 TT）的儒略日。 */
export const J2000_JD = 2_451_545.0;

/** Unix epoch（1970-01-01T00:00:00Z）的儒略日（UTC）。 */
export const UNIX_EPOCH_JD = 2_440_587.5;

export const SECONDS_PER_DAY = 86_400;

/** 一儒略世紀的日數。 */
export const DAYS_PER_JULIAN_CENTURY = 36_525;

/** TT − TAI（秒，固定值）。 */
export const TT_MINUS_TAI_SECONDS = 32.184;

/**
 * IERS 閏秒表：[生效 UTC 時刻 (ms since Unix epoch), TAI − UTC 秒]。
 * 最後一筆為 2017-01-01（37 s）；IERS 公告新閏秒時需在此追加。
 * 1972 年以前 UTC 定義不同，本專案以 10 s 近似（誤差數秒，對展示用途可接受）。
 */
const LEAP_SECONDS_TABLE: ReadonlyArray<readonly [string, number]> = [
  ['1972-01-01', 10], ['1972-07-01', 11], ['1973-01-01', 12], ['1974-01-01', 13],
  ['1975-01-01', 14], ['1976-01-01', 15], ['1977-01-01', 16], ['1978-01-01', 17],
  ['1979-01-01', 18], ['1980-01-01', 19], ['1981-07-01', 20], ['1982-07-01', 21],
  ['1983-07-01', 22], ['1985-07-01', 23], ['1988-01-01', 24], ['1990-01-01', 25],
  ['1991-01-01', 26], ['1992-07-01', 27], ['1993-07-01', 28], ['1994-07-01', 29],
  ['1996-01-01', 30], ['1997-07-01', 31], ['1999-01-01', 32], ['2006-01-01', 33],
  ['2009-01-01', 34], ['2012-07-01', 35], ['2015-07-01', 36], ['2017-01-01', 37],
];

const LEAP_SECONDS: ReadonlyArray<readonly [number, number]> = LEAP_SECONDS_TABLE.map(
  ([d, s]) => [Date.parse(`${d}T00:00:00Z`), s] as const,
);

/** TAI − UTC（秒），即累積閏秒 ΔAT。 */
export function taiMinusUtcSeconds(date: Date): number {
  const t = date.getTime();
  let result = 10;
  for (const [start, seconds] of LEAP_SECONDS) {
    if (t >= start) result = seconds;
    else break;
  }
  return result;
}

/** UTC Date → 儒略日（UTC 尺度）。 */
export function dateToJulianDateUtc(date: Date): number {
  return date.getTime() / 86_400_000 + UNIX_EPOCH_JD;
}

/** 儒略日（UTC 尺度）→ UTC Date（四捨五入到毫秒，因 Date 只存整數毫秒）。 */
export function julianDateUtcToDate(jdUtc: number): Date {
  return new Date(Math.round((jdUtc - UNIX_EPOCH_JD) * 86_400_000));
}

/** UTC Date → 儒略日 TDB（近似：TDB ≈ TT = UTC + ΔAT + 32.184 s）。 */
export function dateToJulianDateTdb(date: Date): number {
  const ttMinusUtc = taiMinusUtcSeconds(date) + TT_MINUS_TAI_SECONDS;
  return dateToJulianDateUtc(date) + ttMinusUtc / SECONDS_PER_DAY;
}

/** 儒略日 TDB → UTC Date（近似：TDB ≈ TT；閏秒當下可能有 1 s 誤差）。 */
export function julianDateTdbToDate(jdTdb: number): Date {
  const approx = julianDateUtcToDate(jdTdb - (37 + TT_MINUS_TAI_SECONDS) / SECONDS_PER_DAY);
  const ttMinusUtc = taiMinusUtcSeconds(approx) + TT_MINUS_TAI_SECONDS;
  return julianDateUtcToDate(jdTdb - ttMinusUtc / SECONDS_PER_DAY);
}

/** 儒略日 TDB → 自 J2000 起算的儒略世紀數（軌道要素常用的時間引數 T）。 */
export function julianCenturiesSinceJ2000(jdTdb: number): number {
  return (jdTdb - J2000_JD) / DAYS_PER_JULIAN_CENTURY;
}
