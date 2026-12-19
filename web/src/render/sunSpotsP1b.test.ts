import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { GpuTimer } from './gpuTimer';
import { SUN_FRAGMENT } from './visuals/sunShaders';
import { ACTIVE_LAT_MAX_DEG, ACTIVE_LAT_MIN_DEG, generateSunSpotLayout, MAX_REGIONS, MAX_SPOTS, UMBRA_RATIO } from './visuals/sunSpots';
import { MAX_SPOT_MAGNIFICATION, SunVisual } from './visuals/sunVisual';

const DEG = 180 / Math.PI;
const layouts = [1, 7, 42, 20261217, 99999].map((s) => generateSunSpotLayout(s));

describe('SpaceLab P1B: sunspot layout (concept)', () => {
  it('is deterministic for a given seed and differs between seeds', () => {
    expect(generateSunSpotLayout(5)).toEqual(generateSunSpotLayout(5));
    expect(generateSunSpotLayout(5).spots[0]!.dir).not.toEqual(generateSunSpotLayout(6).spots[0]!.dir);
  });

  it('keeps every active region inside the activity latitude belts (never polar, never on the equator)', () => {
    for (const l of layouts) for (const r of l.regions) {
      expect(Math.abs(r.latitudeDeg)).toBeGreaterThanOrEqual(ACTIVE_LAT_MIN_DEG);
      expect(Math.abs(r.latitudeDeg)).toBeLessThanOrEqual(ACTIVE_LAT_MAX_DEG);
    }
    for (const l of layouts) for (const s of l.spots) {
      const lat = Math.asin(s.dir[1]) * DEG;
      expect(Math.abs(lat)).toBeLessThan(ACTIVE_LAT_MAX_DEG + 6); // 成對黑子的偏移
      expect(Math.abs(lat)).toBeGreaterThan(ACTIVE_LAT_MIN_DEG - 6);
    }
  });

  it('populates both hemispheres, and spot count / array sizes respect the shader limits', () => {
    for (const l of layouts) {
      expect(l.regions.some((r) => r.latitudeDeg > 0)).toBe(true);
      expect(l.regions.some((r) => r.latitudeDeg < 0)).toBe(true);
      expect(l.spots.length).toBeLessThanOrEqual(MAX_SPOTS);
      expect(l.regions.length).toBeLessThanOrEqual(MAX_REGIONS);
      for (const s of l.spots) expect(Math.hypot(...s.dir)).toBeCloseTo(1, 9);
    }
  });

  it('bipolar groups: leading spot is larger and closer to the equator (Joy tilt, approx)', () => {
    for (const l of layouts) for (const r of l.regions) {
      const lead = l.spots.find((s) => s.regionId === r.id && s.role === 'leading')!;
      const fol = l.spots.find((s) => s.regionId === r.id && s.role === 'following')!;
      expect(lead.penumbraRadius).toBeGreaterThan(fol.penumbraRadius);
      expect(Math.abs(lead.latitudeDeg)).toBeLessThan(Math.abs(fol.latitudeDeg));
      expect(lead.longitudeDeg).toBeGreaterThan(fol.longitudeDeg - 1e-9);
    }
  });

  it('umbra/penumbra ratio is near 0.4 and sizes are physically plausible (<= 60 Mm radius)', () => {
    for (const l of layouts) for (const s of l.spots) {
      expect(s.umbraRatio).toBeGreaterThan(UMBRA_RATIO - 0.05);
      expect(s.umbraRatio).toBeLessThan(UMBRA_RATIO + 0.05);
      expect(s.penumbraRadius * 696).toBeLessThanOrEqual(60);
      expect(s.penumbraRadius * 696).toBeGreaterThan(3);
    }
  });

  it('active regions are well separated (>= 24 deg)', () => {
    for (const l of layouts) for (const a of l.regions) for (const b of l.regions) {
      if (a.id >= b.id) continue;
      const d = Math.acos(Math.min(1, a.dir[0] * b.dir[0] + a.dir[1] * b.dir[1] + a.dir[2] * b.dir[2])) * DEG;
      expect(d).toBeGreaterThanOrEqual(24 - 1e-9);
    }
  });
});

