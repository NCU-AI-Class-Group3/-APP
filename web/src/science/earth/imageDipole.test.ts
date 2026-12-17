import { describe, expect, it } from 'vitest';
import { vec3 } from '../../core/vector';
import { earthDipoleFieldT, imageDipoleFieldT, traceCompressedLine } from './dipole';

describe('Chapman–Ferraro 平面鏡像偶極（概念）', () => {
  it('平面 x = r0 上法向分量為零；日下點場強為純偶極的 2 倍', () => {
    const r0 = 10;
    for (const [y, z] of [[0, 0], [3, 2], [-5, 7], [0, -4]] as const) {
      const b = imageDipoleFieldT(vec3(r0, y, z), r0);
      const mag = Math.hypot(b.x, b.y, b.z);
      expect(Math.abs(b.x) / mag).toBeLessThan(1e-12);
    }
    const sub = imageDipoleFieldT(vec3(r0, 0, 0), r0);
    expect(sub.z / earthDipoleFieldT(vec3(r0, 0, 0)).z).toBeCloseTo(2, 12);
  });
  it('近地處趨近純偶極', () => {
    const p = vec3(1.2, 0.3, 0.5);
    const a = imageDipoleFieldT(p, 10);
    const d = earthDipoleFieldT(p);
    expect(Math.hypot(a.x - d.x, a.y - d.y, a.z - d.z) / Math.hypot(d.x, d.y, d.z)).toBeLessThan(2e-3);
  });
  it('日側磁力線被壓縮；足點南北對稱；夜側變化較小', () => {
    const lat = Math.acos(Math.sqrt(1 / 6)); // 純偶極 L = 6
    const noon = traceCompressedLine(lat, 0, 10);
    expect(noon.closed).toBe(true);
    const xMax = Math.max(...noon.points.map((p) => p.x));
    // 在 x≈6 處鏡像場約為偶極場的 (6/14)³ ≈ 8%，壓縮量只有數個百分點（實算 5.83）
    expect(xMax).toBeLessThan(5.9);
    expect(xMax).toBeGreaterThan(5.5);
    const end = noon.points.at(-1)!;
    expect(Math.hypot(end.x, end.y, end.z)).toBeCloseTo(1, 4); // 最後一步以弦線性內插到地表
    expect(end.z).toBeCloseTo(-Math.sin(lat), 2);
    const night = traceCompressedLine(lat, Math.PI, 10);
    expect(night.closed).toBe(true);
    const xMin = Math.min(...night.points.map((p) => p.x));
    expect(-xMin).toBeGreaterThan(xMax);
    expect(-xMin).toBeLessThan(6.05);
  });
  it('高緯磁力線離開計算域時標為未封閉，點皆有限且在平面內側', () => {
    const l = traceCompressedLine((80 * Math.PI) / 180, 0, 10);
    expect(l.points.length).toBeGreaterThan(1);
    for (const p of l.points) {
      expect(Number.isFinite(p.x + p.y + p.z)).toBe(true);
      expect(p.x).toBeLessThan(10);
    }
  });
  it('非法輸入拋 RangeError', () => {
    expect(() => imageDipoleFieldT(vec3(1, 0, 0), Number.NaN)).toThrow(RangeError);
    expect(() => traceCompressedLine(0, 0, 10)).toThrow(RangeError);
    expect(() => traceCompressedLine(1, 0, 10, 60, 1.5)).toThrow(RangeError);
  });
});
