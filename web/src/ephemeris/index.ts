import type { EphemerisProvider } from '../contracts/ephemeris';
import { AstronomyEngineProvider } from './astronomyEngineProvider';

export { AstronomyEngineProvider, isWithinValidatedRange, VALIDATED_RANGE_JD_TDB } from './astronomyEngineProvider';

/**
 * 星曆模組進入點（負責人：C）。App 只透過此函式取得星曆提供者。
 *
 * Phase 1：回傳 astronomy-engine 正式提供者（太陽、八大行星、月球；日心 ICRF km）。
 * A 的 MockEphemerisProvider（web/src/mocks/）保留為測試工具，不再是 App 的預設。
 *
 * 超出驗證區間（1850–2150 TDB）的行為採 'extrapolate'：使用者可把模擬時間調到任意日期，
 * 若在渲染迴圈中擲錯會讓整個場景崩潰。UI 可用 isWithinValidatedRange() 顯示「超出驗證範圍」提示。
 * 正式行為待 Issue #8 D6 由 A 定案。
 */
export function createEphemerisProvider(): EphemerisProvider {
  return new AstronomyEngineProvider({ outOfRange: 'extrapolate' });
}
