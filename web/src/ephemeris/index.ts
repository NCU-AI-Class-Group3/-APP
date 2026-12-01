import type { EphemerisProvider } from '../contracts/ephemeris';
import { MockEphemerisProvider } from '../mocks/mockEphemeris';

/**
 * 星曆模組進入點（負責人：C）。
 *
 * App 只透過此函式取得星曆提供者。C 在 Phase 1 以 astronomy-engine 實作
 * `EphemerisProvider` 後，改為回傳真實實作即可，其他模組不需修改。
 */
export function createEphemerisProvider(): EphemerisProvider {
  return new MockEphemerisProvider();
}
