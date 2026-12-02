import type { EphemerisProvider } from '../contracts/ephemeris';
import { AstronomyEngineProvider } from './astronomyEngineProvider';

export { AstronomyEngineProvider, isWithinValidatedRange, VALIDATED_COVERAGE, VALIDATED_RANGE_JD_TDB } from './astronomyEngineProvider';

/**
 * 星曆模組進入點（負責人：C）。App 只透過此函式取得星曆提供者。
 *
 * Phase 1：回傳 astronomy-engine 正式提供者（太陽、八大行星、月球；日心 ICRF km）。
 * A 的 MockEphemerisProvider（web/src/mocks/）保留為測試工具，不再是 App 的預設。
 *
 * 超出驗證區間（1850–2150 TDB）：依契約擲出 EphemerisRangeError（Issue #8 D6 定案，A 於 Phase 1 整合）。
 * App 的 store 會把模擬時間限制在 `coverage()` 內（app/store.ts 的 setTimeRange），
 * 因此渲染迴圈不會以超出範圍的時間呼叫 getState。不以 Kepler 近似模型外推（其有效範圍 1800–2050 更窄）。
 */
export function createEphemerisProvider(): EphemerisProvider {
  return new AstronomyEngineProvider({ outOfRange: 'throw' });
}
