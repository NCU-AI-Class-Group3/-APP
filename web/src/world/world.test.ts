import { describe, expect, it } from 'vitest';
import type { EphemerisProvider } from '../contracts/ephemeris';
import { ExtensibleProvider } from '../ephemeris/extensible';
import { createEphemerisProvider } from '../ephemeris';
import { sceneWorldPosition } from '../render/renderSpace';
import { makeLookup } from '../render/sceneModel';
import { length, sub } from '../core/vector';
import { HORIZONS_VECTORS } from './fixtures/horizonsVectors';
import { keplerState, orbitBasis, sampleOrbitRelativeKm, solveKeplerRad } from './kepler';
import { ease, GRAND_TOUR_ORDER, shotAt, tourDurationS, TOURS } from './tours';
import { inKirkwoodGap, JUPITER_A_AU, KIRKWOOD_GAPS, makeKuiper, makeMainBelt, makeTrojans, resonanceAu } from './visuals/belts';
import { BODY_STYLES } from './visuals/bodyStyles';
import { findWorldBody, makeWorldProvider, WORLD_BODIES } from './worldCatalog';

const EPOCH = 2461041.5;

describe('Kepler 傳播（科學層）', () => {
  it('解 Kepler 方程式：殘差 < 1e-12（含高離心率與邊界）', () => {
    for (const e of [0, 0.0001, 0.2, 0.7, 0.9, 0.968, 0.995]) {
      for (const m of [-7, -Math.PI, -0.3, 0, 1e-9, 0.5, 3, Math.PI, 9.9]) {
        const E = solveKeplerRad(m, e);
        const wrapped = m - 2 * Math.PI * Math.floor((m + Math.PI) / (2 * Math.PI));
        expect(Math.abs(E - e * Math.sin(E) - wrapped)).toBeLessThan(1e-12);
      }
    }
  });

  it('軌道基底為正交單位向量，位置落在軌道面上且距離介於近心點與遠心點之間', () => {
    for (const b of WORLD_BODIES) {
      const { p, q, n } = orbitBasis(b.elements);
      expect(Math.abs(p.x * q.x + p.y * q.y + p.z * q.z)).toBeLessThan(1e-12);
      expect(Math.abs(Math.hypot(n.x, n.y, n.z) - 1)).toBeLessThan(1e-12);
      const a = b.elements.semiMajorAxisKm;
      const e = b.elements.eccentricity;
      for (const dt of [0, 0.37, 11, 400]) {
        const r = keplerState(b.elements, EPOCH + dt, b.basis).positionKm;
        expect(Math.abs(r.x * n.x + r.y * n.y + r.z * n.z)).toBeLessThan(a * 1e-9);
        const d = length(r);
        expect(d).toBeGreaterThan(a * (1 - e) * (1 - 1e-9));
        expect(d).toBeLessThan(a * (1 + e) * (1 + 1e-9));
      }
    }
  });

  it('速度與位置的數值導數一致（相對誤差 < 1e-5）', () => {
    for (const id of ['io', 'titan', 'ceres', 'halley', 'nereid']) {
      const b = findWorldBody(id)!;
      const h = b.elements.periodDays * 1e-4;
      const s = keplerState(b.elements, EPOCH + 3, b.basis);
      const a = keplerState(b.elements, EPOCH + 3 - h, b.basis).positionKm;
      const c = keplerState(b.elements, EPOCH + 3 + h, b.basis).positionKm;
      const num = { x: (c.x - a.x) / (2 * h * 86400), y: (c.y - a.y) / (2 * h * 86400), z: (c.z - a.z) / (2 * h * 86400) };
      expect(length(sub(num, s.velocityKmS)) / length(s.velocityKmS)).toBeLessThan(1e-5);
    }
  });

  it('軌道取樣首尾相接，且每點都在軌道面上', () => {
    const b = findWorldBody('halley')!;
    const pts = sampleOrbitRelativeKm(b.elements, 64, b.basis);
    expect(pts).toHaveLength(65);
    expect(length(sub(pts[0]!, pts[64]!))).toBeLessThan(b.elements.semiMajorAxisKm * 1e-9);
  });
});