describe('SpaceLab P1B: shader wiring and lifecycle', () => {
  it('shader contains sunspot (umbra/penumbra/filament), faculae and lifecycle terms', () => {
    expect(SUN_FRAGMENT).toContain('vec2 sunspots(');
    expect(SUN_FRAGMENT).toContain('float faculae(');
    expect(SUN_FRAGMENT).toContain('umbMask');
    expect(SUN_FRAGMENT).toContain('penMask');
    expect(SUN_FRAGMENT).toContain('age');
  });

  it('spot uniforms are sized to the shader arrays; teaching scale is capped for spots', () => {
    const v = new SunVisual('sun');
    v.attach(new THREE.Group());
    const u = (v.mesh!.material as THREE.ShaderMaterial).uniforms;
    expect((u['uSpotA']!.value as unknown[]).length).toBe(MAX_SPOTS);
    expect((u['uRegion']!.value as unknown[]).length).toBe(MAX_REGIONS);
    expect(u['uSpotCount']!.value).toBe(v.spotLayout.spots.length);
    v.setTeachingMagnification(30);
    expect(u['uTeachScale']!.value).toBe(30);
    expect(u['uSpotScale']!.value).toBe(MAX_SPOT_MAGNIFICATION);
    v.setActiveRegionsVisible(false);
    expect(u['uSpotCount']!.value).toBe(0);
    expect(u['uRegionCount']!.value).toBe(0);
    v.setActiveRegionsVisible(true);
    expect(u['uSpotCount']!.value).toBe(v.spotLayout.spots.length);
    v.dispose();
  });

  it('dispose releases mesh, geometry and material and is idempotent', () => {
    const g = new THREE.Group();
    const v = new SunVisual('sun');
    v.attach(g);
    const geo = v.mesh!.geometry;
    const mat = v.mesh!.material as THREE.ShaderMaterial;
    let geoDisposed = 0, matDisposed = 0;
    geo.addEventListener('dispose', () => geoDisposed++);
    mat.addEventListener('dispose', () => matDisposed++);
    v.dispose();
    v.dispose();
    expect(g.children.length).toBe(0);
    expect([geoDisposed, matDisposed]).toEqual([1, 1]);
    expect(() => v.attach(g)).toThrow();
  });

  it('spotWorldDirs applies the parent rotation (unit vectors preserved)', () => {
    const g = new THREE.Group();
    const v = new SunVisual('sun');
    v.attach(g);
    g.rotation.y = 1.1;
    const w = v.spotWorldDirs();
    expect(w.length).toBe(v.spotLayout.spots.length);
    const s0 = v.spotLayout.spots[0]!;
    const expected = new THREE.Vector3(...s0.dir).applyAxisAngle(new THREE.Vector3(0, 1, 0), 1.1);
    expect(w[0]!.dir[0]).toBeCloseTo(expected.x, 9);
    expect(w[0]!.dir[2]).toBeCloseTo(expected.z, 9);
    v.dispose();
  });
});

describe('SpaceLab P1B: GPU timer', () => {
  it('reports unsupported (and never invents numbers) when the extension is missing', () => {
    const gl = { getExtension: () => null } as unknown as WebGL2RenderingContext;
    const t = new GpuTimer(gl);
    t.enabled = true;
    t.begin(); t.end(); t.poll();
    expect(t.summary()).toEqual({ supported: false, samples: 0, msAvg: null, msP50: null, msP95: null, msMax: null });
    expect(() => t.dispose()).not.toThrow();
  });

  it('collects samples, deletes finished queries, and caps pending queries', () => {
    const deleted: unknown[] = [];
    let n = 0;
    const gl = {
      QUERY_RESULT_AVAILABLE: 1, QUERY_RESULT: 2,
      getExtension: () => ({ TIME_ELAPSED_EXT: 10, GPU_DISJOINT_EXT: 11 }),
      createQuery: () => ({ id: n++ }), beginQuery: () => undefined, endQuery: () => undefined,
      getParameter: () => false,
      getQueryParameter: (_q: unknown, p: number) => (p === 1 ? true : 2_000_000),
      deleteQuery: (q: unknown) => deleted.push(q),
    } as unknown as WebGL2RenderingContext;
    const t = new GpuTimer(gl);
    t.enabled = true;
    for (let i = 0; i < 20; i++) { t.begin(); t.end(); }
    expect(n).toBe(8); // pending 上限
    t.poll();
    expect(deleted.length).toBe(8);
    expect(t.summary().msAvg).toBeCloseTo(2, 9);
  });
});
