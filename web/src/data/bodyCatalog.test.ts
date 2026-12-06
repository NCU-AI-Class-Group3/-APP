import { describe, expect, it } from 'vitest';
import sharedCatalog from '../../../shared/catalog/bodyCatalog.json';
import frontendCatalog from './bodyCatalog.json';
import fixture from '../../../shared/fixtures/bodies.json';
import { BODY_CATALOG, BODY_CATALOG_META, findCatalogEntry } from './bodyCatalog';

const G_SI = 6.6743e-11;

describe('body catalog (NAIF pck00011 / gm_de440, JPL Table 1)', () => {
  it('contains the Sun, eight planets and the Moon with NAIF body-center ids', () => {
    const naif = Object.fromEntries(BODY_CATALOG.map((b) => [b.id, b.naifId]));
    expect(naif).toEqual({
      sun: 10, mercury: 199, venus: 299, earth: 399, mars: 499,
      jupiter: 599, saturn: 699, uranus: 799, neptune: 899, moon: 301,
    });
    for (const b of BODY_CATALOG) {
      expect(b.name.en).not.toBe('');
      expect(b.name.zhTW).not.toBe('');
    }
  });

  it('every entry is traceable to sources with https URLs and retrieval dates', () => {
    for (const b of BODY_CATALOG) {
      expect(b.sources.length).toBeGreaterThan(0);
      for (const s of b.sources) {
        expect(s.url).toMatch(/^https:\/\//);
        expect(Number.isNaN(Date.parse(s.retrievedAt))).toBe(false);
        expect(s.license).not.toBe('');
      }
    }
    expect(BODY_CATALOG_META.generator).toBe('server/scripts/build_body_catalog.py');
  });

  it('derived values are internally consistent', () => {
    for (const b of BODY_CATALOG) {
      expect(b.meanRadiusKm).toBeGreaterThanOrEqual(b.polarRadiusKm);
      expect(b.meanRadiusKm).toBeLessThanOrEqual(b.equatorialRadiusKm);
      expect((b.massKg * G_SI) / 1e9).toBeCloseTo(b.gmKm3S2, -Math.floor(Math.log10(b.gmKm3S2)) + 5);
      expect(b.rotationPeriodHours).toBeGreaterThan(0);
    }
    const planets = BODY_CATALOG.filter((b) => b.kind === 'planet');
    const periods = planets.map((b) => b.orbitalPeriodDays!);
    expect(periods.every((p, i) => i === 0 || p > periods[i - 1]!)).toBe(true); // 由內而外遞增
    // Kepler 第三定律：P² ∝ a³ → (P/P_earth)^(2/3) 為 a(au)，水星約 0.387
    const earthP = findCatalogEntry('earth')!.orbitalPeriodDays!;
    expect((findCatalogEntry('mercury')!.orbitalPeriodDays! / earthP) ** (2 / 3)).toBeCloseTo(0.387, 2);
  });

  it('retrograde rotation is flagged for Venus and Uranus only', () => {
    const retro = BODY_CATALOG.filter((b) => b.rotationRetrograde).map((b) => b.id);
    expect(retro).toEqual(['venus', 'uranus']);
  });

  it('agrees with the independently compiled shared fixture (A, IAU/JPL values)', () => {
    for (const ref of fixture.bodies) {
      const b = findCatalogEntry(ref.id)!;
      expect(b.naifId).toBe(ref.naifId);
      expect(Math.abs(b.meanRadiusKm - ref.meanRadiusKm)).toBeLessThan(0.02); // km（地球 IUGG vs 體積平均差約 8 m）
      expect(Math.abs(b.gmKm3S2 - ref.gmKm3S2) / ref.gmKm3S2).toBeLessThan(1e-6); // DE440 vs fixture 版本差
    }
  });

  it('the Moon has no orbital period (Table 1 does not cover it)', () => {
    expect(findCatalogEntry('moon')!.orbitalPeriodDays).toBeUndefined();
    expect(findCatalogEntry('pluto')).toBeUndefined();
  });

  it('loads from shared/catalog/bodyCatalog.json and supplies display color on the frontend', () => {
    expect(BODY_CATALOG.map((b) => b.id)).toEqual(sharedCatalog.bodies.map((b) => b.id));
    expect(frontendCatalog).toEqual(sharedCatalog);
    for (const b of BODY_CATALOG) {
      expect(b.color).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });
});
