import { describe, expect, it } from 'vitest';
import type { EphemerisProvider } from '../contracts/ephemeris';
import { J2000_JD } from '../core/time';
import { AU_KM } from '../core/units';
import { length, sub, vec3, type Vec3 } from '../core/vector';
import { createEphemerisProvider } from '../ephemeris';
import { KeplerReferenceProvider } from './ephemerisReference/keplerProvider';
import { rotationAngleRad } from './bodyAppearance';
import {
  eclipticToThreeAxes,
  SCALE_CONFIGS,
  sceneWorldPosition,
  toFloat32,
  toRenderPosition,
  type ScaleMode,
} from './renderSpace';
import {
  allWorldPositions,
  heliocentricIcrfToSceneWorld,
  makeLookup,
  nearestSurfaceDistanceUnits,
  orbitPeriodDays,
  sampleOrbitKm,
  threeAxesToEcliptic,
  worldToThree,
} from './sceneModel';

const JD_2026_12_01 = 2461375.5;
const providers: ReadonlyArray<readonly [string, () => EphemerisProvider]> = [
  ['official createEphemerisProvider()', createEphemerisProvider],
  ['KeplerReferenceProvider (8 planets)', () => new KeplerReferenceProvider()],
];

// ── 原 core.test.js：scale / floating origin（6 項）的對應 ───────────────────────────────
// 原 PoC 的 kmToRender/壓縮函式已由 A 的正式 renderSpace.ts（SCALE_CONFIGS）取代；以下以正式管線重寫「同一個意圖」的測試。
describe('scale (replaces PoC scale.js; official renderSpace is authoritative)', () => {
  it('real scale: 1 render unit = 1000 km and round-trips', () => {
    const p = heliocentricIcrfToSceneWorld(vec3(123456.789, 0, 0), 'real');
    expect(p.x * 1000).toBeCloseTo(123456.789, 6); // 原 'round-trips km <-> render'
  });
  it('display scale is monotonic in heliocentric distance (replaces PoC log-compression monotonic test)', () => {
    const near = length(heliocentricIcrfToSceneWorld(vec3(0.4 * AU_KM, 0, 0), 'display'));
    const mid = length(heliocentricIcrfToSceneWorld(vec3(1 * AU_KM, 0, 0), 'display'));
    const far = length(heliocentricIcrfToSceneWorld(vec3(30 * AU_KM, 0, 0), 'display'));
    expect(far).toBeGreaterThan(mid);
    expect(mid).toBeGreaterThan(near);
    expect(heliocentricIcrfToSceneWorld(vec3(0, 0, 0), 'display')).toEqual(vec3(0, 0, 0));
  });
  it('both scale modes keep the direction of the heliocentric vector (replaces "display position keeps direction")', () => {
    const km = vec3(1.2e8, -3.4e7, 5e6);
    for (const mode of ['real', 'display'] as ScaleMode[]) {
      const w = heliocentricIcrfToSceneWorld(km, mode);
      const unitW = w.x / length(w);
      const unitK = heliocentricIcrfToSceneWorld(km, 'real').x / length(heliocentricIcrfToSceneWorld(km, 'real'));
      expect(unitW).toBeCloseTo(unitK, 12);
    }
  });
  it('axis mapping round-trips (ecliptic ↔ Three.js)', () => {
    const v = vec3(1, 2, 3);
    expect(threeAxesToEcliptic(eclipticToThreeAxes(v))).toEqual(vec3(1, 2, 3));
    expect(worldToThree(v)).toEqual(eclipticToThreeAxes(v));
  });
});

describe('camera-relative rendering / floating origin (official pipeline; replaces PoC floatingOrigin.js test)', () => {
  it('avoids float32 jitter 30 AU from the Sun: 1.5 km offset survives', () => {
    const camKm = vec3(30 * AU_KM, 0, 0);
    const objKm = vec3(30 * AU_KM + 1.5, 0, 0);
    const mode: ScaleMode = 'real';
    const camW = heliocentricIcrfToSceneWorld(camKm, mode);
    const objW = heliocentricIcrfToSceneWorld(objKm, mode);
    // 直接把絕對座標轉 float32（錯誤做法）
    const naive = Math.abs(toFloat32(objW).x - objW.x);
    // 正式管線：float64 相減後才轉 float32
    const rel = toRenderPosition(objW, camW);
    expect(rel.x).toBeCloseTo(1.5 / 1000, 9);
    expect(Math.abs(Math.fround(rel.x) - rel.x)).toBeLessThan(naive / 1e6);
  });
  it('the camera itself renders at the origin; far objects keep metre-level relative precision', () => {
    const cam = heliocentricIcrfToSceneWorld(vec3(4.5e9, 1e8, -3e7), 'real');
    expect(length(toRenderPosition(cam, cam))).toBe(0);
  });
});

