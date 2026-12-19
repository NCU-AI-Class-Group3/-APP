import * as THREE from 'three';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { QUALITY_LEVELS, QUALITY_PRESETS } from './quality';
import { boundingSphere, CORONA_OUTER_RADII, MIN_SUN_RADIUS_PX, SunAtmosphere } from './visuals/sunAtmosphere';
import { arcPoint, generateAtmosphereLayout, makeArc, MAX_LOOPS, MAX_PROMINENCES, packArcs, PROMINENCE_LAT_MAX_DEG, PROMINENCE_LAT_MIN_DEG } from './visuals/sunAtmosphereLayout';
import { ATMO_COMPOSITE_FRAGMENT, ATMO_MARCH_FRAGMENT, MAX_ARCS } from './visuals/sunAtmosphereShaders';
import { generateSunSpotLayout } from './visuals/sunSpots';
import { SunVisual } from './visuals/sunVisual';

const spots = generateSunSpotLayout();
const len = (v: readonly number[]): number => Math.hypot(v[0]!, v[1]!, v[2]!);
const latDeg = (v: readonly number[]): number => (Math.asin(v[1]! / len(v)) * 180) / Math.PI;
const sepDeg = (a: readonly number[], b: readonly number[]): number =>
  (Math.acos(Math.min(1, (a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!) / (len(a) * len(b)))) * 180) / Math.PI;

/** 最小的 renderer 替身：記錄 render 呼叫與 render target 切換（不需 WebGL）。 */
function fakeRenderer() {
  let target: THREE.WebGLRenderTarget | null = null;
  const calls: Array<THREE.WebGLRenderTarget | null> = [];
  const r = {
    autoClear: true,
    getRenderTarget: () => target,
    setRenderTarget: (t: THREE.WebGLRenderTarget | null) => { target = t; },
    getClearAlpha: () => 1,
    getClearColor: (c: THREE.Color) => c.set(0x123456),
    setClearColor: () => {},
    render: () => { calls.push(target); },
  };
  return { r: r as unknown as THREE.WebGLRenderer, calls, current: () => target };
}

function sunMesh(): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 4));
  m.scale.setScalar(5);
  m.updateMatrixWorld(true);
  return m;
}

function camera(at: [number, number, number]): THREE.PerspectiveCamera {
  const c = new THREE.PerspectiveCamera(50, 16 / 9, 1e-3, 1e9);
  c.position.set(...at);
  c.lookAt(0, 0, 0);
  c.updateMatrixWorld(true);
  return c;
}

