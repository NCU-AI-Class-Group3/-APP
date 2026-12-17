import * as THREE from 'three';
import type { QualityLevel, QualityPreset } from '../quality';
import type { BodyVisual, VisualFrame } from './bodyVisual';
import { sunPhases, VisualClock } from './sunTime';
import { SUN_FRAGMENT, SUN_VERTEX } from './sunShaders';

/** 太陽視覺外掛（P1A）：程序化電漿表面。`concept`——見 sunShaders.ts 的標註。 */
export class SunVisual implements BodyVisual {
  readonly bodyId: string;
  mesh: THREE.Mesh | null = null;
  readonly clock = new VisualClock();
  private geometry: THREE.SphereGeometry | null = null;
  private material: THREE.ShaderMaterial | null = null;
  private disposed = false;

  constructor(bodyId: string) {
    this.bodyId = bodyId;
  }

  attach(parent: THREE.Group): void {
    if (this.disposed) throw new Error('SunVisual is disposed; create a new instance');
    // 128×64：近距離時肢緣不呈多邊形
    this.geometry = new THREE.SphereGeometry(1, 128, 64);
    this.material = new THREE.ShaderMaterial({
      vertexShader: SUN_VERTEX,
      fragmentShader: SUN_FRAGMENT,
      uniforms: {
        uPhase: { value: new THREE.Vector3() },
        uCellLayers: { value: 2 },
        uOctaves: { value: 5 },
        uGain: { value: 1.95 },
        uInternalTone: { value: 0 },
        uDimming: { value: 0 },
      },
    });
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.name = this.bodyId;
    parent.add(this.mesh);
  }

  setQuality(_level: QualityLevel, p: QualityPreset): void {
    const u = this.material?.uniforms;
    if (!u) return;
    u['uCellLayers']!.value = p.cellLayers;
    u['uOctaves']!.value = p.fbmOctaves;
    u['uInternalTone']!.value = p.post ? 0 : 1;
    u['uGain']!.value = p.post ? 1.95 : 1.25; // 無後處理時用轊低增益避免軍裁發白
  }

  update(f: VisualFrame): void {
    const u = this.material?.uniforms;
    if (!u) return;
    const t = this.clock.advance(f.jdTdb, f.dtS, f.reducedMotion);
    const [a, b, c] = sunPhases(t);
    (u['uPhase']!.value as THREE.Vector3).set(a, b, c);
    // 近距離曝光補償：日面占滿畫面時降低增益，避免過曝（表面細節得以保留）
    const apparent = f.radiusUnits / Math.max(f.cameraDistanceUnits, 1e-9);
    u['uDimming']!.value = Math.min(1, Math.max(0, (apparent - 0.25) / 0.75));
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.mesh?.removeFromParent();
    this.geometry?.dispose();
    this.material?.dispose();
    this.mesh = null;
    this.geometry = null;
    this.material = null;
  }
}
