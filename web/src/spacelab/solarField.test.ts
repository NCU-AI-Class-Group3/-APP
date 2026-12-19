import { describe, expect, it } from 'vitest';
import { vec3 } from '../core/vector';
import { buildFieldLineSegments, type FieldLineBatch } from '../render/visuals/sunFieldLines';
import type { FootpointLine } from '../science';
import { DEFAULT_SOLAR_FIELD_PARAMS, buildSolarFieldModel, linesToBatch, traceSolarField, type SolarFieldParams } from './solarField';

const JD_2026 = 2461392.5;
const params = (o: Partial<SolarFieldParams> = {}): SolarFieldParams => ({ ...DEFAULT_SOLAR_FIELD_PARAMS, jdTdb: JD_2026, ...o });
const seeds = [
  { id: 0, latitudeDeg: 18, longitudeDeg: 20 },
  { id: 1, latitudeDeg: -12, longitudeDeg: -100 },
];
const line = (o: Partial<FootpointLine>): FootpointLine => ({ points: [vec3(1, 0, 0), vec3(1.1, 0, 0)], tailEnd: 'anchor', headEnd: 'surface', classification: 'closed', lengthRsun: 0.1, steps: 1, footPolarity: 1, ...o });

describe('太陽磁場模型（Hale／Joy／週期）', () => {
  it('同一週期兩半球領先極性相反；下一週期全部反轉；偶極極性隨奇偶反轉', () => {
    const a = buildSolarFieldModel(params(), seeds);
    expect(a.regions[0]!.leading).toBe(-a.regions[1]!.leading as 1 | -1);
    expect(a.regions[0]!.following).toBe(-a.regions[0]!.leading as 1 | -1);
    const b = buildSolarFieldModel(params({ jdTdb: JD_2026 + 11 * 365.25 }), seeds);
    expect(b.cycle.cycleNumber).toBe(a.cycle.cycleNumber + 1);
    expect(b.regions[0]!.leading).toBe(-a.regions[0]!.leading as 1 | -1);
    expect(b.dipolePolarity).toBe(-a.dipolePolarity as 1 | -1);
  });
  it('Joy 傾角 = k·|緯度|；赤道與極區種子被略過（Hale 不定義）', () => {
    const m = buildSolarFieldModel(params({ joyCoefficient: 0.5 }), [...seeds, { id: 2, latitudeDeg: 0, longitudeDeg: 0 }, { id: 3, latitudeDeg: 85, longitudeDeg: 0 }, { id: 4, latitudeDeg: NaN, longitudeDeg: 0 }]);
    expect(m.regions.map((r) => r.id)).toEqual([0, 1]);
    expect(m.regions[0]!.tiltDeg).toBeCloseTo(9, 12);
  });
  it('圖層關閉時模型不含對應來源', () => {
    const m = buildSolarFieldModel(params({ globalDipole: false, activeRegions: false }), seeds);
    expect(m.model.dipole).toBeNull();
    expect(m.model.bipoles.length).toBe(0);
  });
});

describe('磁力線追蹤與批次轉換', () => {
  it('追蹤結果：有閉合線與計算域截斷線；頂點皆在 [1, 外界] 內', async () => {
    const p = params();
    const traced = await traceSolarField(buildSolarFieldModel(p, seeds), p, { yieldFn: async () => {} });
    expect(traced).not.toBeNull();
    const { batch, summary } = traced!;
    expect(summary.total).toBeGreaterThan(40);
    expect(summary.closed).toBeGreaterThan(0);
    expect(summary.closed + summary.truncated + summary.incomplete).toBe(summary.total);
    for (let i = 0; i < batch.positions.length; i += 3) {
      const r = Math.hypot(batch.positions[i]!, batch.positions[i + 1]!, batch.positions[i + 2]!);
      expect(r).toBeGreaterThan(0.999);
      expect(r).toBeLessThan(p.outerRadiusRsun + 1e-3);
    }
    expect(batch.lineCounts.every((c) => c >= 2)).toBe(true);
  });
  it('取消：過時工作回傳 null（不交付部分結果）', async () => {
    const p = params();
    let calls = 0;
    const r = await traceSolarField(buildSolarFieldModel(p, seeds), p, { isCancelled: () => ++calls > 3, yieldFn: async () => {} });
    expect(r).toBeNull();
  });
  it('null 極性 → 0；open → truncated；少於兩點與非有限線不輸出頂點但列入統計', () => {
    const { batch, summary } = linesToBatch([
      line({}),
      line({ footPolarity: null }),
      line({ classification: 'open', headEnd: 'outside', footPolarity: -1 }),
      line({ points: [vec3(1, 0, 0)], classification: 'incomplete', lengthRsun: 0, footPolarity: null }),
      line({ points: [], classification: 'incomplete' }),
      line({ points: [vec3(1, 0, 0), vec3(NaN, 0, 0)] }),
    ]);
    expect(summary).toMatchObject({ total: 6, degenerate: 3, nullPolarity: 2, truncated: 1 });
    expect([...batch.polarity]).toEqual([1, 0, -1]);
    expect([...batch.truncated]).toEqual([0, 0, 1]);
    expect(batch.positions.length).toBe(3 * 2 * 3);
    // SUN_BODY (1,0,0) → 渲染 Y-up (0,0,1)
    expect([...batch.positions.slice(0, 3)]).toEqual([0, 0, 1]);
  });
});

describe('渲染端消費契約（buildFieldLineSegments）', () => {
  const mk = (o: Partial<FieldLineBatch>): FieldLineBatch => ({
    positions: new Float32Array([0, 0, 1, 0, 0, 1.2, 0, 0, 1.5]),
    lineStarts: new Uint32Array([0]),
    lineCounts: new Uint32Array([3]),
    polarity: new Int8Array([1]),
    truncated: new Uint8Array([0]),
    ...o,
  });
  it('n 個頂點 → n−1 段；顏色依極性', () => {
    const out = buildFieldLineSegments(mk({}));
    expect(out.stats).toEqual({ linesDrawn: 1, linesSkipped: 0, segments: 2 });
    expect(out.positions.length).toBe(12);
    expect(out.colors[0]!).toBeGreaterThan(out.colors[2]!); // 朝外：暖色
    const inward = buildFieldLineSegments(mk({ polarity: new Int8Array([-1]) }));
    expect(inward.colors[2]!).toBeGreaterThan(inward.colors[0]!); // 朝內：冷色
    const nul = buildFieldLineSegments(mk({ polarity: new Int8Array([0]) }));
    expect(nul.colors[0]).toBeCloseTo(nul.colors[2]!, 6); // 未定義：中性灰
  });
  it('單點、零點、越界索引、非有限頂點皆略過且不產生線段', () => {
    for (const bad of [
      mk({ lineCounts: new Uint32Array([1]) }),
      mk({ lineCounts: new Uint32Array([0]) }),
      mk({ lineCounts: new Uint32Array([9]) }),
      mk({ positions: new Float32Array([0, 0, 1, NaN, 0, 1.2, 0, 0, 1.5]) }),
    ]) {
      const out = buildFieldLineSegments(bad);
      expect(out.stats).toEqual({ linesDrawn: 0, linesSkipped: 1, segments: 0 });
      expect(out.positions.length).toBe(0);
    }
  });
  it('截斷線較暗', () => {
    const a = buildFieldLineSegments(mk({}));
    const b = buildFieldLineSegments(mk({ truncated: new Uint8Array([1]) }));
    expect(b.colors[0]!).toBeLessThan(a.colors[0]!);
  });
});
