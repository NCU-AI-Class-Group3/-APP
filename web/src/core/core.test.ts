import { describe, expect, it } from 'vitest';
import { eclipticToIcrf, icrfToEcliptic } from './frames';
import {
  J2000_JD,
  dateToJulianDateTdb,
  dateToJulianDateUtc,
  julianCenturiesSinceJ2000,
  julianDateTdbToDate,
  julianDateUtcToDate,
  taiMinusUtcSeconds,
} from './time';
import { AU_KM, LIGHT_YEAR_KM, OBLIQUITY_J2000_RAD, PARSEC_KM, auToKm, kmToAu } from './units';
import { length, vec3 } from './vector';

describe('units', () => {
  it('uses IAU constants', () => {
    expect(AU_KM).toBe(149_597_870.7);
    expect(LIGHT_YEAR_KM).toBeCloseTo(9.460_730_472_580_8e12, -3);
    expect(PARSEC_KM / LIGHT_YEAR_KM).toBeCloseTo(3.2616, 4);
    expect((OBLIQUITY_J2000_RAD * 180) / Math.PI).toBeCloseTo(23.439_291, 6);
  });

  it('round-trips AU <-> km', () => {
    expect(kmToAu(auToKm(5.2))).toBeCloseTo(5.2, 12);
  });
});

describe('time', () => {
  it('maps the J2000 epoch (2000-01-01T11:58:55.816Z UTC = 12:00 TT) to JD 2451545.0', () => {
    expect(dateToJulianDateTdb(new Date('2000-01-01T11:58:55.816Z'))).toBeCloseTo(J2000_JD, 6);
  });

  it('applies the leap-second table (ΔAT)', () => {
    expect(taiMinusUtcSeconds(new Date('2000-01-01T00:00:00Z'))).toBe(32);
    expect(taiMinusUtcSeconds(new Date('2016-12-31T23:59:59Z'))).toBe(36);
    expect(taiMinusUtcSeconds(new Date('2026-12-01T00:00:00Z'))).toBe(37);
  });

  it('maps the Unix epoch to JD 2440587.5', () => {
    expect(dateToJulianDateUtc(new Date(0))).toBe(2_440_587.5);
  });

  it('round-trips Date <-> JD (UTC) to the millisecond', () => {
    const d = new Date('2026-12-01T08:30:15.250Z');
    expect(Math.abs(julianDateUtcToDate(dateToJulianDateUtc(d)).getTime() - d.getTime())).toBeLessThan(1);
  });

  it('round-trips Date -> JD TDB -> Date', () => {
    for (const iso of ['2000-01-01T11:58:55.816Z', '2026-12-01T08:30:15.250Z', '1985-03-10T00:00:00.000Z']) {
      expect(julianDateTdbToDate(dateToJulianDateTdb(new Date(iso))).toISOString()).toBe(iso);
    }
  });

  it('computes Julian centuries since J2000', () => {
    expect(julianCenturiesSinceJ2000(J2000_JD + 36_525)).toBe(1);
  });
});

describe('frames', () => {
  it('ICRF <-> ECLIPJ2000 round-trips and preserves length', () => {
    const v = vec3(-26_498_277, 132_755_388, 57_556_470);
    const back = eclipticToIcrf(icrfToEcliptic(v));
    expect(back.x).toBeCloseTo(v.x, 4);
    expect(back.y).toBeCloseTo(v.y, 4);
    expect(back.z).toBeCloseTo(v.z, 4);
    expect(length(icrfToEcliptic(v))).toBeCloseTo(length(v), 4);
  });

  it("puts Earth's heliocentric position in the ecliptic plane", () => {
    const ecl = icrfToEcliptic(vec3(-26_498_277, 132_755_388, 57_556_470));
    // 地球軌道傾角定義上 ≈ 0，黃道 Z 應遠小於 1 AU
    expect(Math.abs(ecl.z)).toBeLessThan(10_000);
  });

  it('maps the ICRF north celestial pole to ecliptic latitude 90° − ε', () => {
    const ecl = icrfToEcliptic(vec3(0, 0, 1));
    expect(Math.asin(ecl.z)).toBeCloseTo(Math.PI / 2 - OBLIQUITY_J2000_RAD, 12);
  });
});