describe('SpaceLab P1C: atmosphere layout (concept)', () => {
  it('is deterministic and respects shader limits', () => {
    const a = generateAtmosphereLayout(spots);
    const b = generateAtmosphereLayout(spots);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(JSON.stringify(generateAtmosphereLayout(spots, 7))).not.toBe(JSON.stringify(a));
    expect(a.loops.length).toBeGreaterThan(0);
    expect(a.loops.length).toBeLessThanOrEqual(MAX_LOOPS);
    expect(a.prominences.length).toBeGreaterThan(0);
    expect(a.prominences.length).toBeLessThanOrEqual(MAX_PROMINENCES);
    expect(a.loops.length + a.prominences.length).toBeLessThanOrEqual(MAX_ARCS);
  });

  it('arcs pass through both footpoints and reach the requested apex height', () => {
    const arc = makeArc('loop', [0, 0, 1], [0.2, 0, 0.98], 0.08, 0.005, 0.01, 1, 1, 0);
    // 參數方向：s=0 在 foot2（+a 側）、s=1 在 foot1（與 shader 相同）
    const f2 = arcPoint(arc, 0);
    const f1 = arcPoint(arc, 1);
    expect(len(f1)).toBeCloseTo(1, 6);
    expect(len(f2)).toBeCloseTo(1, 6);
    expect(len([f1[0] - arc.foot1[0], f1[1] - arc.foot1[1], f1[2] - arc.foot1[2]])).toBeLessThan(1e-9);
    expect(len([f2[0] - arc.foot2[0], f2[1] - arc.foot2[1], f2[2] - arc.foot2[2]])).toBeLessThan(1e-9);
    expect(len(arcPoint(arc, 0.5)) - 1).toBeCloseTo(0.08, 6);
    // 弧上任一點都在光球外（不穿入太陽）
    for (let s = 0.02; s < 1; s += 0.06) expect(len(arcPoint(arc, s))).toBeGreaterThan(1);
  });

  it('coronal loops are rooted in active regions; loop heights scale with footpoint separation', () => {
    const { loops } = generateAtmosphereLayout(spots);
    for (const l of loops) {
      const region = spots.regions.find((r) => r.id === l.regionId)!;
      expect(region).toBeDefined();
      expect(sepDeg(l.foot1, region.dir)).toBeLessThan(15);
      expect(sepDeg(l.foot2, region.dir)).toBeLessThan(15);
      const chord = len([l.foot2[0] - l.foot1[0], l.foot2[1] - l.foot1[1], l.foot2[2] - l.foot1[2]]);
      expect(l.apexHeight / chord).toBeGreaterThan(0.4);
      expect(l.apexHeight / chord).toBeLessThan(1.3);
    }
  });

  it('prominences avoid active regions, sit at mid/high latitude in both hemispheres, 0.04–0.15 R high', () => {
    const { prominences } = generateAtmosphereLayout(spots);
    const hemis = new Set<number>();
    for (const p of prominences) {
      const mid = [p.foot1[0] + p.foot2[0], p.foot1[1] + p.foot2[1], p.foot1[2] + p.foot2[2]];
      const lat = Math.abs(latDeg(mid));
      expect(lat).toBeGreaterThanOrEqual(PROMINENCE_LAT_MIN_DEG - 0.5);
      expect(lat).toBeLessThanOrEqual(PROMINENCE_LAT_MAX_DEG + 0.5);
      for (const r of spots.regions) expect(sepDeg(mid, r.dir)).toBeGreaterThanOrEqual(19.9);
      expect(p.apexHeight).toBeGreaterThan(0.04);
      expect(p.apexHeight).toBeLessThan(0.15);
      expect(['hedgerow', 'arch']).toContain(p.kind);
      hemis.add(Math.sign(mid[1]!));
    }
    expect(hemis.size).toBe(2);
  });

  it('packs 4 vec4 per arc (+1 bounding sphere added by SunAtmosphere) matching the shader array size', () => {
    const { loops, prominences } = generateAtmosphereLayout(spots);
    expect(packArcs([...loops, ...prominences], MAX_ARCS)).toHaveLength(MAX_ARCS * 4);
    expect(ATMO_MARCH_FRAGMENT).toContain(`uniform vec4 uArcs[${MAX_ARCS * 5}]`);
    // 包圍球涵蓋整條弧（含截面寬度）
    for (const a of [...loops, ...prominences]) {
      const b = boundingSphere(a);
      for (let s = 0; s <= 1; s += 0.1) {
        const p = arcPoint(a, s);
        expect(Math.hypot(p[0] - b.x, p[1] - b.y, p[2] - b.z) + 2 * Math.max(a.widthRadial, a.widthLateral)).toBeLessThanOrEqual(b.w + 1e-9);
      }
    }
  });
});

describe('SpaceLab P1C: shader contract', () => {
  it('arc parameter stays continuous for arcs taller than a semicircle (regression: atan wrap cut one leg)', () => {
    expect(ATMO_MARCH_FRAGMENT).toContain('float s01 = 0.5 - atan(x, y) / (PI - 2.0 * A1.w);');
    const arc = makeArc('arch', [0, 0, 1], [0.12, 0, 0.993], 0.14, 0.02, 0.02, 1, 1, -1); // 高拱：圓心在表面之上
    expect(arc.theta0).toBeLessThan(0);
    const n = [arc.a[1] * arc.u[2] - arc.a[2] * arc.u[1], arc.a[2] * arc.u[0] - arc.a[0] * arc.u[2], arc.a[0] * arc.u[1] - arc.a[1] * arc.u[0]];
    expect(len(n)).toBeCloseTo(1, 6);
    for (let k = 0; k <= 20; k++) {
      const sIn = k / 20;
      const p = arcPoint(arc, sIn);
      const q = [p[0] - arc.center[0], p[1] - arc.center[1], p[2] - arc.center[2]];
      const x = q[0]! * arc.a[0] + q[1]! * arc.a[1] + q[2]! * arc.a[2];
      const y = q[0]! * arc.u[0] + q[1]! * arc.u[1] + q[2]! * arc.u[2];
      const s01 = 0.5 - Math.atan2(x, y) / (Math.PI - 2 * arc.theta0); // 與 shader 相同公式
      expect(s01).toBeCloseTo(sIn, 6);
    }
  });

  it('march terminates rays at the photosphere and flags sun-hit pixels for depth-aware upsampling', () => {
    expect(ATMO_MARCH_FRAGMENT).toContain('raySphere(ro, rd, 1.0)');
    expect(ATMO_MARCH_FRAGMENT).toMatch(/t1 = hit \? max\(tSun\.x, 0\.0\)/);
    expect(ATMO_MARCH_FRAGMENT).toContain('alpha + (hit ? 2.0 : 0.0)');
    expect(ATMO_COMPOSITE_FRAGMENT).toContain('(sh == hit)');
    // 不讀牆鐘：動畫只由 uPhase（虛擬時鐘導出的相位）驅動
    expect(ATMO_MARCH_FRAGMENT).not.toMatch(/uTime|Date|performance/);
  });
});

