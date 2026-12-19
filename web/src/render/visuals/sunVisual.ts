import * as THREE from 'three';
import type { QualityLevel, QualityPreset } from '../quality';
import type { BodyVisual, VisualFrame } from './bodyVisual';
import { sunPhases, VisualClock } from './sunTime';
import { SUN_FRAGMENT, SUN_VERTEX } from './sunShaders';
import { generateSunSpotLayout, MAX_REGIONS, MAX_SPOTS, type SunSpotLayout } from './sunSpots';
import type { SunAtmosphere } from './sunAtmosphere';
import type { AtmospherePreset } from '../quality';
import { arcPoint, generateAtmosphereLayout, type SunAtmosphereLayout } from './sunAtmosphereLayout';
import type { FieldLineBatch, FieldLineStats, SunFieldLines } from './sunFieldLines';

/** 米粒格點頻率（每單位太陽半徑）：540 ≈ 米粒間距 1.3 Mm／太陽半徑 696 Mm（`approx`，示意）。 */
export const GRANULE_FREQ_PER_RADIUS = 540;
/** 教學放大倍率上限（放大米粒以便辨識；> 1 時 UI 必須標示「教學放大」）。 */
export const MAX_TEACHING_MAGNIFICATION = 50;

/** 黑子／光斑的教學放大上限（米粒可到 50×，黑子放大過多會失真）。 */
export const MAX_SPOT_MAGNIFICATION = 4;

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
  /** 觀測模式對大氣（日冕、日珥）亮度的倍率；由世界層的太陽觀測設定（白光為 1）。 */
  atmosphereGain = 1;
  /** 1＝接近真實米粒尺度；> 1 為教學放大（UI 須標示）。 */
  teachingMagnification = 1;
  /** 黑子／活動區的示意佈局（`concept`，決定性）。 */
  readonly spotLayout: SunSpotLayout = generateSunSpotLayout();
  /** 日冕環／日珥的示意佈局（P1C，`concept`，決定性；日冕環以黑子佈局為足點）。 */
  readonly atmosphereLayout: SunAtmosphereLayout = generateAtmosphereLayout(this.spotLayout);
  /**
   * 太陽大氣（P1C）；attach 後以動態 import() 載入（A10：不進首屏 chunk），載入完成前為 null。
   * dispose 時一併釋放；載入完成前已 dispose 則不建立。
   */
  atmosphere: SunAtmosphere | null = null;
  /** 大氣模組載入完成（或失敗）時 resolve；測試與截圖腳本用。 */
  atmosphereReady: Promise<void> = Promise.resolve();
  /** 載入失敗時的訊息（不影響光球；大氣不顯示）。 */
  atmosphereLoadError: string | null = null;
  /** 磁力線圖層（P1D-3）；第一次 setFieldLines 時才動態載入（不進首屏 chunk）。 */
  fieldLines: SunFieldLines | null = null;
  /** 最新一次要求的批次序號：過時的非同步載入結果不得覆蓋較新的資料。 */
  private fieldLineRequest = 0;
  /** 載入完成前收到的畫質設定（undefined＝尚未設定）。 */
  private pendingAtmospherePreset: AtmospherePreset | null | undefined = undefined;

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
        uSpotScale: { value: 1 },
        uSpotCount: { value: Math.min(MAX_SPOTS, this.spotLayout.spots.length) },
        uSpotA: { value: padVec4(this.spotLayout.spots.map((s) => new THREE.Vector4(s.dir[0], s.dir[1], s.dir[2], s.penumbraRadius)), MAX_SPOTS) },
        uSpotB: { value: padVec4(this.spotLayout.spots.map((s) => new THREE.Vector4(s.umbraRatio, s.seed, 0, 0)), MAX_SPOTS) },
        uRegionCount: { value: Math.min(MAX_REGIONS, this.spotLayout.regions.length) },
        uRegion: { value: padVec4(this.spotLayout.regions.map((r) => new THREE.Vector4(r.dir[0], r.dir[1], r.dir[2], r.faculaRadius)), MAX_REGIONS) },
      },
    });
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.name = this.bodyId;
    parent.add(this.mesh);
    this.atmosphereReady = import('./sunAtmosphere').then(
      ({ SunAtmosphere: Ctor }) => {
        if (this.disposed || !this.mesh) return;
        const atmo = new Ctor(this.atmosphereLayout);
        this.mesh.add(atmo.compositeMesh);
        if (this.pendingAtmospherePreset !== undefined) atmo.setPreset(this.pendingAtmospherePreset);
        this.atmosphere = atmo;
      },
      (e: unknown) => {
        this.atmosphereLoadError = e instanceof Error ? e.message : String(e);
      },
    );
  }

  setQuality(_level: QualityLevel, p: QualityPreset): void {
    const u = this.material?.uniforms;
    if (!u) return;
    u['uCellLayers']!.value = p.cellLayers;
    u['uOctaves']!.value = p.fbmOctaves;
    u['uInternalTone']!.value = p.post ? 0 : 1;
    u['uGain']!.value = p.post ? 1.95 : 1.25; // 無後處理時用轊低增益避免軍裁發白
    // 大氣需要 HDR 管線（浮點 RT 與預乘合成）；無後處理的 Low 檔關閉
    this.pendingAtmospherePreset = p.post ? p.atmosphere : null;
    this.atmosphere?.setPreset(this.pendingAtmospherePreset);
  }

  /**
   * 設定／清除磁力線（P1D-3）。資料由科學層計算；本方法只負責顯示與資源生命週期。
   * 回傳繪製統計（略過的無效線數量供 UI 顯示）；圖層尚在載入時 resolve 於載入後。
   */
  async setFieldLines(batch: FieldLineBatch | null): Promise<FieldLineStats> {
    const empty: FieldLineStats = { linesDrawn: 0, linesSkipped: 0, segments: 0 };
    const request = ++this.fieldLineRequest;
    if (this.disposed || !this.mesh) return empty;
    if (!this.fieldLines) {
      if (!batch) return empty;
      const { SunFieldLines: Ctor } = await import('./sunFieldLines');
      if (this.disposed || !this.mesh) return empty;
      if (!this.fieldLines) {
        this.fieldLines = new Ctor();
        this.mesh.add(this.fieldLines.object);
      }
      if (request !== this.fieldLineRequest) return this.fieldLines.stats(); // 已有較新的要求
    }
    return this.fieldLines.setBatch(batch);
  }

  /** 主場景渲染前：太陽大氣的離屏 ray march。 */
  beforeRender(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, internalW: number, internalH: number): void {
    if (this.mesh) this.atmosphere?.render(renderer, camera, this.mesh, internalW, internalH);
  }

  /** 暫時換掉光球的幾何（內部剖面用缺一個楔形的球面）；傳 null 換回完整球面。幾何由呼叫端負責釋放。 */
  setGeometryOverride(g: THREE.BufferGeometry | null): void {
    if (this.mesh && this.geometry) this.mesh.geometry = g ?? this.geometry;
  }

  /** 設定教學放大倍率（1–50）；回傳實際採用值。 */
  setTeachingMagnification(k: number): number {
    this.teachingMagnification = clampTeachingMagnification(k);
    const u = this.material?.uniforms;
    if (u) {
      u['uTeachScale']!.value = this.teachingMagnification;
      u['uSpotScale']!.value = Math.min(MAX_SPOT_MAGNIFICATION, this.teachingMagnification);
    }
    return this.teachingMagnification;
  }

  /** 顯示／隱藏黑子與光斑（前後對照、除錯用）。 */
  setActiveRegionsVisible(on: boolean): void {
    const u = this.material?.uniforms;
    if (!u) return;
    u['uSpotCount']!.value = on ? Math.min(MAX_SPOTS, this.spotLayout.spots.length) : 0;
    u['uRegionCount']!.value = on ? Math.min(MAX_REGIONS, this.spotLayout.regions.length) : 0;
  }

  /** 黑子在世界座標的方向（含網格父層的自轉），供截圖腳本對準視角；非渲染路徑。 */
  spotWorldDirs(): { regionId: number; role: string; dir: [number, number, number]; penumbraRadius: number }[] {
    const rotY = this.mesh?.parent?.rotation.y ?? 0;
    const c = Math.cos(rotY), s = Math.sin(rotY);
    return this.spotLayout.spots.map((sp) => ({
      regionId: sp.regionId, role: sp.role, penumbraRadius: sp.penumbraRadius,
      dir: [sp.dir[0] * c + sp.dir[2] * s, sp.dir[1], -sp.dir[0] * s + sp.dir[2] * c] as [number, number, number],
    }));
  }

  /** 日冕環／日珥頂點在世界座標的方向（截圖腳本對準視角用；非渲染路徑）。 */
  arcWorldDirs(): { kind: string; regionId: number; apexDir: [number, number, number]; apexHeight: number; chord: number; chordDir: [number, number, number] }[] {
    const rotY = this.mesh?.parent?.rotation.y ?? 0;
    const c = Math.cos(rotY), s = Math.sin(rotY);
    const arcs = [...this.atmosphereLayout.loops, ...this.atmosphereLayout.prominences];
    return arcs.map((a) => {
      const p = arcPoint(a, 0.5);
      const n = Math.hypot(p[0], p[1], p[2]);
      const d = [p[0] / n, p[1] / n, p[2] / n] as const;
      const f = [a.foot2[0] - a.foot1[0], a.foot2[1] - a.foot1[1], a.foot2[2] - a.foot1[2]];
      const fl = Math.hypot(f[0]!, f[1]!, f[2]!);
      return { kind: a.kind, regionId: a.regionId, apexHeight: a.apexHeight, chord: fl,
        chordDir: [(f[0]! * c + f[2]! * s) / fl, f[1]! / fl, (-f[0]! * s + f[2]! * c) / fl] as [number, number, number],
        apexDir: [d[0] * c + d[2] * s, d[1], -d[0] * s + d[2] * c] as [number, number, number] };
    });
  }

  update(f: VisualFrame): void {
    const u = this.material?.uniforms;
    if (!u) return;
    const t = this.clock.advance(f.jdTdb, f.dtS, f.reducedMotion);
    const [a, b, c] = sunPhases(t);
    (u['uPhase']!.value as THREE.Vector3).set(a, b, c);
    // 近距離曝光補償：日面占滿畫面時降低增益，避免過曝（表面細節得以保留）
    const apparent = f.radiusUnits / Math.max(f.cameraDistanceUnits, 1e-9);
    const dimming = Math.min(1, Math.max(0, (apparent - 0.25) / 0.75));
    u['uDimming']!.value = dimming;
    // 太陽在畫面上的半徑（像素）：決定是否執行大氣 pass
    const radiusPx = (Math.asin(Math.min(1, apparent)) / Math.max(f.fovRad, 1e-6)) * f.viewportHeightPx;
    this.atmosphere?.update([a, b, c], (1 - 0.3 * dimming) * this.atmosphereGain, radiusPx);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.atmosphere?.dispose();
    this.atmosphere = null;
    this.fieldLineRequest += 1;
    this.fieldLines?.dispose();
    this.fieldLines = null;
    this.mesh?.removeFromParent();
    this.geometry?.dispose();
    this.material?.dispose();
    this.mesh = null;
    this.geometry = null;
    this.material = null;
  }
}

function padVec4(list: THREE.Vector4[], n: number): THREE.Vector4[] {
  const out = list.slice(0, n);
  while (out.length < n) out.push(new THREE.Vector4());
  return out;
}