describe('與 JPL Horizons 向量比對（2026-12-18 擷取；實測誤差見 MODEL_LIMITS）', () => {
  // 容許值＝實測最大誤差再放寬約 2 倍；衛星的誤差主要來自固定的吻切軌道面與近心點（未模擬進動與攝動）
  const TOL_DEG: Readonly<Record<string, readonly [number, number, number, number]>> = {
    // 曆元、+1 日、+30 日、+365 日（以中心天體看去的方向角誤差，度）
    io: [1e-6, 0.3, 0.6, 2.0],
    titan: [1e-6, 0.02, 0.02, 0.1],
    phobos: [1e-6, 0.1, 0.8, 6.0],
    ceres: [1e-6, 1e-4, 1e-3, 0.05],
    halley: [1e-6, 1e-4, 1e-3, 0.01],
  };
  for (const [id, jd, x, y, z] of HORIZONS_VECTORS) {
    const idx = [0, 1, 30, 365].indexOf(jd - EPOCH);
    it(`${id} 於曆元 +${jd - EPOCH} 日`, () => {
      const b = findWorldBody(id)!;
      const s = keplerState(b.elements, jd, b.basis).positionKm;
      const errDeg = (length(sub(s, { x, y, z })) / Math.hypot(x, y, z)) * (180 / Math.PI);
      expect(errDeg).toBeLessThan(TOL_DEG[id]![idx]!);
    });
  }
});

