import type * as THREE from 'three';
import type { QualityLevel, QualityPreset } from '../quality';

/** 每幀由 controller 提供給視覺外掛的資料（皆為渲染座標／場景單位；科學值由科學層計算後傳入）。 */
export interface VisualFrame {
  readonly radiusUnits: number;
  /** 相機到天體中心的距離（場景單位）。 */
  readonly cameraDistanceUnits: number;
  readonly jdTdb: number;
  /** 本幀經過的秒數（僅供視覺動畫；上限由呼叫端處理）。 */
  readonly dtS: number;
  readonly fovRad: number;
  readonly viewportHeightPx: number;
  /** 使用者啟用「減少動態」時為 true。 */
  readonly reducedMotion: boolean;
}

/**
 * 天體視覺外掛（TECHNICAL_DESIGN §5）。擁有並負責 dispose 自己的 geometry／material／texture（§7.2）。
 * 實例 dispose 後不可重用。
 */
export interface BodyVisual {
  readonly bodyId: string;
  /** 外掛建立的根物件（已加入 `parent`）。 */
  attach(parent: THREE.Group): void;
  update(frame: VisualFrame): void;
  setQuality(level: QualityLevel, preset: QualityPreset): void;
  /**
   * 選用：主場景渲染前的離屏 pass（例如太陽大氣的半解析度 ray march，P1C）。
   * `internalW/H`＝主 HDR RT 的像素尺寸（含 renderScale）；只在有後處理管線時呼叫。
   */
  beforeRender?(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, internalW: number, internalH: number): void;
  /** 物件命中點選用的網格名稱（沿用既有 `mesh.name = bodyId` 慣例）。 */
  dispose(): void;
}
