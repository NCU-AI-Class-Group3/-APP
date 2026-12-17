/** P1D 獨立解析基準：直接呼叫正式科學模組，不依賴 reference 實作。 */
import { describe, expect, it } from 'vitest';
import { vec3, type Vec3 } from '../../core/vector';
import { cross, dot, wrapLongitudeDeg } from '../vec';
import { SUN_CONSTANTS } from './constants';
import { cycleState, DEFAULT_CYCLE_ANCHOR } from './cycle';
import { dipoleLineError, dipoleLShell, dipoleFootLatitudeDeg, dipoleFieldMagnitude } from './dipoleAnalytic';
import { traceFieldLine, traceFromFootpoint, traceOneWay, resolveTraceOptions } from './fieldLine';
import { icrfToSunBodyMatrix, latLonToVec, mat3Apply, sunBodyToRenderYUp, vecToLatLon } from './frames';
import { leadingPolarity, followingPolarity, type Polarity } from './hale';
import { bipoleFootLatitudes, joyTiltDeg } from './joy';
import { createBipole, createMagneticModel, fieldAt, radialFieldAt, type MagneticModel, type BipoleSpec } from './magnetic';
import { advanceLongitudeDeg, shearLagDeg, siderealRateDegPerDay, SNODGRASS_ULRICH_1990_DOPPLER } from './rotation';

const norm = (v: Vec3): number => Math.hypot(v.x, v.y, v.z);
const distance = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const last = (p: readonly Vec3[]): Vec3 => p[p.length - 1]!;
const deg = Math.PI / 180;
const axial = { axisTiltDeg: 0, axisAzimuthDeg: 0, equatorialField: 1, polarity: 1 } as const;
const model = createMagneticModel(axial);
const bipole: BipoleSpec = { latDeg: 20, lonDeg: 30, separationDeg: 6, tiltDeg: 8, leadingPolarity: 1, peakRadialField: 20 };
const mixed = createMagneticModel({ ...axial, axisTiltDeg: 30, axisAzimuthDeg: 40 }, [bipole, { ...bipole, latDeg: -25, lonDeg: 157, separationDeg: 12, tiltDeg: 14, leadingPolarity: -1, peakRadialField: 10 }]);