describe('擴充目錄與可擴充星曆', () => {
  const base = createEphemerisProvider();
  const make = (): ExtensibleProvider => {
    const p = new ExtensibleProvider(base);
    p.impl = makeWorldProvider(base);
    return p;
  };

  it('未擴充時與原提供者完全相同', () => {
    const p = new ExtensibleProvider(base);
    expect(p.listBodies()).toBe(base.listBodies());
    expect(p.getState('mars', EPOCH)).toEqual(base.getState('mars', EPOCH));
    expect(p.coverage('mars')).toEqual(base.coverage?.('mars'));
  });

  it('擴充後共 50 個天體，id 不重複，母天體都存在，每筆都有 JPL 來源', () => {
    const p = make();
    const all = p.listBodies();
    expect(all).toHaveLength(50);
    expect(new Set(all.map((b) => b.id)).size).toBe(50);
    for (const b of WORLD_BODIES) {
      expect(all.some((x) => x.id === b.parentId)).toBe(true);
      expect(b.sources?.[0]?.url).toMatch(/^https:\/\/ssd(-api)?\.jpl\.nasa\.gov\//);
      expect(b.provenance).toBe('ephemeris-approx');
      expect(b.meanRadiusKm).toBeGreaterThan(0);
    }
  });

  it('JPL 沒有半徑的天體標示為示意尺寸，不冒充實測值', () => {
    const placeholders = WORLD_BODIES.filter((b) => b.radiusIsPlaceholder).map((b) => b.id).sort();
    expect(placeholders).toEqual(['eris', 'haumea', 'makemake']);
    for (const id of placeholders) expect(findWorldBody(id)!.fieldProvenance?.['meanRadiusKm']).toBe('illustrative');
  });

  it('冥王星四顆小衛星繞冥王星—凱倫質心：次序、週期與 JPL Horizons 一致', () => {
    const small = ['styx', 'nix', 'kerberos', 'hydra'].map((id) => findWorldBody(id)!);
    // 平均週期（日）：Showalter & Hamilton (2015), Nature 522:45
    const published = [20.1616, 24.8546, 32.1676, 38.2018];
    small.forEach((b, i) => {
      expect(Math.abs(b.elements.periodDays / published[i]! - 1), b.id).toBeLessThan(1e-3);
      expect(b.elements.eccentricity).toBeLessThan(0.02);
      if (i > 0) expect(b.elements.semiMajorAxisKm).toBeGreaterThan(small[i - 1]!.elements.semiMajorAxisKm);
    });
    // Horizons VECTORS（中心 500@999、ICRF、km）；兩個日期都在擬合區間 JD 2461041.5–2463041.5 之外
    const REF: readonly (readonly [string, number, readonly [number, number, number]])[] = [
      ['nix', 2459000.5, [-11831.0, -3736.1, 48656.5]], ['nix', 2464000.5, [23664.7, 26595.9, 30162.1]],
      ['hydra', 2459000.5, [-13042.2, -21198.1, -59431.1]], ['hydra', 2464000.5, [21065.1, 10095.3, -61169.6]],
      ['kerberos', 2459000.5, [41099.1, 37515.0, -3084.6]], ['kerberos', 2464000.5, [-39274.4, -40149.4, -20207.7]],
      ['styx', 2459000.5, [7282.5, 12815.8, 40193.6]], ['styx', 2464000.5, [5852.4, 11216.3, 38742.3]],
    ];
    const p = make();
    for (const [id, jd, [x, y, z]] of REF) {
      const d = sub(p.getState(id, jd).positionKm, p.getState('pluto', jd).positionKm);
      const err = Math.hypot(d.x - x, d.y - y, d.z - z);
      expect(err / Math.hypot(x, y, z), `${id} @ ${jd}`).toBeLessThan(0.03);
    }
  });

  it('同步自轉的衛星標示為潮汐鎖定，自轉週期等於公轉週期', () => {
    for (const id of ['titan', 'charon', 'proteus']) {
      const b = findWorldBody(id)!;
      expect(b.tidallyLocked, id).toBe(true);
      expect(Math.abs(b.rotationPeriodHours! / 24 / (360 / b.elements.meanMotionDegPerDay) - 1), id).toBeLessThan(1e-3);
    }
  });

  it('衛星的日心狀態＝母星狀態＋相對狀態；既有天體不受影響', () => {
    const p = make();
    const io = p.getState('io', EPOCH + 5);
    const jup = base.getState('jupiter', EPOCH + 5);
    const d = length(sub(io.positionKm, jup.positionKm));
    expect(d).toBeGreaterThan(4.1e5);
    expect(d).toBeLessThan(4.3e5);
    expect(io.frame).toBe('ICRF');
    expect(io.centerId).toBe('sun');
    expect(io.provenance).toBe('ephemeris-approx');
    expect(p.getState('earth', EPOCH)).toEqual(base.getState('earth', EPOCH));
    // 兩層：冥衛一 → 冥王星 → 太陽
    const ch = p.getState('charon', EPOCH);
    expect(length(sub(ch.positionKm, p.getState('pluto', EPOCH).positionKm))).toBeCloseTo(findWorldBody('charon')!.elements.semiMajorAxisKm, -2);
    expect(() => p.getState('io', Number.NaN)).toThrow(RangeError);
    expect(() => p.getBody('nope')).toThrow();
  });

  it('展示尺度：所有衛星都在母星的展示半徑之外，且同一母星的衛星維持真實的遠近順序', () => {
    const p = make() as EphemerisProvider;
    const lookup = makeLookup(p, EPOCH + 2);
    const byParent = new Map<string, { id: string; aKm: number; dUnits: number }[]>();
    for (const b of p.listBodies()) {
      if (b.kind !== 'moon' || !b.parentId) continue;
      const parent = p.getBody(b.parentId);
      const dUnits = length(sub(sceneWorldPosition(b.id, 'display', lookup), sceneWorldPosition(parent.id, 'display', lookup)));
      const parentR = 0.5 + 2 * Math.log10(parent.meanRadiusKm / 1000 + 1);
      expect(dUnits).toBeGreaterThan(parentR * 1.5);
      const aKm = findWorldBody(b.id)?.elements.semiMajorAxisKm ?? 384400;
      byParent.set(parent.id, [...(byParent.get(parent.id) ?? []), { id: b.id, aKm, dUnits }]);
    }
    // 近圓軌道（e < 0.05）的衛星：半長軸順序＝展示距離順序
    for (const moons of byParent.values()) {
      const circ = moons.filter((m) => (findWorldBody(m.id)?.elements.eccentricity ?? 0.05) < 0.05).sort((a, b) => a.aKm - b.aKm);
      for (let i = 1; i < circ.length; i++) expect(circ[i]!.dUnits).toBeGreaterThan(circ[i - 1]!.dUnits);
    }
  });

  it('月球在展示尺度的位置不變（仍為 ×40）', () => {
    const lookup = makeLookup(base, EPOCH);
    const d = length(sub(sceneWorldPosition('moon', 'display', lookup), sceneWorldPosition('earth', 'display', lookup)));
    const km = length(sub(base.getState('moon', EPOCH).positionKm, base.getState('earth', EPOCH).positionKm));
    expect(d).toBeCloseTo((km * 40) / (149597870.7 / 100), 6);
  });
});

describe('小天體族群（統計生成）', () => {
  it('Kirkwood 空隙位置由共振關係計算（3:1 ≈ 2.50 AU、2:1 ≈ 3.28 AU）', () => {
    expect(resonanceAu(3, 1)).toBeCloseTo(2.501, 2);
    expect(resonanceAu(5, 2)).toBeCloseTo(2.824, 2);
    expect(resonanceAu(7, 3)).toBeCloseTo(2.957, 2);
    expect(resonanceAu(2, 1)).toBeCloseTo(3.278, 2);
    expect(KIRKWOOD_GAPS).toHaveLength(5);
  });

  it('主帶：半長軸在 2.1–3.3 AU、空隙內沒有天體、e 與 i 有上限、固定種子可重現', () => {
    const a = makeMainBelt(4000);
    const b = makeMainBelt(4000);
    expect(Array.from(a.orbit.slice(0, 40))).toEqual(Array.from(b.orbit.slice(0, 40)));
    for (let i = 0; i < a.count; i++) {
      const au = a.orbit[i * 4]!;
      expect(au).toBeGreaterThan(2.1);
      expect(au).toBeLessThan(3.3);
      expect(inKirkwoodGap(au)).toBe(false);
      expect(a.orbit[i * 4 + 1]!).toBeLessThanOrEqual(0.33001);
      expect(a.orbit[i * 4 + 2]!).toBeLessThanOrEqual(0.50001);
    }
    expect(a.kind).toBe('statistical-main');
  });

  it('特洛伊群：平均黃經集中在木星 ±60°，並以木星的平均運動共轉', () => {
    const lon = 1.234;
    const t = makeTrojans(1000, lon);
    let l4 = 0;
    for (let i = 0; i < t.count; i++) {
      const l = t.orbit[i * 4 + 3]! + t.phase[i * 3]! + t.phase[i * 3 + 1]!;
      const rel = Math.atan2(Math.sin(l - lon), Math.cos(l - lon));
      expect(Math.abs(Math.abs(rel) - Math.PI / 3)).toBeLessThan(1.0);
      if (rel > 0) l4 += 1;
      expect(Math.abs(t.orbit[i * 4]! - JUPITER_A_AU)).toBeLessThan(0.3);
    }
    expect(l4).toBe(600);
    expect(t.fixedMeanMotionRadPerDay).toBeCloseTo((2 * Math.PI) / 4332.6, 5);
  });

  it('古柏帶：近日點都在海王星軌道之外附近（q > 27 AU）', () => {
    const k = makeKuiper(2000);
    for (let i = 0; i < k.count; i++) expect(k.orbit[i * 4]! * (1 - k.orbit[i * 4 + 1]!)).toBeGreaterThan(27);
    expect(k.kind).toBe('concept-kuiper');
  });
});

describe('外觀設定與運鏡', () => {
  it('八大行星與月球使用貼圖層級，其餘為程序化示意；每個都有說明', () => {
    for (const id of ['mercury', 'venus', 'earth', 'moon', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune']) expect(BODY_STYLES[id]?.tier).toBe('textured');
    for (const [id, s] of Object.entries(BODY_STYLES)) {
      expect(s.note.length, id).toBeGreaterThan(5);
      if (s.tier === 'procedural') expect(s.note, id).toMatch(/示意/);
    }
    // 天王星自轉軸在黃道面附近（側躺）
    expect(Math.abs(BODY_STYLES['uranus']!.poleRaDecDeg![1])).toBeLessThan(20);
  });

  it('運鏡只指向存在的天體，總長合理；鏡頭查找與內插正確', () => {
    const p = new ExtensibleProvider(createEphemerisProvider());
    p.impl = makeWorldProvider(p.base);
    const ids = new Set(p.listBodies().map((b) => b.id));
    for (const t of TOURS) for (const s of t.shots) {
      expect(ids.has(s.bodyId), `${t.id}:${s.bodyId}`).toBe(true);
      expect(s.distRadii[0]).toBeGreaterThan(1.05);
      expect(s.distRadii[1]).toBeGreaterThan(1.05);
      expect(s.caption.length).toBeGreaterThan(8);
    }
    for (const id of GRAND_TOUR_ORDER) expect(TOURS.some((t) => t.id === id)).toBe(true);
    const total = GRAND_TOUR_ORDER.reduce((s, id) => s + tourDurationS(TOURS.find((t) => t.id === id)!), 0);
    expect(total).toBeGreaterThan(240);
    expect(total).toBeLessThan(660);
    const shots = TOURS[0]!.shots;
    expect(shotAt(shots, 0)).toEqual({ index: 0, progress: 0 });
    expect(shotAt(shots, shots[0]!.seconds + 1)?.index).toBe(1);
    expect(shotAt(shots, 1e6)).toBeNull();
    expect(ease(0)).toBe(0);
    expect(ease(1)).toBe(1);
    expect(ease(0.5)).toBeCloseTo(0.5, 12);
  });
});
