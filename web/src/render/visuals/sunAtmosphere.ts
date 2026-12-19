import * as THREE from 'three';
import type { AtmospherePreset } from '../quality';
import { ATMO_COMPOSITE_FRAGMENT, ATMO_MARCH_FRAGMENT, ATMO_VERTEX, MAX_ARCS } from './sunAtmosphereShaders';
import { packArcs, type AtmosphereArc, type SunAtmosphereLayout } from './sunAtmosphereLayout';

/** 日冕外殼半徑（太陽半徑）：日冕在白光中可見到數個 R☉；此處 3.6 R☉ 為視覺範圍（`concept`）。 */
export const CORONA_OUTER_RADII = 3.6;
/** 太陽在畫面上的半徑小於此像素數時，略過大氣 ray march（遠距離時幾乎看不到）。 */
export const MIN_SUN_RADIUS_PX = 1.5;

export interface AtmosphereStats {
  readonly enabled: boolean;
  readonly active: boolean;
  readonly target: { readonly w: number; readonly h: number } | null;
  readonly arcs: number;
}

/**
 * 太陽大氣（P1C）：半解析度 ray march → 深度感知上採樣合成。由 `SunVisual` 擁有。
 * GPU 資源：外殼 geometry（兩個網格共用）、march／composite 兩個 ShaderMaterial、一個 HalfFloat render target。
 * 畫質檔位關閉大氣（Low）時釋放 render target；dispose 後不可重用（TECHNICAL_DESIGN §7.2）。
 */
export class SunAtmosphere {
  private readonly geometry: THREE.SphereGeometry;
  private readonly marchMaterial: THREE.ShaderMaterial;
  private readonly compositeMaterial: THREE.ShaderMaterial;
  private readonly marchMesh: THREE.Mesh;
  /** 主場景中的合成網格（太陽網格的子物件）。 */
  readonly compositeMesh: THREE.Mesh;
  private readonly marchScene = new THREE.Scene();
  private target: THREE.WebGLRenderTarget | null = null;
  private preset: AtmospherePreset | null = null;
  private disposed = false;
  private active = false;
  private readonly arcs: readonly AtmosphereArc[];
  private readonly tmpV = new THREE.Vector3();
  private readonly tmpM = new THREE.Matrix4();
  private readonly tmpS = new THREE.Vector3();
  private readonly prevClear = new THREE.Color();
  /** 使用者／除錯可整體關閉（前後對照）。 */
  visible = true;

  constructor(layout: SunAtmosphereLayout) {
    this.arcs = [...layout.loops, ...layout.prominences].slice(0, MAX_ARCS);
    this.geometry = new THREE.SphereGeometry(CORONA_OUTER_RADII, 64, 32);
    const packed = packArcs(this.arcs, MAX_ARCS);
    const arcData: THREE.Vector4[] = [];
    for (let i = 0; i < MAX_ARCS; i++) {
      const p = packed.slice(i * 4, i * 4 + 4).map((v) => new THREE.Vector4(v[0], v[1], v[2], v[3]));
      arcData.push(...p, boundingSphere(this.arcs[i]));
    }
    const tilt = layout.dipoleTiltRad;
    const az = layout.dipoleAzimuthRad;
    const dipole = new THREE.Vector3(Math.sin(tilt) * Math.cos(az), Math.cos(tilt), Math.sin(tilt) * Math.sin(az));
    this.marchMaterial = new THREE.ShaderMaterial({
      vertexShader: ATMO_VERTEX,
      fragmentShader: ATMO_MARCH_FRAGMENT,
      side: THREE.BackSide,
      depthTest: false,
      depthWrite: false,
      transparent: false,
      uniforms: {
        uCamObj: { value: new THREE.Vector3() },
        uOuter: { value: CORONA_OUTER_RADII },
        uSteps: { value: 24 },
        uArcSteps: { value: 20 },
        uOctaves: { value: 2 },
        uPhase: { value: new THREE.Vector3() },
        uDipole: { value: dipole },
        uExposure: { value: 1 },
        uPixelAngle: { value: 0.001 },
        uArcCount: { value: this.arcs.length },
        uArcs: { value: arcData },
      },
    });
    this.compositeMaterial = new THREE.ShaderMaterial({
      vertexShader: ATMO_VERTEX,
      fragmentShader: ATMO_COMPOSITE_FRAGMENT,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
      uniforms: {
        uCamObj: { value: new THREE.Vector3() },
        uAtmo: { value: null },
        uAtmoSize: { value: new THREE.Vector2(1, 1) },
        uInvViewport: { value: new THREE.Vector2(1, 1) },
        uCamFwdObj: { value: new THREE.Vector3(0, 0, -1) },
        uObjScale: { value: 1 },
        uOuter: { value: CORONA_OUTER_RADII },
      },
    });
    this.marchMesh = new THREE.Mesh(this.geometry, this.marchMaterial);
    this.marchMesh.matrixAutoUpdate = false;
    this.marchMesh.frustumCulled = false;
    this.marchScene.add(this.marchMesh);
    this.compositeMesh = new THREE.Mesh(this.geometry, this.compositeMaterial);
    this.compositeMesh.name = 'sun-atmosphere';
    this.compositeMesh.renderOrder = 2; // 在光球（不透明）之後
    this.compositeMesh.raycast = () => {}; // 不參與點選
    this.compositeMesh.visible = false;
  }

  get arcCount(): number {
    return this.arcs.length;
  }

