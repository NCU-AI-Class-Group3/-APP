import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { MagnetoVisual } from './magnetoVisual';

const shue = (r0: number, cosT: number): number => r0 * Math.pow(2 / Math.max(0.05, 1 + cosT), 0.58);

describe('MagnetoVisual（主世界磁層）', () => {
  const make = () => {
    const scene = new THREE.Scene();
    const v = new MagnetoVisual(scene);
    const g = scene.getObjectByName('world-magnetosphere')!;
    return { scene, v, g };
  };
  const earth = { x: 0, y: 0, z: -20 };
  const sun = { x: 5000, y: 0, z: -20 };

  it('磁層頂縮放等於日下點距離，位置與大小跟著地球', () => {
    const { v, g } = make();
    v.update(earth, sun, 2, 10.9, 0.1, 0);
    expect(g.visible).toBe(true);
    expect(g.position.z).toBe(-20);
    expect(g.scale.x).toBe(2);
    expect(g.children[0]!.scale.x).toBeCloseTo(10.9, 6);
    v.update(earth, sun, 2, 6.9, 1, 0);
    expect(g.children[0]!.scale.x).toBeCloseTo(6.9, 6);
  });

  it('磁力線被壓在磁層頂以內：日下點內縮時日側的線跟著內縮，近地的線幾乎不變', () => {
    const { v, g } = make();
    const lines = (g.children[1] as THREE.Group).children[0] as THREE.LineSegments;
    const maxSunward = (): number => {
      const a = lines.geometry.getAttribute('position').array as Float32Array;
      let m = 0;
      for (let i = 0; i < a.length; i += 3) m = Math.max(m, a[i]!);
      return m;
    };
    const inside = (r0: number): boolean => {
      const a = lines.geometry.getAttribute('position').array as Float32Array;
      // 以軸向座標的 +X 近似太陽方向（自轉軸傾角使兩者差最多約 23°），所以留 25% 容許
      for (let i = 0; i < a.length; i += 3) {
        const r = Math.hypot(a[i]!, a[i + 1]!, a[i + 2]!);
        if (r > shue(r0, a[i]! / r) * 1.25) return false;
      }
      return true;
    };
    v.update(earth, sun, 1, 10.9, 0, 0);
    const quiet = maxSunward();
    expect(quiet).toBeGreaterThan(6.5);
    expect(quiet).toBeLessThan(10.9);
    v.update(earth, sun, 1, 6.5, 1, 0);
    const storm = maxSunward();
    expect(storm).toBeLessThan(6.5);
    expect(storm).toBeLessThan(quiet - 1);
    expect(inside(6.5)).toBe(true);
    // 最內層 L = 3 的赤道點（日側）幾乎不受影響
    const a = lines.geometry.getAttribute('position').array as Float32Array;
    let near = 0;
    for (let i = 0; i < 45 * 6; i += 3) near = Math.max(near, Math.hypot(a[i]!, a[i + 1]!, a[i + 2]!));
    expect(near).toBeGreaterThan(2.9);
  });

  it('極光橢圓隨活動度向低緯擴張；離地球太遠或輸入無效時不畫', () => {
    const { v, g } = make();
    const ovals = (g.children[1] as THREE.Group).children[1] as THREE.Mesh;
    const ringRadius = (): number => {
      const a = ovals.geometry.getAttribute('position').array as Float32Array;
      return Math.hypot(a[0]!, a[2]!);
    };
    v.update(earth, sun, 1, 10.9, 0, 0);
    const quiet = ringRadius();
    v.update(earth, sun, 1, 6.9, 1, 0);
    expect(ringRadius()).toBeGreaterThan(quiet + 0.05);
    v.update({ x: 0, y: 0, z: -500 }, sun, 1, 10.9, 0, 0);
    expect(g.visible).toBe(false);
    v.update(earth, sun, 1, Number.NaN, 0, 0);
    expect(g.visible).toBe(false);
    v.dispose();
  });
});