describe('獨立科學驗證：解析解及數值收斂', () => {
  it('L=2：四階收斂（場線最大徑向殘差），共軛足點誤差量測', () => {
    const results = [0.1, 0.05, 0.025, 0.0125].map((h) => {
      const line = traceFromFootpoint(model, 45, 0, { stepRsun: h });
      expect(line.classification).toBe('closed');
      const radial = dipoleLineError(line.points, vec3(0, 0, 1), 2).maxRelativeRadial;
      const endpointRsun = distance(last(line.points), vec3(Math.SQRT1_2, 0, -Math.SQRT1_2));
      expect(Math.abs(norm(last(line.points)) - 1)).toBeLessThan(1e-9);
      return { h, radial, endpointRsun };
    });
    const orders = results.slice(1).map((v, i) => Math.log2(results[i]!.radial / v.radial));
    console.log('AUDIT RK4', JSON.stringify({ results, orders }));
    for (const order of orders) { expect(order).toBeGreaterThan(3.8); expect(order).toBeLessThan(4.2); }
    expect(results[3]!.endpointRsun).toBeLessThan(1e-8);
  });

  it('解析偶極場強、極限及單位：B/B_ref 無因次，r 以 R☉ 表示', () => {
    const p = vec3(1.2, 0.4, 0.6);
    const q = vec3(2 * p.x, 2 * p.y, 2 * p.z);
    const b = fieldAt(model, p), b2 = fieldAt(model, q);
    expect(distance(b, vec3(8 * b2.x, 8 * b2.y, 8 * b2.z))).toBeLessThan(1e-12);
    expect(norm(fieldAt(model, vec3(0, 0, 1)))).toBeCloseTo(2, 12);
    expect(norm(fieldAt(model, vec3(1, 0, 0)))).toBeCloseTo(1, 12);
    expect(dipoleLShell(90)).toBe(Infinity);
    expect(dipoleFootLatitudeDeg(Infinity)).toBe(90);
    expect(() => dipoleFieldMagnitude(0, 30, 1)).toThrow(RangeError);
    expect(() => dipoleLineError([vec3(NaN, 0, 1)], vec3(0, 0, 1), 2)).toThrow(RangeError);
  });

  it('混合勢場：中央差分 ∇·B、∇×B 除以 |B|（R☉⁻¹），二階收斂', () => {
    const points = [latLonToVec(22, 31), vec3(1.2, 0.3, 0.4), vec3(-1.2, 0.6, -0.7), vec3(0.2, -0.4, 1.5)];
    const residual = (p: Vec3, h: number): { div: number; curl: number } => {
      const col = (axis: 'x' | 'y' | 'z'): Vec3 => {
        const hi = fieldAt(mixed, { ...p, [axis]: p[axis] + h });
        const lo = fieldAt(mixed, { ...p, [axis]: p[axis] - h });
        return vec3((hi.x - lo.x) / (2 * h), (hi.y - lo.y) / (2 * h), (hi.z - lo.z) / (2 * h));
      };
      const dx = col('x'), dy = col('y'), dz = col('z'), b = norm(fieldAt(mixed, p));
      return { div: Math.abs(dx.x + dy.y + dz.z) / b, curl: norm(vec3(dy.z - dz.y, dz.x - dx.z, dx.y - dy.x)) / b };
    };
    const values = [4e-5, 2e-5, 1e-5].map(h => {
      const e = points.map(p => residual(p, h));
      return { h, div: Math.max(...e.map(x => x.div)), curl: Math.max(...e.map(x => x.curl)) };
    });
    console.log('AUDIT derivatives', JSON.stringify(values));
    for (const key of ['div', 'curl'] as const) {
      expect(values[2]![key]).toBeLessThan(1e-6);
      for (let i = 1; i < values.length; i++) {
        const order = Math.log2(values[i - 1]![key] / values[i]![key]);
        expect(order).toBeGreaterThan(1.8); expect(order).toBeLessThan(2.2);
      }
    }
  });

  it('混合勢場：封閉球面淨磁通，獨立 Simpson × 週期梯形求積', () => {
    const flux = (n: number, radiusRsun: number) => {
      let signed = 0, unsigned = 0;
      for (let i = 0; i <= n; i++) {
        const theta = i * Math.PI / n;
        const weight = (i === 0 || i === n ? 1 : i % 2 === 1 ? 4 : 2) * Math.sin(theta);
        for (let j = 0; j < 2 * n; j++) {
          const phi = j * Math.PI / n;
          const p = vec3(radiusRsun * Math.sin(theta) * Math.cos(phi), radiusRsun * Math.sin(theta) * Math.sin(phi), radiusRsun * Math.cos(theta));
          const br = radialFieldAt(mixed, p);
          signed += weight * br; unsigned += weight * Math.abs(br);
        }
      }
      const area = (Math.PI / n) ** 2 * radiusRsun ** 2 / 3;
      return { n, radiusRsun, net: signed * area, unsigned: unsigned * area, ratio: Math.abs(signed) / unsigned };
    };
    const values = [1, 1.4, 2].flatMap(r => [64, 128, 256].map(n => flux(n, r)));
    console.log('AUDIT flux', JSON.stringify(values));
    for (let i = 0; i < values.length; i += 3) {
      expect(values[i + 1]!.ratio).toBeLessThan(values[i]!.ratio);
      expect(values[i + 2]!.ratio).toBeLessThan(values[i + 1]!.ratio);
      expect(values[i + 2]!.ratio).toBeLessThan(1e-8);
    }
  });

  it('場強整體乘正係數時，正規化 RK4 路徑不變（遠離零場門檻）', () => {
    const scaled = createMagneticModel({ ...axial, equatorialField: 100 }, [{ ...bipole, peakRadialField: 2000 }]);
    const original = createMagneticModel(axial, [bipole]);
    const seed = latLonToVec(45, 80);
    const a = traceFieldLine(original, seed), b = traceFieldLine(scaled, seed);
    expect(a.classification).toBe(b.classification);
    expect(a.points.length).toBe(b.points.length);
    expect(Math.max(...a.points.map((p, i) => distance(p, b.points[i]!)))).toBeLessThan(1e-11);
  });
});

