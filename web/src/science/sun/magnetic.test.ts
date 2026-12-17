import { describe, expect, it } from 'vitest';
import { vec3, type Vec3 } from '../../core/vector';
import { dipoleFieldMagnitude } from './dipoleAnalytic';
import { latLonToVec, vecToLatLon } from './frames';
import {
  BURIED_DIPOLE_PEAK_COEFF,
  createBipole,
  createMagneticModel,
  dipoleAxis,
  fieldAt,
  pointDipoleField,
  radialFieldAt,
  type BipoleSpec,
} from './magnetic';

const mag = (b: Vec3): number => Math.hypot(b.x, b.y, b.z);
const GLOBAL = { axisTiltDeg: 0, axisAzimuthDeg: 0, equatorialField: 1, polarity: 1 } as const;
const BIPOLE: BipoleSpec = { latDeg: 20, lonDeg: 30, separationDeg: 6, tiltDeg: 8, leadingPolarity: 1, peakRadialField: 20 };

/** 中央差分散度（相對於場強尺度 |B|/h 正規化）。 */
function relDivergence(f: (p: Vec3) => Vec3, p: Vec3, h = 1e-4): number {
  const d = (ax: 'x' | 'y' | 'z'): number => {
    const e = { x: vec3(h, 0, 0), y: vec3(0, h, 0), z: vec3(0, 0, h) }[ax];
    const hi = f(vec3(p.x + e.x, p.y + e.y, p.z + e.z));
    const lo = f(vec3(p.x - e.x, p.y - e.y, p.z - e.z));
    return (hi[ax] - lo[ax]) / (2 * h);
  };
  return Math.abs(d('x') + d('y') + d('z')) / (mag(f(p)) / h);
}

describe('點偶極與全域偶極', () => {
  it('赤道 B = −m/r³、極 B = +2m/r³（沿 m）', () => {
    const m = vec3(0, 0, 2);
    const eq = pointDipoleField(vec3(2, 0, 0), m);
    expect(eq.z).toBeCloseTo(-2 / 8, 12);
    expect(Math.hypot(eq.x, eq.y)).toBeCloseTo(0, 12);
    const pole = pointDipoleField(vec3(0, 0, 2), m);
    expect(pole.z).toBeCloseTo((2 * 2) / 8, 12);
  });

  it('全域偶極與解析式 B0·r⁻³√(1+3sin²λ) 一致（含傾斜軸）', () => {
    for (const g of [GLOBAL, { axisTiltDeg: 30, axisAzimuthDeg: 40, equatorialField: 2.5, polarity: 1 } as const]) {
      const model = createMagneticModel(g);
      const axis = dipoleAxis(g);
      for (const [lat, lon, r] of [[10, 20, 1], [50, -100, 1.7], [-70, 160, 3]] as const) {
        const p = latLonToVec(lat, lon);
        const pos = vec3(p.x * r, p.y * r, p.z * r);
        const magLat = Math.asin((pos.x * axis.x + pos.y * axis.y + pos.z * axis.z) / r) * (180 / Math.PI);
        expect(mag(fieldAt(model, pos))).toBeCloseTo(dipoleFieldMagnitude(r, magLat, g.equatorialField), 10);
      }
    }
  });

  it('極性 −1 使場反向；B0=0 且無雙極時場為零', () => {
    const p = vec3(1.2, 0.3, 0.4);
    const a = fieldAt(createMagneticModel(GLOBAL), p);
    const b = fieldAt(createMagneticModel({ ...GLOBAL, polarity: -1 }), p);
    expect(b.x).toBeCloseTo(-a.x, 12);
    expect(fieldAt(createMagneticModel(null), p)).toEqual(vec3(0, 0, 0));
    expect(mag(fieldAt(createMagneticModel({ ...GLOBAL, equatorialField: 0 }), p))).toBe(0);
  });

  it('源點上場為 NaN（交給積分器以 nonFinite 終止）', () => {
    expect(Number.isNaN(fieldAt(createMagneticModel(GLOBAL), vec3(0, 0, 0)).x)).toBe(true);
  });

  it('輸入檢查', () => {
    expect(() => createMagneticModel({ ...GLOBAL, equatorialField: -1 })).toThrow(RangeError);
    expect(() => createMagneticModel({ ...GLOBAL, axisTiltDeg: Number.NaN })).toThrow(RangeError);
  });
});

