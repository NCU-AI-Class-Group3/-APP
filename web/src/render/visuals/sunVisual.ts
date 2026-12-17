import * as THREE from 'three';
import type { QualityLevel, QualityPreset } from '../quality';
import type { BodyVisual, VisualFrame } from './bodyVisual';
import { sunPhases, VisualClock } from './sunTime';
import { SUN_FRAGMENT, SUN_VERTEX } from './sunShaders';

/** 米粒格點頻率（每單位太陽半徑）：540 ≈ 米粒間距 1.3 Mm／太陽半徑 696 Mm（`approx`，示意）。 */
export const GRANULE_FREQ_PER_RADIUS = 540;
/** 教學放大倍率上限（放大米粒以便辨識；> 1 時 UI 必須標示「教學放大」）。 */
export const MAX_TEACHING_MAGNIFICATION = 50;

export function clampTeachingMagnification(k: number): number {
  return Number.isFinite(k) ? Math.min(MAX_TEACHING_MAGNIFICATION, Math.max(1, k)) : 1;
}

/** 太陽視覺外掛（P1A／P1A.1）：程序化光球表面。`concept`——見 sunShaders.ts 的標註。 */
export class SunVisual implements BodyVisual {
  readonly bodyId: string;
  mesh: THREE.Mesh | null = null;
  readonly clock = new VisualClock();
  private geometry: THREE.SphereGeometry | null = null;
  private material: THREE.ShaderMaterial | null = null;
  private disposed = false;
  /** 1＝接近真實米粒尺度；> 1 為教學放大（UI 須標示）。 */
  teachingMagnification = 1;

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
        uGranuleFreq: { value: GRANULE_FREQ_PER_RADIUS },
        uTeachScale: { value: this.teachingMagnification },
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

  /** 設定教學放大倍率（1–50）；回傳實際採用值。 */
  setTeachingMagnification(k: number): number {
    this.teachingMagnification = clampTeachingMagnification(k);
    const u = this.material?.uniforms;
    if (u) u['uTeachScale']!.value = this.teachingMagnification;
    return this.teachingMagnification;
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
