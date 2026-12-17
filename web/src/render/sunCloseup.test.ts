import { describe, expect, it } from 'vitest';
import type { SceneFrameInput } from '../contracts/scene';
import { KeplerReferenceProvider } from './ephemerisReference/keplerProvider';
import { MIN_SURFACE_DISTANCE_RADII, SceneLogic } from './sceneLogic';
import { SCALE_CONFIGS } from './renderSpace';

const input = (o: Partial<SceneFrameInput> = {}): SceneFrameInput => ({
  jdTdb: 2461375.5,
  focusId: 'sun',
  focusRequestId: null,
  selectedId: null,
  scaleMode: 'display',
  reducedMotion: false,
  ...o,
});

describe('SpaceLab P1A: close-up camera limit (no clipping into the focused body)', () => {
  for (const mode of ['display', 'real'] as const) {
    it(`zooming in on the Sun never goes below ${MIN_SURFACE_DISTANCE_RADII} radii (${mode} scale)`, () => {
      const provider = new KeplerReferenceProvider();
      const logic = new SceneLogic(provider);
      logic.applyInput(input({ scaleMode: mode }));
      const sun = provider.listBodies().find((b) => b.id === 'sun');
      expect(sun).toBeDefined();
      const radius = SCALE_CONFIGS[mode].radiusToUnits(sun!);
      for (let i = 0; i < 200; i++) {
        logic.camera.zoom(0.8); // 使用者連續縮放
        logic.frame(1 / 60, {}, false);
      }
      expect(logic.camera.orbit.distanceUnits).toBeGreaterThanOrEqual(radius * MIN_SURFACE_DISTANCE_RADII - 1e-9);
      expect(logic.camera.orbit.distanceUnits).toBeLessThan(radius * MIN_SURFACE_DISTANCE_RADII * 1.001);
    });
  }
});
