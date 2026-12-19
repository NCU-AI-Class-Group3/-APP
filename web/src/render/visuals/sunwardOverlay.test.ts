import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SunwardOverlay, sunwardBasis } from './sunwardOverlay';

describe('sunwardBasis', () => {
  const run = (body: [number, number, number], sun: [number, number, number]) => {
    const x = new THREE.Vector3();
    const y = new THREE.Vector3();
    const z = new THREE.Vector3();
    sunwardBasis(new THREE.Vector3(...body), new THREE.Vector3(...sun), x, y, z);
    return { x, y, z };
  };
  it('正交、單位長、右手系；x 指向太陽、z 盡量朝黃道北（three +Y）', () => {
    const { x, y, z } = run([3, 0.2, -4], [0, 0, 0]);
    for (const v of [x, y, z]) expect(v.length()).toBeCloseTo(1, 12);
    expect(x.dot(y)).toBeCloseTo(0, 12);
    expect(x.dot(z)).toBeCloseTo(0, 12);
    expect(y.dot(z)).toBeCloseTo(0, 12);
    expect(new THREE.Vector3().crossVectors(x, y).dot(z)).toBeCloseTo(1, 12);
    expect(x.dot(new THREE.Vector3(-3, -0.2, 4).normalize())).toBeCloseTo(1, 12);
    expect(z.y).toBeGreaterThan(0.99);
  });
  it('退化情形不產生 NaN：天體與太陽重合、太陽在正北方', () => {
    for (const r of [run([1, 2, 3], [1, 2, 3]), run([0, 0, 0], [0, 5, 0]), run([0, 0, 0], [Number.NaN, 0, 0])]) {
      for (const v of [r.x, r.y, r.z]) {
        expect(Number.isFinite(v.x + v.y + v.z)).toBe(true);
        expect(v.length()).toBeCloseTo(1, 12);
      }
      expect(r.x.dot(r.z)).toBeCloseTo(0, 12);
    }
  });
});

describe('SunwardOverlay', () => {
  const setup = () => {
    const scene = new THREE.Scene();
    const earth = new THREE.Group();
    const mesh = new THREE.Mesh();
    mesh.scale.setScalar(2);
    earth.add(mesh);
    earth.position.set(10, 0, 0);
    earth.rotation.y = 1.234; // 自轉不得影響圖層
    const sun = new THREE.Group();
    scene.add(earth, sun);
    return { scene, earth, mesh, sun, overlay: new SunwardOverlay(earth, mesh, sun, 'earth-magnetosphere') };
  };
  it('掛在場景根節點（不繼承自轉）；繪製前以天體半徑縮放並把 +X 轉向太陽', () => {
    const { scene, overlay } = setup();
    expect(overlay.object.parent).toBe(scene);
    expect(overlay.object.visible).toBe(false);
    expect(overlay.setSegments({ positions: new Float32Array([1, 0, 0, 0, 0, 1]), colors: new Float32Array(6) })).toBe(1);
    expect(overlay.object.visible).toBe(true);
    (overlay.object.onBeforeRender as () => void)();
    const p = new THREE.Vector3(1, 0, 0).applyMatrix4(overlay.object.matrixWorld);
    expect(p.x).toBeCloseTo(8, 10); // 地球在 x=10、太陽在原點：局部 +X（1 個半徑＝2 單位）朝 −x
    expect(p.y).toBeCloseTo(0, 10);
    const n = new THREE.Vector3(0, 0, 1).applyMatrix4(overlay.object.matrixWorld);
    expect(n.y).toBeCloseTo(2, 10); // 局部 +Z 朝黃道北
  });
  it('無效資料不繪製；null 清空；dispose 後移出場景且不再接受資料', () => {
    const { scene, overlay } = setup();
    expect(overlay.setSegments({ positions: new Float32Array([1, 0, 0, Number.NaN, 0, 1]), colors: new Float32Array(6) })).toBe(0);
    expect(overlay.setSegments({ positions: new Float32Array(6), colors: new Float32Array(3) })).toBe(0);
    expect(overlay.object.visible).toBe(false);
    overlay.setSegments({ positions: new Float32Array(12), colors: new Float32Array(12) });
    expect(overlay.segmentCount).toBe(2);
    expect(overlay.setSegments(null)).toBe(0);
    overlay.dispose();
    overlay.dispose();
    expect(scene.children.includes(overlay.object)).toBe(false);
    expect(overlay.setSegments({ positions: new Float32Array(6), colors: new Float32Array(6) })).toBe(0);
  });
});
