import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BACKGROUND_RT_SRGB } from './post/postPipeline';
import { highlightVisible, HIGHLIGHT_MIN_PX } from './visualStyle';
import { SUN_FRAGMENT } from './visuals/sunShaders';
import { clampTeachingMagnification, GRANULE_FREQ_PER_RADIUS, SunVisual } from './visuals/sunVisual';

describe('SpaceLab P1A.1: sun surface', () => {
  it('granule frequency matches ~1.3 Mm spacing on a 696 Mm radius (approx)', () => {
    const spacingMm = 696 / GRANULE_FREQ_PER_RADIUS;
    expect(spacingMm).toBeGreaterThan(1.0);
    expect(spacingMm).toBeLessThan(1.6);
  });

  it('teaching magnification is clamped to [1, 50] and reaches the shader uniform', () => {
    expect(clampTeachingMagnification(0.2)).toBe(1);
    expect(clampTeachingMagnification(Number.NaN)).toBe(1);
    expect(clampTeachingMagnification(500)).toBe(50);
    const v = new SunVisual('sun');
    v.attach(new THREE.Group());
    const mat = v.mesh!.material as THREE.ShaderMaterial;
    expect(mat.uniforms['uTeachScale']!.value).toBe(1);
    expect(mat.uniforms['uGranuleFreq']!.value).toBe(GRANULE_FREQ_PER_RADIUS);
    expect(v.setTeachingMagnification(8)).toBe(8);
    expect(mat.uniforms['uTeachScale']!.value).toBe(8);
    v.dispose();
  });

  it('shader declares the new uniforms and no longer uses the F2−F1 Worley lanes', () => {
    expect(SUN_FRAGMENT).toContain('uniform float uGranuleFreq');
    expect(SUN_FRAGMENT).toContain('uniform float uTeachScale');
    expect(SUN_FRAGMENT).not.toMatch(/w\.y\s*-\s*w\.x/);
  });
});

describe('SpaceLab P1A.1: removed artefacts', () => {
  it('hides the amber highlight ring around a resolved (self-luminous) sun disk', () => {
    const h = 1000;
    expect(highlightVisible('star', (HIGHLIGHT_MIN_PX + 1) / h, h)).toBe(false);
    expect(highlightVisible('star', (HIGHLIGHT_MIN_PX - 5) / h, h)).toBe(true);
    // 行星：仍保留原規則
    expect(highlightVisible('planet', 0.2, h)).toBe(true);
    expect(highlightVisible('planet', 0.5, h)).toBe(false);
  });

  it('background in the HDR target maps to ~#05070d after Neutral tone mapping + sRGB encoding', () => {
    // three.js NeutralToneMapping 的低亮度黑階偏移：x<0.08 時 offset = x − 6.25x²（x＝最小通道）
    const [r, g, b] = BACKGROUND_RT_SRGB;
    const x = Math.min(r, g, b);
    const off = x - 6.25 * x * x;
    const enc = (c: number) => Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055));
    expect([enc(r - off), enc(g - off), enc(b - off)]).toEqual([5, 7, 13]);
  });
});
