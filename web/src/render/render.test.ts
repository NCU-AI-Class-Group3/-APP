import { describe, expect, it } from 'vitest';
import type { StateVector } from '../core/types';
import { add, distance, length, sub, vec3 } from '../core/vector';
import { getMockBody, MOCK_STATES_J2000 } from '../mocks/mockBodies';
import {
  eclipticToThreeAxes,
  sceneWorldPosition,
  toFloat32,
  toRenderPosition,
  type BodyLookup,
} from './renderSpace';
import { detectWebGL } from './webgl';

const lookup: BodyLookup = {
  getBody: getMockBody,
  getState: (id) => MOCK_STATES_J2000.find((s) => s.bodyId === id) as StateVector,
};

describe('floating origin', () => {
  it('float32 absolute coordinates lose metre-level detail at Mars distance', () => {
    const marsKm = vec3(208_047_207, 212_377, -5_528_840);
    const roverKm = add(marsKm, vec3(0.001, 0, 0)); // 1 m 外的探測車
    const gap = distance(toFloat32(marsKm), toFloat32(roverKm));
    expect(gap).not.toBeCloseTo(0.001, 6); // 直接用 float32 存絕對座標：1 m 位移消失或量化錯誤
  });

  it('floating origin keeps sub-millimetre precision near the focus', () => {
    const marsKm = vec3(208_047_207, 212_377, -5_528_840);
    const roverKm = add(marsKm, vec3(0.001, 0, 0));
    const rel = toFloat32(sub(roverKm, marsKm)); // 先以 float64 相減，再交給 GPU
    // float64 在 2e8 km 處的最小間距約 3e-8 km（0.03 mm），誤差應 < 1 mm
    expect(Math.abs(rel.x - 0.001)).toBeLessThan(1e-6);
  });

  it('places the focused body exactly at the render origin', () => {
    for (const mode of ['real', 'display'] as const) {
      const origin = sceneWorldPosition('mars', mode, lookup);
      const p = toRenderPosition(sceneWorldPosition('mars', mode, lookup), origin);
      expect(length(p)).toBe(0);
    }
  });

  it('real scale keeps true Earth–Sun distance (1 unit = 1000 km)', () => {
    const origin = sceneWorldPosition('earth', 'real', lookup);
    const sun = toRenderPosition(sceneWorldPosition('sun', 'real', lookup), origin);
    expect(length(sun) * 1000).toBeCloseTo(length(lookup.getState('earth').positionKm), 0);
  });

  it('display scale pushes the Moon outside the exaggerated Earth sphere', () => {
    const origin = sceneWorldPosition('earth', 'display', lookup);
    const moon = toRenderPosition(sceneWorldPosition('moon', 'display', lookup), origin);
    expect(length(moon)).toBeGreaterThan(5);
  });

  it('axis mapping is a proper rotation (ecliptic north → +Y)', () => {
    expect(eclipticToThreeAxes(vec3(0, 0, 1))).toEqual({ x: 0, y: 1, z: -0 });
    expect(eclipticToThreeAxes(vec3(1, 0, 0))).toEqual({ x: 1, y: 0, z: -0 });
  });
});

describe('detectWebGL', () => {
  it('reports no support when the canvas has no context', () => {
    const canvas = { getContext: () => null } as unknown as HTMLCanvasElement;
    expect(detectWebGL(() => canvas)).toEqual({ webgl2: false, webgl1: false });
  });

  it('reports WebGL 2 and renderer info from a mocked context', () => {
    const gl = {
      RENDERER: 1,
      VENDOR: 2,
      MAX_TEXTURE_SIZE: 3,
      getExtension: () => null,
      getParameter: (p: number) => ({ 1: 'MockGPU', 2: 'MockVendor', 3: 16384 })[p],
    };
    const canvas = {
      getContext: (type: string) => (type === 'webgl2' ? gl : null),
    } as unknown as HTMLCanvasElement;
    expect(detectWebGL(() => canvas)).toEqual({
      webgl2: true,
      webgl1: true,
      renderer: 'MockGPU',
      vendor: 'MockVendor',
      maxTextureSize: 16384,
    });
  });
});