describe('活動區雙極（埋藏水平偶極，approx）', () => {
  const model = createMagneticModel(null, [BIPOLE]);
  const src = model.bipoles[0]!;

  it('∇·B ≈ 0（總場，含全域偶極）', () => {
    const both = createMagneticModel({ axisTiltDeg: 10, axisAzimuthDeg: 5, equatorialField: 1, polarity: 1 }, [BIPOLE]);
    for (const p of [vec3(0.5, 0.9, 0.8), latLonToVec(20, 30), vec3(1.3, 0.2, 0.7)]) {
      expect(relDivergence((q) => fieldAt(both, q), p)).toBeLessThan(1e-6);
    }
  });

  it('領先足點朝外（Hale 極性）、跟隨足點朝內；極性反轉時符號互換', () => {
    expect(radialFieldAt(model, src.leadingFootDir)).toBeGreaterThan(0);
    expect(radialFieldAt(model, src.followingFootDir)).toBeLessThan(0);
    const flipped = createMagneticModel(null, [{ ...BIPOLE, leadingPolarity: -1 }]);
    const fs = flipped.bipoles[0]!;
    expect(radialFieldAt(flipped, fs.leadingFootDir)).toBeLessThan(0);
    expect(radialFieldAt(flipped, fs.followingFootDir)).toBeGreaterThan(0);
  });

  it('表面徑向場峰值約等於指定值（平面近似，容許 15%）', () => {
    const peak = Math.abs(radialFieldAt(model, src.leadingFootDir));
    expect(peak / BIPOLE.peakRadialField).toBeGreaterThan(0.85);
    expect(peak / BIPOLE.peakRadialField).toBeLessThan(1.15);
    expect(BURIED_DIPOLE_PEAK_COEFF).toBeCloseTo(0.85865, 4);
  });

  it('幾何：領先足點在自轉方向前方（λ 較大）且較靠赤道（北半球緯度較低）；足點間距≈指定值', () => {
    const lead = vecToLatLon(src.leadingFootDir);
    const fol = vecToLatLon(src.followingFootDir);
    expect(lead.lonDeg).toBeGreaterThan(fol.lonDeg);
    expect(lead.latDeg).toBeLessThan(fol.latDeg);
    const a = src.leadingFootDir;
    const b = src.followingFootDir;
    const sepDeg = (Math.acos(a.x * b.x + a.y * b.y + a.z * b.z) * 180) / Math.PI;
    expect(sepDeg).toBeCloseTo(BIPOLE.separationDeg, 1);
  });

  it('南半球：領先足點同樣較靠赤道', () => {
    const s = createMagneticModel(null, [{ ...BIPOLE, latDeg: -20 }]).bipoles[0]!;
    expect(Math.abs(vecToLatLon(s.leadingFootDir).latDeg)).toBeLessThan(Math.abs(vecToLatLon(s.followingFootDir).latDeg));
  });

  it('埋藏深度＝足點間距（R☉）且位於表面下', () => {
    expect(src.depthRsun).toBeCloseTo((6 * Math.PI) / 180, 12);
    expect(Math.hypot(src.position.x, src.position.y, src.position.z)).toBeCloseTo(1 - src.depthRsun, 12);
  });

  it('無效參數丟 RangeError', () => {
    for (const bad of [
      { ...BIPOLE, separationDeg: 0 },
      { ...BIPOLE, separationDeg: 40 },
      { ...BIPOLE, peakRadialField: 0 },
      { ...BIPOLE, latDeg: 91 },
      { ...BIPOLE, lonDeg: Number.NaN },
    ]) {
      expect(() => createBipole(bad)).toThrow(RangeError);
    }
  });
});
