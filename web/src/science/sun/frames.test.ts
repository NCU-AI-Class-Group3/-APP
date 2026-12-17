import { describe, expect, it } from 'vitest';
import { vec3 } from '../../core/vector';
import {
  icrfToSunBodyMatrix,
  latLonToVec,
  mat3Apply,
  mat3Mul,
  mat3Transpose,
  renderYUpToSunBody,
  sunBodyToIcrfMatrix,
  sunBodyToRenderYUp,
  sunPoleIcrf,
  vecToLatLon,
  type Mat3,
} from './frames';

const det = (m: Mat3): number =>
  m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]);

describe('太陽座標系', () => {
  it('lat/lon ↔ 向量往返；極點與零向量', () => {
    for (const [lat, lon] of [[0, 0], [30, 45], [-60, -170], [89, 179]] as const) {
      const r = vecToLatLon(latLonToVec(lat, lon));
      expect(r.latDeg).toBeCloseTo(lat, 9);
      expect(r.lonDeg).toBeCloseTo(lon, 9);
    }
    expect(vecToLatLon(vec3(0, 0, 1)).latDeg).toBeCloseTo(90, 12);
    expect(vecToLatLon(vec3(0, 0, 0)).latDeg).toBeNaN();
    expect(vecToLatLon(vec3(Number.NaN, 0, 1)).lonDeg).toBeNaN();
  });

  it('SUN_BODY 約定：λ=0→+X、λ=90°→+Y、極→+Z', () => {
    const a = latLonToVec(0, 0);
    const b = latLonToVec(0, 90);
    expect([a.x, a.y, a.z]).toEqual([1, 0, 0]);
    expect(b.y).toBeCloseTo(1, 12);
    expect(latLonToVec(90, 0).z).toBeCloseTo(1, 12);
  });

  it('ICRF→SUN_BODY：自轉軸映到 +Z，且與 W 無關', () => {
    const pole = sunPoleIcrf();
    for (const w of [0, 33.3, 200]) {
      const b = mat3Apply(icrfToSunBodyMatrix(w), pole);
      expect(b.x).toBeCloseTo(0, 12);
      expect(b.y).toBeCloseTo(0, 12);
      expect(b.z).toBeCloseTo(1, 12);
    }
  });

  it('旋轉矩陣為正交、行列式 +1，逆矩陣為轉置', () => {
    const m = icrfToSunBodyMatrix(77);
    const p = mat3Mul(m, mat3Transpose(m));
    const eye = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    p.forEach((v, i) => expect(v).toBeCloseTo(eye[i]!, 12));
    expect(det(m)).toBeCloseTo(1, 12);
    const v = vec3(0.3, -0.5, 0.8);
    const back = mat3Apply(sunBodyToIcrfMatrix(77), mat3Apply(m, v));
    expect(back.x).toBeCloseTo(v.x, 12);
    expect(back.y).toBeCloseTo(v.y, 12);
    expect(back.z).toBeCloseTo(v.z, 12);
  });

  it('W 增加使 SUN_BODY 的 X 軸（λ=0）在 ICRF 中繞自轉軸沿正向轉動', () => {
    // 被動旋轉：SUN_BODY 的 +X 軸在 ICRF 的指向隨 W 繞極轉動（與 IAU 的 W 定義一致：W 增加＝自轉前進）
    const x0 = mat3Apply(sunBodyToIcrfMatrix(0), vec3(1, 0, 0));
    const x1 = mat3Apply(sunBodyToIcrfMatrix(10), vec3(1, 0, 0));
    const pole = sunPoleIcrf();
    const cr = vec3(x0.y * x1.z - x0.z * x1.y, x0.z * x1.x - x0.x * x1.z, x0.x * x1.y - x0.y * x1.x);
    expect(cr.x * pole.x + cr.y * pole.y + cr.z * pole.z).toBeGreaterThan(0);
  });

  it('SUN_BODY → 渲染 Y-up 與 P1B 物件座標公式一致，且可逆、保持右手系', () => {
    for (const [lat, lon] of [[10, 20], [-35, 140], [0, -90]] as const) {
      const p = latLonToVec(lat, lon);
      const r = sunBodyToRenderYUp(p);
      const rad = Math.PI / 180;
      expect(r.x).toBeCloseTo(Math.cos(lat * rad) * Math.sin(lon * rad), 12);
      expect(r.y).toBeCloseTo(Math.sin(lat * rad), 12);
      expect(r.z).toBeCloseTo(Math.cos(lat * rad) * Math.cos(lon * rad), 12);
      const b = renderYUpToSunBody(r);
      expect(b.x).toBeCloseTo(p.x, 12);
      expect(b.y).toBeCloseTo(p.y, 12);
      expect(b.z).toBeCloseTo(p.z, 12);
    }
  });

  it('無效角度丟錯', () => {
    expect(() => icrfToSunBodyMatrix(Number.NaN)).toThrow(RangeError);
  });
});
