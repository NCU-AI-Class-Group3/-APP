/*! @license astronomy-engine 2.1.19 — MIT License
 * Copyright (c) 2019-2023 Don Cross <cosinekitty@gmail.com>
 * https://github.com/cosinekitty/astronomy
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
import { AstroTime, Body, HelioState } from 'astronomy-engine';
import type { EphemerisProvider } from '../contracts/ephemeris';
import { J2000_JD, SECONDS_PER_DAY } from '../core/time';
import type { BodyId, StateVector } from '../core/types';
import { AU_KM } from '../core/units';
import { vec3, ZERO } from '../core/vector';
import { BODY_CATALOG, findCatalogEntry, type BodyCatalogEntry } from '../data/bodyCatalog';

/**
 * 正式星曆提供者（負責人：C）：以 astronomy-engine 2.1.19（MIT，Copyright (c) 2019-2023 Don Cross）
 * 即時計算太陽、八大行星與月球的日心 ICRF 狀態向量。
 *
 * 規範（contracts/ephemeris.ts）：同步、純函式；輸出 frame='ICRF'、centerId='sun'、km、km/s。
 *
 * 科學定義：
 * - 原點＝太陽本體中心；太陽本身回傳零向量。
 * - `earth` ＝地球本體中心（Body.Earth），**不是**地月質心（Body.EMB）。
 * - astronomy-engine 的 HelioState 輸出 J2000 平赤道（EQJ），本專案視為 ICRF（框架偏差約 20 mas，見 core/frames.ts）。
 * - 時間：直接以 TT 建立 AstroTime（TDB ≈ TT，差 < 2 ms），**不經 JS Date**。
 *   若傳入 Date，astronomy-engine 會把它當 UT 並套用自己的 ΔT 外推；2026-12-01 其 TT−UT 為 75.6 s，
 *   而閏秒表的 TT−UTC 為 69.184 s，會多出約 6.4 s（地球約 190 km）。
 *
 * 精度：Horizons（DE441）回歸測試見 horizonsRegression.test.ts；驗收門檻為 ROADMAP 的 36″。
 */

/** C 以 Horizons 實際驗證過的區間：1850-01-01 至 2150-01-01（TDB 0h）。 */
export const VALIDATED_RANGE_JD_TDB: readonly [number, number] = [2_396_758.5, 2_506_331.5];

/**
 * 超出驗證區間時的行為（Issue #8 D6 待 A 定案）：
 * - 'throw'：擲出 RangeError。
 * - 'extrapolate'：照常計算（astronomy-engine 未公告日期上下限），由呼叫端以 isWithinValidatedRange() 判斷是否顯示警告。
 * 無論哪一種，非有限數值（NaN、±Infinity）一律擲出 RangeError。
 */
export type OutOfRangePolicy = 'throw' | 'extrapolate';

export interface AstronomyEngineProviderOptions {
  readonly outOfRange?: OutOfRangePolicy;
}

const ENGINE_BODY: Readonly<Record<BodyId, Body>> = {
  mercury: Body.Mercury,
  venus: Body.Venus,
  earth: Body.Earth,
  mars: Body.Mars,
  jupiter: Body.Jupiter,
  saturn: Body.Saturn,
  uranus: Body.Uranus,
  neptune: Body.Neptune,
  moon: Body.Moon,
};

const KM_PER_S_PER_AU_PER_DAY = AU_KM / SECONDS_PER_DAY;

export function isWithinValidatedRange(jdTdb: number): boolean {
  return Number.isFinite(jdTdb) && jdTdb >= VALIDATED_RANGE_JD_TDB[0] && jdTdb <= VALIDATED_RANGE_JD_TDB[1];
}

export class AstronomyEngineProvider implements EphemerisProvider {
  readonly id = 'astronomy-engine';
  readonly engineVersion = '2.1.19';
  readonly validatedRangeJdTdb = VALIDATED_RANGE_JD_TDB;
  readonly outOfRange: OutOfRangePolicy;

  constructor(options: AstronomyEngineProviderOptions = {}) {
    this.outOfRange = options.outOfRange ?? 'throw';
  }

  listBodies(): readonly BodyCatalogEntry[] {
    return BODY_CATALOG;
  }

  getBody(bodyId: BodyId): BodyCatalogEntry {
    const entry = findCatalogEntry(bodyId);
    if (!entry) throw new Error(`Unknown body id: ${bodyId}`);
    return entry;
  }

  getState(bodyId: BodyId, jdTdb: number): StateVector {
    this.getBody(bodyId); // 未知 id 擲出 Error
    if (!Number.isFinite(jdTdb)) throw new RangeError(`Invalid jdTdb: ${jdTdb}`);
    if (this.outOfRange === 'throw' && !isWithinValidatedRange(jdTdb)) {
      throw new RangeError(
        `jdTdb ${jdTdb} is outside the validated range ${VALIDATED_RANGE_JD_TDB[0]}–${VALIDATED_RANGE_JD_TDB[1]} (1850–2150 TDB)`,
      );
    }
    const base = { bodyId, frame: 'ICRF', centerId: 'sun', epochJdTdb: jdTdb } as const;
    if (bodyId === 'sun') return { ...base, positionKm: ZERO, velocityKmS: ZERO };

    const engineBody = ENGINE_BODY[bodyId];
    if (engineBody === undefined) throw new Error(`No astronomy-engine mapping for ${bodyId}`);
    const s = HelioState(engineBody, AstroTime.FromTerrestrialTime(jdTdb - J2000_JD));
    return {
      ...base,
      positionKm: vec3(s.x * AU_KM, s.y * AU_KM, s.z * AU_KM),
      velocityKmS: vec3(s.vx * KM_PER_S_PER_AU_PER_DAY, s.vy * KM_PER_S_PER_AU_PER_DAY, s.vz * KM_PER_S_PER_AU_PER_DAY),
    };
  }
}