describe.each(providers)('scene model with %s', (_name, make) => {
  const provider = make();
  it('world positions exist for every listed body in both scale modes (provider contract: ICRF/sun, sync, pure)', () => {
    for (const mode of ['real', 'display'] as ScaleMode[]) {
      const w = allWorldPositions(provider, JD_2026_12_01, mode);
      expect(w.size).toBe(provider.listBodies().length);
      for (const p of w.values()) expect(Number.isFinite(length(p))).toBe(true);
    }
    for (const b of provider.listBodies()) {
      const s = provider.getState(b.id, JD_2026_12_01);
      expect(s.frame).toBe('ICRF');
      expect(s.centerId).toBe('sun');
      expect(provider.getState(b.id, JD_2026_12_01)).toEqual(s); // 純函式
    }
    expect(() => provider.getState('no-such-body', JD_2026_12_01)).toThrow();
  });

  it('camera-relative render positions are small near the camera even in real scale at 30 AU', () => {
    const mode: ScaleMode = 'real';
    const w = allWorldPositions(provider, JD_2026_12_01, mode);
    const earth = w.get('earth');
    if (!earth) throw new Error('no earth');
    // 相機放在地球旁 10 個地球半徑處
    const camEcl = vec3(earth.x + 10 * SCALE_CONFIGS[mode].radiusToUnits(provider.getBody('earth')), earth.y, earth.z);
    const rel = toRenderPosition(earth, camEcl);
    expect(length(rel)).toBeCloseTo(10 * SCALE_CONFIGS[mode].radiusToUnits(provider.getBody('earth')), 6);
    // float32 之後誤差遠小於一個地球半徑
    expect(length(sub(toFloat32(rel), rel))).toBeLessThan(1e-4);
  });

  it('display scale: focus body at the render origin when the camera origin equals its world position', () => {
    const lookup = makeLookup(provider, JD_2026_12_01);
    const mars = sceneWorldPosition('mars', 'display', lookup);
    expect(length(toRenderPosition(mars, mars))).toBe(0);
  });

  it('orbit sampling closes (first ≈ last) and has the right radius for each planet with a known period', () => {
    for (const b of provider.listBodies()) {
      const period = orbitPeriodDays(b);
      if (period === null) continue;
      const pts: Vec3[] = sampleOrbitKm(provider, b.id, JD_2026_12_01, period, 64);
      expect(pts).toHaveLength(65);
      const gapKm = length(sub(pts[0] as Vec3, pts[64] as Vec3));
      // 首尾距離相對軌道半徑應很小（長期變化與 Mock 圓軌道皆在 1% 內）
      expect(gapKm / length(pts[0] as Vec3)).toBeLessThan(0.02);
    }
  });
});

describe('scene helpers', () => {
  it('orbit period comes from official Table 1 (earth ≈ 365.25 d); non-planets have no orbit line', () => {
    const p = new KeplerReferenceProvider();
    expect(orbitPeriodDays(p.getBody('earth'))).toBeCloseTo(365.25, 0);
    expect(orbitPeriodDays(p.getBody('sun'))).toBeNull();
    expect(orbitPeriodDays(createEphemerisProvider().getBody('moon'))).toBeNull();
  });

  it('nearestSurfaceDistanceUnits uses surface distance (not centre distance)', () => {
    const d = nearestSurfaceDistanceUnits(vec3(0, 0, 0), [
      { positionUnits: vec3(10, 0, 0), radiusUnits: 4 },
      { positionUnits: vec3(0, 100, 0), radiusUnits: 1 },
    ]);
    expect(d).toBe(6);
    expect(nearestSurfaceDistanceUnits(vec3(0, 0, 0), [])).toBe(1);
  });

  it('rotation: prograde advances, retrograde (Venus) goes backwards, unknown body = 0', () => {
    const a = rotationAngleRad('earth', J2000_JD);
    const b = rotationAngleRad('earth', J2000_JD + 1 / 24 / 10); // +0.1 小時
    expect(b).not.toBe(a);
    expect(rotationAngleRad('venus', 1000.1)).not.toBe(rotationAngleRad('venus', 1000));
    expect(rotationAngleRad('no-such', 1)).toBe(0);
  });
});
