import { describe, expect, it } from 'vitest';
import { vec3, type Vec3 } from '../../core/vector';
import { dipoleFootLatitudeDeg, dipoleLShell, dipoleLineError, magneticLatitudeDeg } from './dipoleAnalytic';
import { latLonToVec, vecToLatLon } from './frames';
import { resolveTraceOptions, traceFieldLine, traceFromFootpoint, traceOneWay } from './fieldLine';
import { createMagneticModel, dipoleAxis, type GlobalDipole } from './magnetic';

const r = (p: Vec3): number => Math.hypot(p.x, p.y, p.z);
const AXIAL: GlobalDipole = { axisTiltDeg: 0, axisAzimuthDeg: 0, equatorialField: 1, polarity: 1 };
const TILTED: GlobalDipole = { axisTiltDeg: 30, axisAzimuthDeg: 40, equatorialField: 1, polarity: 1 };
const last = <T>(a: readonly T[]): T => a[a.length - 1]!;

describe('RK4 積分精度：解析偶極場 r = L·cos²λ', () => {
  const model = createMagneticModel(AXIAL);
  const axis = dipoleAxis(AXIAL);

  it.each([20, 45, 60, 70])('足點磁緯度 %i°：ε_r（以 L 正規化）< 1e-8，出口緯度誤差 < 1e-6°，兩端在表面', (lam) => {
    const L = dipoleLShell(lam);
    const line = traceFromFootpoint(model, lam, 25, { stepRsun: 0.01 });
    expect(line.classification).toBe('closed');
    expect(line.headEnd).toBe('surface');
    expect(line.footPolarity).toBe(1);
    const err = dipoleLineError(line.points, axis, L);
    expect(err.maxRelativeRadial).toBeLessThan(1e-8);
    const end = last(line.points);
    expect(Math.abs(r(end) - 1)).toBeLessThan(1e-9);
    // 偶極場線連接共軛足點：出口磁緯度 = −Λ，Λ = acos(1/√L)
    expect(Math.abs(magneticLatitudeDeg(end, axis) + dipoleFootLatitudeDeg(L))).toBeLessThan(1e-6);
    // 同一磁經度（軸向偶極：場線在子午面內）
    expect(Math.abs(vecToLatLon(end).lonDeg - 25)).toBeLessThan(1e-6);
  });

  it('四階收斂：步長減半，誤差下降 ≥ 8 倍（理論 16）', () => {
    const L = dipoleLShell(60);
    const e = (h: number): number => dipoleLineError(traceFromFootpoint(model, 60, 0, { stepRsun: h }).points, axis, L).maxRelativeRadial;
    const coarse = e(0.08);
    const fine = e(0.04);
    expect(coarse).toBeGreaterThan(fine * 8);
  });

  it('傾斜偶極＋雙向追蹤：由磁赤道面 L=5 的種子，兩端皆在表面，ε_r 小，端點磁緯度 ±acos(1/√5)', () => {
    const model2 = createMagneticModel(TILTED);
    const ax = dipoleAxis(TILTED);
    // 與偶極軸垂直的單位向量（磁赤道面內）
    const ez = vec3(0, 0, 1);
    const cx = vec3(ax.y * ez.z - ax.z * ez.y, ax.z * ez.x - ax.x * ez.z, ax.x * ez.y - ax.y * ez.x);
    const n = r(cx);
    const L = 5;
    const seed = vec3((cx.x / n) * L, (cx.y / n) * L, (cx.z / n) * L);
    const line = traceFieldLine(model2, seed, { stepRsun: 0.01 });
    expect(line.classification).toBe('closed');
    expect(line.tailEnd).toBe('surface');
    expect(line.headEnd).toBe('surface');
    expect(dipoleLineError(line.points, ax, L).maxRelativeRadial).toBeLessThan(1e-8);
    const lam = dipoleFootLatitudeDeg(L);
    const a = magneticLatitudeDeg(line.points[0]!, ax);
    const b = magneticLatitudeDeg(last(line.points), ax);
    expect(Math.abs(Math.abs(a) - lam)).toBeLessThan(1e-6);
    expect(Math.abs(Math.abs(b) - lam)).toBeLessThan(1e-6);
    expect(a * b).toBeLessThan(0); // 兩端在相反半球
    expect(Math.abs(r(line.points[0]!) - 1)).toBeLessThan(1e-9);
  });

  it('弧長與解析值：L=3 的偶極線長度（數值積分）相對誤差 < 1e-6', () => {
    const L = 3;
    const lam0 = (dipoleFootLatitudeDeg(L) * Math.PI) / 180;
    // 弧長 = ∫ L cosλ √(1+3sin²λ) dλ，λ∈[−λ0, λ0]，Simpson 法
    const f = (x: number): number => L * Math.cos(x) * Math.sqrt(1 + 3 * Math.sin(x) ** 2);
    const n = 2000;
    const h = (2 * lam0) / n;
    let s = f(-lam0) + f(lam0);
    for (let i = 1; i < n; i++) s += f(-lam0 + i * h) * (i % 2 === 1 ? 4 : 2);
    const analytic = (s * h) / 3;
    const line = traceFromFootpoint(model, (lam0 * 180) / Math.PI, 0, { stepRsun: 0.01 });
    expect(Math.abs(line.lengthRsun - analytic) / analytic).toBeLessThan(1e-6);
  });
});