  setPreset(p: AtmospherePreset | null): void {
    if (this.disposed) return;
    this.preset = p;
    if (!p) {
      this.releaseTarget();
      this.compositeMesh.visible = false;
      return;
    }
    const u = this.marchMaterial.uniforms;
    u['uSteps']!.value = p.steps;
    u['uArcSteps']!.value = p.arcSteps;
    u['uOctaves']!.value = p.octaves;
  }

  /** 每幀（render 前）：相位、曝光、可見性判定。 */
  update(phase: readonly [number, number, number], exposure: number, sunRadiusPx: number): void {
    if (this.disposed) return;
    const u = this.marchMaterial.uniforms;
    (u['uPhase']!.value as THREE.Vector3).set(phase[0], phase[1], phase[2]);
    u['uExposure']!.value = exposure;
    this.active = this.visible && this.preset !== null && sunRadiusPx >= MIN_SUN_RADIUS_PX;
    if (!this.active) this.compositeMesh.visible = false;
  }

  /**
   * 在主場景渲染前執行 ray march（寫入自有的半解析度 RT）。`sunMesh`＝光球網格（物件座標單位半徑），
   * `internalW/H`＝主 HDR RT 的像素尺寸（已含 renderScale）。
   */
  render(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, sunMesh: THREE.Object3D, internalW: number, internalH: number): void {
    if (this.disposed || !this.active || !this.preset) {
      this.compositeMesh.visible = false;
      return;
    }
    const w = Math.max(1, Math.round(internalW * this.preset.resolutionScale));
    const h = Math.max(1, Math.round(internalH * this.preset.resolutionScale));
    if (!this.target) {
      this.target = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
      this.target.texture.name = 'sun-atmosphere-rt';
    } else if (this.target.width !== w || this.target.height !== h) {
      this.target.setSize(w, h);
    }
    sunMesh.updateWorldMatrix(true, false);
    camera.updateMatrixWorld();
    this.marchMesh.matrix.copy(sunMesh.matrixWorld);
    this.marchMesh.matrixWorld.copy(sunMesh.matrixWorld);
    const camObj = this.tmpV.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(this.tmpM.copy(sunMesh.matrixWorld).invert());
    const mu = this.marchMaterial.uniforms;
    (mu['uCamObj']!.value as THREE.Vector3).copy(camObj);
    mu['uPixelAngle']!.value = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / h;
    const cu = this.compositeMaterial.uniforms;
    (cu['uCamObj']!.value as THREE.Vector3).copy(camObj);
    cu['uAtmo']!.value = this.target.texture;
    (cu['uAtmoSize']!.value as THREE.Vector2).set(w, h);
    (cu['uInvViewport']!.value as THREE.Vector2).set(1 / Math.max(1, internalW), 1 / Math.max(1, internalH));
    // 深度：合成片段自行寫入大氣代表深度（log depth），背面＋深度測試在相機內外皆成立（P1C.1）
    // tmpM 此時仍為 sunMesh.matrixWorld 的反矩陣（上方 camObj 計算時設定）；不在每幀配置新物件（避免 GC 停頓）
    (cu['uCamFwdObj']!.value as THREE.Vector3).set(0, 0, -1).transformDirection(camera.matrixWorld).transformDirection(this.tmpM);
    cu['uObjScale']!.value = this.tmpS.setFromMatrixScale(sunMesh.matrixWorld).x;

    const prevTarget = renderer.getRenderTarget();
    const prevAlpha = renderer.getClearAlpha();
    renderer.getClearColor(this.prevClear);
    const prevAutoClear = renderer.autoClear;
    renderer.setRenderTarget(this.target);
    renderer.setClearColor(0x000000, 0);
    renderer.autoClear = true;
    renderer.render(this.marchScene, camera);
    renderer.setRenderTarget(prevTarget);
    renderer.setClearColor(this.prevClear, prevAlpha);
    renderer.autoClear = prevAutoClear;
    this.compositeMesh.visible = true;
  }

  stats(): AtmosphereStats {
    return {
      enabled: this.preset !== null,
      active: this.active,
      target: this.target ? { w: this.target.width, h: this.target.height } : null,
      arcs: this.arcs.length,
    };
  }

  private releaseTarget(): void {
    this.target?.dispose();
    this.target = null;
    this.compositeMaterial.uniforms['uAtmo']!.value = null;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.compositeMesh.removeFromParent();
    this.marchScene.remove(this.marchMesh);
    this.releaseTarget();
    this.geometry.dispose();
    this.marchMaterial.dispose();
    this.compositeMaterial.dispose();
  }
}

/** 圓弧的包圍球（物件座標）：弧上取樣點的中心＋最大距離＋截面寬度裕度。 */
export function boundingSphere(arc: AtmosphereArc | undefined): THREE.Vector4 {
  if (!arc) return new THREE.Vector4(0, 0, 0, -1);
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 16; i++) {
    const th = arc.theta0 + (i / 16) * (Math.PI - 2 * arc.theta0);
    pts.push(new THREE.Vector3(...arc.center)
      .addScaledVector(new THREE.Vector3(...arc.a), arc.radius * Math.cos(th))
      .addScaledVector(new THREE.Vector3(...arc.u), arc.radius * Math.sin(th)));
  }
  const c = pts.reduce((s, p) => s.add(p), new THREE.Vector3()).multiplyScalar(1 / pts.length);
  // 日珥薄片填滿弧下方，包圍球需含足點與弧之間的區域；寬度裕度涵蓋截面與擺動
  const margin = 3.6 * Math.max(arc.widthRadial, arc.widthLateral) + 0.01;
  const rad = Math.max(...pts.map((p) => p.distanceTo(c))) + margin;
  return new THREE.Vector4(c.x, c.y, c.z, rad);
}