describe('正式介面：自轉、Hale、Joy、座標', () => {
  it('參考系組合：本體局部差動自轉＋IAU 剛體轉動＝恆星自轉', () => {
    const frameRate = SUN_CONSTANTS.CARRINGTON_SIDEREAL_RATE_DEG_PER_DAY.value;
    const days = 7.3, lat = 60, lon = 170;
    const local = advanceLongitudeDeg(lon, lat, days, SNODGRASS_ULRICH_1990_DOPPLER, frameRate);
    expect(wrapLongitudeDeg(local + frameRate * days)).toBeCloseTo(advanceLongitudeDeg(lon, lat, days), 10);
    expect(advanceLongitudeDeg(lon, lat, days, SNODGRASS_ULRICH_1990_DOPPLER, siderealRateDegPerDay(lat))).toBe(lon);
  });

  it('IAU W：獨立以 J2000 北極 × 太陽北極建立節點與本初子午線', () => {
    // NAIF pck00011 BODY10；不使用被測矩陣建構法作為真值。
    const ra = 286.13 * deg, dec = 63.87 * deg;
    const pole = vec3(Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec));
    const node = vec3(-Math.sin(ra), Math.cos(ra), 0);
    const perpendicular = cross(pole, node);
    for (const day of [0, 17.25, -100]) {
      const w = (84.176 + 14.1844 * day) * deg;
      const x = vec3(node.x * Math.cos(w) + perpendicular.x * Math.sin(w), node.y * Math.cos(w) + perpendicular.y * Math.sin(w), node.z * Math.cos(w) + perpendicular.z * Math.sin(w));
      const y = cross(pole, x);
      const m = icrfToSunBodyMatrix(w / deg);
      expect(distance(mat3Apply(m, x), vec3(1, 0, 0))).toBeLessThan(1e-12);
      expect(distance(mat3Apply(m, y), vec3(0, 1, 0))).toBeLessThan(1e-12);
      expect(distance(mat3Apply(m, pole), vec3(0, 0, 1))).toBeLessThan(1e-12);
    }
  });

  it('經度反子午線、極點與近極緯度往返，Y-up 保持右手方向', () => {
    expect(vecToLatLon(vec3(-1, -0, 0)).lonDeg).toBe(180);
    expect(vecToLatLon(latLonToVec(90, 100)).lonDeg).toBe(0);
    expect(vecToLatLon(latLonToVec(89.9999999, -179.9)).latDeg).toBeCloseTo(89.9999999, 9);
    const a = sunBodyToRenderYUp(vec3(1, 0, 0)), b = sunBodyToRenderYUp(vec3(0, 1, 0));
    expect(distance(cross(a, b), sunBodyToRenderYUp(vec3(0, 0, 1)))).toBeLessThan(1e-12);
    expect(() => latLonToVec(91, 0)).toThrow(RangeError);
    expect(() => latLonToVec(1, Infinity)).toThrow(RangeError);
    expect(() => icrfToSunBodyMatrix(0, 0, 91)).toThrow(RangeError);
  });

  it('絕對 Hale 錨點：Cycle 24 北負南正，Cycle 25 北正南負，至少 10 週期', () => {
    for (let cycle = 20; cycle <= 29; cycle++) {
      const sign = cycle % 2 === 0 ? -1 : 1;
      expect(leadingPolarity(20, cycle)).toBe(sign);
      expect(leadingPolarity(-20, cycle)).toBe(-sign);
      expect(followingPolarity(20, cycle)).toBe(-sign);
    }
    expect(() => leadingPolarity(91, 25)).toThrow(RangeError);
    expect(() => leadingPolarity(20, 25, { northLeadingPolarityEvenCycle: 0 as Polarity })).toThrow(RangeError);
  });

  it('Joy 與磁場共用球面幾何：兩半球、反子午線、近極，前導朝 +λ', () => {
    for (const lat of [20, -20, 89, -89, 0]) {
      const s = createBipole({ ...bipole, latDeg: lat, lonDeg: 179, separationDeg: 10, tiltDeg: lat === 0 ? 0 : 45 });
      const a = vecToLatLon(s.leadingFootDir), b = vecToLatLon(s.followingFootDir);
      const expected = bipoleFootLatitudes(lat, 10, s.spec.tiltDeg);
      expect(a.latDeg).toBeCloseTo(expected.leadingLatDeg, 10);
      expect(b.latDeg).toBeCloseTo(expected.followingLatDeg, 10);
      expect(Math.acos(dot(s.leadingFootDir, s.followingFootDir)) / deg).toBeCloseTo(10, 10);
      const east = vec3(-Math.sin(179 * deg), Math.cos(179 * deg), 0);
      expect(dot(s.leadingFootDir, east)).toBeGreaterThan(0);
      expect(dot(s.followingFootDir, east)).toBeLessThan(0);
      if (lat !== 0) expect(Math.abs(a.latDeg)).toBeLessThan(Math.abs(b.latDeg));
    }
  });

  it('非有限係數、週期基準與執行期極性拒絕', () => {
    expect(() => siderealRateDegPerDay(1, { aDegPerDay: Infinity, bDegPerDay: 0, cDegPerDay: 0 })).toThrow(RangeError);
    expect(() => shearLagDeg(20, NaN)).toThrow(RangeError);
    expect(() => advanceLongitudeDeg(1, 20, Number.MAX_VALUE)).toThrow(RangeError);
    expect(() => cycleState(1, { ...DEFAULT_CYCLE_ANCHOR, startJd: NaN })).toThrow(RangeError);
    expect(() => cycleState(1, { ...DEFAULT_CYCLE_ANCHOR, lengthDays: Infinity })).toThrow(RangeError);
    expect(() => joyTiltDeg(89, Number.MAX_VALUE)).toThrow(RangeError);
    expect(() => createBipole({ ...bipole, leadingPolarity: 0 as Polarity })).toThrow(RangeError);
    expect(() => createMagneticModel({ ...axial, polarity: 0 as Polarity })).toThrow(RangeError);
  });
});