describe('終止條件', () => {
  it('離開計算域：近極足點的偶極線 → outside，末點落在外球面', () => {
    const line = traceFromFootpoint(createMagneticModel(AXIAL), 89, 0, { outerRadiusRsun: 30 });
    expect(line.headEnd).toBe('outside');
    expect(line.classification).toBe('open');
    expect(Math.abs(r(last(line.points)) - 30)).toBeLessThan(1e-9);
  });

  it('零場：無任何源 → 第一步 zeroField，折線只有起點，分類 incomplete', () => {
    const line = traceFromFootpoint(createMagneticModel(null), 10, 10);
    expect(line.headEnd).toBe('zeroField');
    expect(line.points).toHaveLength(1);
    expect(line.classification).toBe('incomplete');
  });

  it('非有限種子 → nonFinite 且不輸出壞頂點；r=0 位於計算域外 → RangeError', () => {
    const model = createMagneticModel(AXIAL);
    const invalid = traceOneWay(model, vec3(Number.NaN, 0, 2), 1);
    expect(invalid.reason).toBe('nonFinite');
    expect(invalid.points).toHaveLength(0);
    expect(() => traceOneWay(model, vec3(0, 0, 0), 1)).toThrow(RangeError);
    expect(traceOneWay(model, vec3(Infinity, 0, 0), -1).reason).toBe('nonFinite');
  });

  it('最大步數：maxSteps=5 → 截斷、incomplete、折線 6 點、長度 = 5h', () => {
    const line = traceFromFootpoint(createMagneticModel(AXIAL), 45, 0, { maxSteps: 5, stepRsun: 0.01 });
    expect(line.headEnd).toBe('maxSteps');
    expect(line.classification).toBe('incomplete');
    expect(line.points).toHaveLength(6);
    expect(line.lengthRsun).toBeCloseTo(0.05, 12);
  });

  it('向內的起點（B·r̂<0）：footPolarity=−1，逆 B 追蹤仍向外並回到表面', () => {
    const line = traceFromFootpoint(createMagneticModel(AXIAL), -45, 0);
    expect(line.footPolarity).toBe(-1);
    expect(line.classification).toBe('closed');
    expect(line.points.length).toBeGreaterThan(10);
    expect(Math.abs(magneticLatitudeDeg(last(line.points), dipoleAxis(AXIAL)) - 45)).toBeLessThan(1e-6);
  });

  it('雙極活動區：由領先（朝外）足點出發的場線回到表面，落在跟隨足點附近、徑向場朝內', () => {
    const model = createMagneticModel(null, [{ latDeg: 20, lonDeg: 30, separationDeg: 6, tiltDeg: 8, leadingPolarity: 1, peakRadialField: 20 }]);
    const src = model.bipoles[0]!;
    const f = vecToLatLon(src.leadingFootDir);
    const line = traceFromFootpoint(model, f.latDeg, f.lonDeg, { stepRsun: 0.002, maxSteps: 50000 });
    expect(line.footPolarity).toBe(1);
    expect(line.classification).toBe('closed');
    const end = last(line.points);
    expect(Math.abs(r(end) - 1)).toBeLessThan(1e-9);
    const d = Math.hypot(end.x - src.followingFootDir.x, end.y - src.followingFootDir.y, end.z - src.followingFootDir.z);
    expect(d).toBeLessThan(0.5 * src.depthRsun);
  });

  it('決定性：相同輸入得到逐位元相同的折線', () => {
    const model = createMagneticModel(TILTED);
    const a = traceFromFootpoint(model, 40, 10);
    const b = traceFromFootpoint(model, 40, 10);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});

describe('輸入驗證', () => {
  it('選項不合法 → RangeError；預設值如文件', () => {
    expect(() => resolveTraceOptions({ stepRsun: 0 })).toThrow(RangeError);
    expect(() => resolveTraceOptions({ stepRsun: Number.NaN })).toThrow(RangeError);
    expect(() => resolveTraceOptions({ maxSteps: 0 })).toThrow(RangeError);
    expect(() => resolveTraceOptions({ maxSteps: 1.5 })).toThrow(RangeError);
    expect(() => resolveTraceOptions({ outerRadiusRsun: 1 })).toThrow(RangeError);
    expect(() => resolveTraceOptions({ minFieldNorm: 0 })).toThrow(RangeError);
    expect(resolveTraceOptions()).toEqual({ stepRsun: 0.01, maxSteps: 20000, outerRadiusRsun: 30, surfaceRadiusRsun: 1, minFieldNorm: 1e-12 });
  });

  it('種子在光球內 → RangeError', () => {
    expect(() => traceFieldLine(createMagneticModel(AXIAL), vec3(0, 0, 0.5))).toThrow(RangeError);
  });

  it('足點方向向量與 latLonToVec 一致（起點在 r=1）', () => {
    const line = traceFromFootpoint(createMagneticModel(AXIAL), 30, 60);
    const p = latLonToVec(30, 60);
    const s = line.points[0]!;
    expect(s.x).toBeCloseTo(p.x, 12);
    expect(s.z).toBeCloseTo(p.z, 12);
  });
});