describe('SpaceLab P1C: quality presets', () => {
  it('Low has no atmosphere; cost knobs are monotonic Medium <= High <= Ultra', () => {
    expect(QUALITY_PRESETS.low.atmosphere).toBeNull();
    const m = QUALITY_PRESETS.medium.atmosphere!;
    const h = QUALITY_PRESETS.high.atmosphere!;
    const u = QUALITY_PRESETS.ultra.atmosphere!;
    for (const k of ['resolutionScale', 'steps', 'arcSteps', 'octaves'] as const) {
      expect(m[k]).toBeLessThanOrEqual(h[k]);
      expect(h[k]).toBeLessThanOrEqual(u[k]);
    }
    for (const q of QUALITY_LEVELS) {
      const a = QUALITY_PRESETS[q].atmosphere;
      if (a) {
        expect(a.steps).toBeLessThanOrEqual(128); // shader 迴圈上限 2×64
        expect(a.arcSteps).toBeLessThanOrEqual(64);
      }
    }
  });
});

describe('SpaceLab P1C: GPU resource lifecycle', () => {
  it('creates a half-resolution render target on first render and restores renderer state', () => {
    const atmo = new SunAtmosphere(generateAtmosphereLayout(spots));
    atmo.setPreset(QUALITY_PRESETS.high.atmosphere);
    atmo.update([0.1, 0.2, 0.3], 1, 200);
    const { r, calls, current } = fakeRenderer();
    atmo.render(r, camera([0, 0, 20]), sunMesh(), 1920, 1080);
    expect(calls).toHaveLength(1);
    expect(calls[0]).not.toBeNull();
    expect(current()).toBeNull(); // 還原主 RT
    expect(r.autoClear).toBe(true);
    expect(atmo.stats().target).toEqual({ w: 960, h: 540 });
    expect(atmo.compositeMesh.visible).toBe(true);
    // 解析度改變 → 同一 RT 調整尺寸（不重建、不洩漏）
    atmo.render(r, camera([0, 0, 20]), sunMesh(), 1280, 720);
    expect(atmo.stats().target).toEqual({ w: 640, h: 360 });
    atmo.dispose();
  });

  it('composite always uses back faces with depth test and writes the atmosphere depth (foreground bodies occlude it, inside or outside the shell)', () => {
    const atmo = new SunAtmosphere(generateAtmosphereLayout(spots));
    atmo.setPreset(QUALITY_PRESETS.high.atmosphere);
    atmo.update([0, 0, 0], 1, 500);
    const { r } = fakeRenderer();
    const mat = atmo.compositeMesh.material as THREE.ShaderMaterial;
    for (const d of [5 * (CORONA_OUTER_RADII + 1), 5 * 1.3]) {
      atmo.render(r, camera([0, 0, d]), sunMesh(), 100, 100);
      expect(mat.side).toBe(THREE.BackSide);
      expect(mat.depthTest).toBe(true);
      expect(mat.depthWrite).toBe(false);
      expect(mat.uniforms['uObjScale']!.value).toBeCloseTo(5, 6);
      const fwd = mat.uniforms['uCamFwdObj']!.value as THREE.Vector3;
      expect(fwd.z).toBeCloseTo(-1, 6); // 相機在 +z 看向原點
    }
    expect(ATMO_COMPOSITE_FRAGMENT).toContain('gl_FragDepth = log2(1.0 + wv) * logDepthBufFC * 0.5;');
    // 回歸（P1C.1 第一輪）：巨集名稱必須與目前 three.js 的 log depth chunk 一致，否則深度不寫入、日面上的大氣全被遮掉
    const chunk = readFileSync(join(__dirname, '../../node_modules/three/src/renderers/shaders/ShaderChunk/logdepthbuf_fragment.glsl.js'), 'utf8');
    const macro = /#if defined\( (\w+) \)/.exec(chunk)![1]!;
    expect(ATMO_COMPOSITE_FRAGMENT).toContain(`#if defined( ${macro} )`);
    atmo.dispose();
  });

  it('skips the pass when the sun is tiny on screen or hidden, and when disabled (Low)', () => {
    const atmo = new SunAtmosphere(generateAtmosphereLayout(spots));
    atmo.setPreset(QUALITY_PRESETS.high.atmosphere);
    const { r, calls } = fakeRenderer();
    atmo.update([0, 0, 0], 1, MIN_SUN_RADIUS_PX * 0.5);
    atmo.render(r, camera([0, 0, 20]), sunMesh(), 100, 100);
    expect(calls).toHaveLength(0);
    expect(atmo.compositeMesh.visible).toBe(false);
    atmo.visible = false;
    atmo.update([0, 0, 0], 1, 300);
    atmo.render(r, camera([0, 0, 20]), sunMesh(), 100, 100);
    expect(calls).toHaveLength(0);
    atmo.dispose();
  });

  it('Low (preset null) releases the render target; dispose releases geometry, both materials and RT exactly once', () => {
    const atmo = new SunAtmosphere(generateAtmosphereLayout(spots));
    atmo.setPreset(QUALITY_PRESETS.high.atmosphere);
    atmo.update([0, 0, 0], 1, 300);
    const { r } = fakeRenderer();
    atmo.render(r, camera([0, 0, 20]), sunMesh(), 200, 100);
    let rtDisposed = 0;
    const rtOf = (a: SunAtmosphere) => (a as unknown as { target: THREE.WebGLRenderTarget }).target;
    rtOf(atmo).addEventListener('dispose', () => rtDisposed++);
    atmo.setPreset(null);
    expect(rtDisposed).toBe(1);
    expect(atmo.stats().target).toBeNull();
    expect(atmo.stats().enabled).toBe(false);
    // 重新啟用 → 新 RT；dispose 釋放全部
    atmo.setPreset(QUALITY_PRESETS.ultra.atmosphere);
    atmo.update([0, 0, 0], 1, 300);
    atmo.render(r, camera([0, 0, 20]), sunMesh(), 200, 100);
    expect(atmo.stats().target).toEqual({ w: 150, h: 75 });
    const geo = atmo.compositeMesh.geometry;
    const cmat = atmo.compositeMesh.material as THREE.Material;
    let g = 0, m = 0, t2 = 0;
    geo.addEventListener('dispose', () => g++);
    cmat.addEventListener('dispose', () => m++);
    rtOf(atmo).addEventListener('dispose', () => t2++);
    const parent = new THREE.Group();
    parent.add(atmo.compositeMesh);
    atmo.dispose();
    atmo.dispose();
    expect(g).toBe(1);
    expect(m).toBe(1);
    expect(t2).toBe(1);
    expect(atmo.compositeMesh.parent).toBeNull();
    // dispose 後 render 不再執行
    const f = fakeRenderer();
    atmo.render(f.r, camera([0, 0, 20]), sunMesh(), 200, 100);
    expect(f.calls).toHaveLength(0);
  });

  it('SunVisual owns the atmosphere: attached under the sun mesh, Low disables it, dispose releases it', async () => {
    const v = new SunVisual('sun');
    const g = new THREE.Group();
    v.attach(g);
    v.setQuality('high', QUALITY_PRESETS.high); // 載入完成前的畫質設定須在載入後套用
    await v.atmosphereReady;
    expect(v.atmosphereLoadError).toBeNull();
    expect(v.atmosphere).not.toBeNull();
    expect(v.atmosphere!.stats().enabled).toBe(true);
    expect(v.atmosphere!.compositeMesh.parent).toBe(v.mesh);
    v.setQuality('low', QUALITY_PRESETS.low);
    expect(v.atmosphere!.stats().enabled).toBe(false);
    v.setQuality('high', QUALITY_PRESETS.high);
    expect(v.atmosphere!.stats().enabled).toBe(true);
    expect(v.arcWorldDirs().length).toBe(v.atmosphere!.arcCount);
    const atmo = v.atmosphere!;
    let disposed = 0;
    atmo.compositeMesh.geometry.addEventListener('dispose', () => disposed++);
    v.dispose();
    expect(disposed).toBe(1);
    expect(v.atmosphere).toBeNull();
  });

  it('dispose before the lazy module resolves never creates the atmosphere (no leak)', async () => {
    const v = new SunVisual('sun');
    v.attach(new THREE.Group());
    v.dispose();
    await v.atmosphereReady;
    expect(v.atmosphere).toBeNull();
  });
});

describe('SpaceLab P1C.1: A10 lazy loading', () => {
  it('sunVisual / sceneController only import the atmosphere renderer lazily (type-only static imports)', async () => {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    for (const f of ['visuals/sunVisual.ts', 'sceneController.ts', 'SceneCanvas.tsx']) {
      const src = readFileSync(join(__dirname, f), 'utf8');
      const staticImports = [...src.matchAll(/^import\s+(?!type\b)[^;]*from\s+['"]([^'"]+)['"]/gm)].map((m) => m[1]);
      expect(staticImports.some((x) => /sunAtmosphere(Shaders)?$/.test(x ?? ''))).toBe(false);
    }
    expect(readFileSync(join(__dirname, 'visuals/sunVisual.ts'), 'utf8')).toContain("import('./sunAtmosphere')");
  });
});
