import { AstroTime, Body, HelioState, HelioVector } from 'astronomy-engine';
import { describe, expect, it } from 'vitest';
import { dateToJulianDateTdb, J2000_JD } from '../core/time';
import { AU_KM } from '../core/units';
import { distance, length, vec3 } from '../core/vector';
import { AstronomyEngineProvider, isWithinValidatedRange, VALIDATED_RANGE_JD_TDB } from './astronomyEngineProvider';
import { createEphemerisProvider } from './index';

const JD_2026_12_01 = 2_461_375.5;
const strict = new AstronomyEngineProvider();
const lenient = new AstronomyEngineProvider({ outOfRange: 'extrapolate' });

describe('AstronomyEngineProvider — contract and definitions', () => {
  it('lists the Sun, eight planets and the Moon with unique ids', () => {
    const ids = strict.listBodies().map((b) => b.id);
    expect(ids).toEqual(['sun', 'mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'moon']);
    expect(new Set(ids).size).toBe(ids.length);
    expect(strict.getBody('earth').naifId).toBe(399);
    expect(strict.getBody('moon').parentId).toBe('earth');
  });

  it('returns heliocentric ICRF states with km and km/s', () => {
    const s = strict.getState('mars', JD_2026_12_01);
    expect(s).toMatchObject({ bodyId: 'mars', frame: 'ICRF', centerId: 'sun', epochJdTdb: JD_2026_12_01 });
    const au = length(s.positionKm) / AU_KM;
    expect(au).toBeGreaterThan(1.38);
    expect(au).toBeLessThan(1.67); // 火星近日點～遠日點
    const speedKmS = length(s.velocityKmS!);
    expect(speedKmS).toBeGreaterThan(21);
    expect(speedKmS).toBeLessThan(27);
  });

  it('the Sun is the origin: zero position and velocity at any time', () => {
    for (const jd of [VALIDATED_RANGE_JD_TDB[0], J2000_JD, JD_2026_12_01, VALIDATED_RANGE_JD_TDB[1]]) {
      const s = strict.getState('sun', jd);
      expect(s.positionKm).toEqual(vec3(0, 0, 0));
      expect(s.velocityKmS).toEqual(vec3(0, 0, 0));
    }
  });

  it('converts AU→km exactly with the IAU 2012 au and AU/day→km/s', () => {
    const t = AstroTime.FromTerrestrialTime(JD_2026_12_01 - J2000_JD);
    const ref = HelioState(Body.Jupiter, t);
    const s = strict.getState('jupiter', JD_2026_12_01);
    expect(s.positionKm.x).toBe(ref.x * 149_597_870.7);
    expect(s.velocityKmS!.z).toBeCloseTo((ref.vz * 149_597_870.7) / 86_400, 12);
  });

  it('earth is the body center (Body.Earth), distinct from the Earth–Moon barycenter', () => {
    const t = AstroTime.FromTerrestrialTime(JD_2026_12_01 - J2000_JD);
    const emb = HelioVector(Body.EMB, t);
    const embKm = vec3(emb.x * AU_KM, emb.y * AU_KM, emb.z * AU_KM);
    const offsetKm = distance(strict.getState('earth', JD_2026_12_01).positionKm, embKm);
    expect(offsetKm).toBeGreaterThan(4_000); // 地心到地月質心約 4,670 km
    expect(offsetKm).toBeLessThan(5_000);
  });

  it('is deterministic (pure): same input → identical output', () => {
    expect(strict.getState('saturn', 2_460_000.25)).toEqual(strict.getState('saturn', 2_460_000.25));
  });

  it('unknown body id throws Error', () => {
    expect(() => strict.getBody('pluto')).toThrow(/Unknown body id/);
    expect(() => strict.getState('pluto', JD_2026_12_01)).toThrow(/Unknown body id/);
  });
});

describe('AstronomyEngineProvider — time handling', () => {
  it('uses TT directly instead of a JS Date (avoids astronomy-engine ΔT extrapolation)', () => {
    const viaTt = HelioVector(Body.Earth, AstroTime.FromTerrestrialTime(JD_2026_12_01 - J2000_JD));
    const s = strict.getState('earth', JD_2026_12_01);
    expect(s.positionKm.x).toBe(viaTt.x * AU_KM);
  });

  it('UTC → TDB goes through core/time (TT−UTC = 37 + 32.184 s in 2026; TDB ≈ TT within 2 ms)', () => {
    const jdTdb = dateToJulianDateTdb(new Date('2026-12-01T00:00:00Z'));
    expect((jdTdb - JD_2026_12_01) * 86_400).toBeCloseTo(69.184, 3);
    // J2000.0 = 2000-01-01 12:00:00 TT = 11:58:55.816 UTC
    expect(Math.abs(dateToJulianDateTdb(new Date('2000-01-01T11:58:55.816Z')) - J2000_JD) * 86_400).toBeLessThan(0.002);
  });
});

describe('AstronomyEngineProvider — invalid dates and validated range (1850–2150 TDB)', () => {
  it('rejects non-finite dates under every policy', () => {
    for (const p of [strict, lenient]) {
      for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
        expect(() => p.getState('earth', bad)).toThrow(RangeError);
        expect(() => p.getState('sun', bad)).toThrow(RangeError);
      }
    }
  });

  it('range boundaries are inclusive', () => {
    expect(isWithinValidatedRange(VALIDATED_RANGE_JD_TDB[0])).toBe(true);
    expect(isWithinValidatedRange(VALIDATED_RANGE_JD_TDB[1])).toBe(true);
    expect(isWithinValidatedRange(VALIDATED_RANGE_JD_TDB[0] - 1e-6)).toBe(false);
    expect(isWithinValidatedRange(VALIDATED_RANGE_JD_TDB[1] + 1e-6)).toBe(false);
    expect(isWithinValidatedRange(Number.NaN)).toBe(false);
  });

  it("policy 'throw' (default) rejects dates outside the validated range", () => {
    expect(strict.outOfRange).toBe('throw');
    expect(() => strict.getState('mars', VALIDATED_RANGE_JD_TDB[0] - 1)).toThrow(RangeError);
    expect(() => strict.getState('mars', VALIDATED_RANGE_JD_TDB[1] + 1)).toThrow(RangeError);
  });

  it("policy 'extrapolate' still computes outside the range so the scene does not crash", () => {
    const s = lenient.getState('mars', VALIDATED_RANGE_JD_TDB[1] + 3_650);
    expect(Number.isFinite(s.positionKm.x)).toBe(true);
    expect(isWithinValidatedRange(s.epochJdTdb)).toBe(false);
  });
});

describe('createEphemerisProvider()', () => {
  it('returns the astronomy-engine provider for the app', () => {
    const p = createEphemerisProvider();
    expect(p.id).toBe('astronomy-engine');
    expect(p.listBodies()).toHaveLength(10);
    // App 的時間可被使用者調到任意日期；為避免渲染迴圈中擲錯，App 使用 'extrapolate'（Issue #8 D6 待定）
    expect((p as AstronomyEngineProvider).outOfRange).toBe('extrapolate');
  });

  it('computes all bodies well within one frame budget', () => {
    const p = createEphemerisProvider();
    const t0 = performance.now();
    for (let k = 0; k < 200; k++) for (const b of p.listBodies()) p.getState(b.id, JD_2026_12_01 + k);
    expect((performance.now() - t0) / 200).toBeLessThan(1); // INTERFACES／TEAM_WORKFLOW §6.2：< 1 ms／幀
  });
});