describe('終止與邊界回歸', () => {
  it('表面向內、切向退化與外界向外：不輸出域外點、不產生虛假閉合', () => {
    const inner = traceOneWay(model, vec3(0, 0, 1), -1);
    expect(inner.reason).toBe('surface'); expect(inner.lengthRsun).toBe(0); expect(inner.points).toHaveLength(1);
    const tangent = traceFieldLine(model, vec3(1, 0, 0));
    expect(tangent.classification).toBe('incomplete'); expect(tangent.lengthRsun).toBe(0);
    const foot = traceFromFootpoint(model, 0, 0);
    expect(foot.footPolarity).toBeNull(); expect(foot.classification).toBe('incomplete');
    const outer = traceOneWay(model, vec3(0, 0, 30), 1);
    expect(outer.reason).toBe('outside'); expect(outer.steps).toBe(0);
    expect(() => traceOneWay(model, vec3(0, 0, 31), 1)).toThrow(RangeError);
    expect(() => traceFieldLine(model, vec3(0, 0, 31))).toThrow(RangeError);
    expect(() => traceOneWay(model, vec3(0, 0, 0.9), 1)).toThrow(RangeError);
  });

  it('軸向直線與非預設邊界：解析長度、末點與截斷類別', () => {
    const line = traceFieldLine(model, vec3(0, 0, 2), { surfaceRadiusRsun: 1.25, outerRadiusRsun: 3.25, stepRsun: 0.125 });
    expect(line.tailEnd).toBe('surface'); expect(line.headEnd).toBe('outside');
    expect(line.classification).toBe('open'); // legacy API：計算域截斷，不是真實開放磁通
    expect(line.lengthRsun).toBeCloseTo(2, 12);
    expect(norm(line.points[0]!)).toBeCloseTo(1.25, 12); expect(norm(last(line.points))).toBeCloseTo(3.25, 12);
    for (const p of line.points) { expect(norm(p)).toBeGreaterThanOrEqual(1.25 - 1e-12); expect(norm(p)).toBeLessThanOrEqual(3.25 + 1e-12); }
  });

  it('零場、門檻等號、非有限場及無位移步長：終止且極性不造假', () => {
    const zero = traceFromFootpoint(createMagneticModel(null), 10, 10);
    expect(zero.footPolarity).toBeNull(); expect(zero.headEnd).toBe('zeroField');
    // 二進位精確的場強和門檻：避免 3*m-m 的十進位捨入造成假「等號」。
    const weak = createMagneticModel({ ...axial, equatorialField: 2 ** -42 });
    const t = traceFromFootpoint(weak, 90, 0, { minFieldNorm: 2 ** -41 });
    expect(norm(fieldAt(weak, vec3(0, 0, 1)))).toBe(2 ** -41);
    expect(t.headEnd).toBe('zeroField'); expect(t.footPolarity).toBeNull();
    const invalid = traceFieldLine(model, vec3(Infinity, 0, 0));
    expect(invalid.points).toHaveLength(0); expect(invalid.classification).toBe('incomplete');
    expect(traceOneWay(model, vec3(0, 0, 2), 1, { stepRsun: 1e-30 }).reason).toBe('nonFinite');
    expect(() => resolveTraceOptions({ minFieldNorm: Infinity })).toThrow(RangeError);
    expect(() => resolveTraceOptions({ maxSteps: Number.MAX_VALUE })).toThrow(RangeError);
    expect(() => traceOneWay(model, vec3(0, 0, 2), 0 as Polarity)).toThrow(RangeError);
  });

  it('RK4 中途磁零點：不把無效 stage 當作邊界或已接受步', () => {
    // 合成兩個軸向偶極，z=2 時 2/2³ − 2*(1.5/2)³/1.5³ = 0。
    // 這只是終止測試 fixture，不是活動區物理配置。
    const source = { ...createBipole(bipole), position: vec3(0, 0, 0.5), moment: vec3(0, 0, -0.421875) };
    const synthetic: MagneticModel = { ...model, bipoles: [source] };
    expect(norm(fieldAt(synthetic, vec3(0, 0, 2)))).toBeLessThan(1e-12);
    const t = traceOneWay(synthetic, vec3(0, 0, 1.9), -1, { stepRsun: 0.2 });
    expect(t.reason).toBe('zeroField'); expect(t.steps).toBe(0); expect(t.points).toHaveLength(1);
    const singular: MagneticModel = { ...model, bipoles: [{ ...source, position: vec3(0, 0, 2), moment: vec3(0, 0, 1) }] };
    const bad = traceOneWay(singular, vec3(0, 0, 1.9), 1, { stepRsun: 0.2 });
    expect(bad.reason).toBe('nonFinite'); expect(bad.steps).toBe(0); expect(bad.points).toHaveLength(1);
  });
});
