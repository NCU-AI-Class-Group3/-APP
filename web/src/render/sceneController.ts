import * as THREE from 'three';
import type { CreateSceneController, SceneController, SceneControllerOptions, SceneEvent, SceneFrameInput } from '../contracts/scene';
import type { BodyId, CelestialBody } from '../core/types';
import { isBehindCamera, pickScreen, type PickItem } from './pick';
import { layoutLabels, type LabelCandidate } from './labels';
import { SceneInput } from './sceneInput';
import { SceneLogic, toContractEvent, type FrameModel, type RenderSceneEvent, type SceneCommand } from './sceneLogic';
import './sceneDebug';
import type { SceneDebugInfo } from './sceneDebug';
import { PostPipeline } from './post/postPipeline';
import { QUALITY_PRESETS, ResolutionGovernor, governorStartStep, looksLikeIntegratedGpu, looksLikeSoftwareRenderer, type QualityLevel } from './quality';
import { GpuTimer } from './gpuTimer';
import { SunVisual } from './visuals/sunVisual';
import type { FieldLineBatch, FieldLineStats } from './visuals/sunFieldLines';
import { makeBodyTexture, makeGlowTexture, makeHighlightTexture, makeRingTexture, makeStarField } from './visualTextures';
import {
  AMBIENT_INTENSITY,
  GLOW_MIN_PX,
  HIGHLIGHT_MIN_PX,
  highlightVisible,
  markerDiameterUnits,
  orbitLineStyle,
  SATURN_RING_VISUAL,
  SUN_GLOW_RADII,
} from './visualStyle';

const ORBIT_POINTS = 193;
const CAMERA_NEAR = 1e-3;
const CAMERA_FAR = 1e9;
const FOV_DEG = 50;

interface BodyObjects {
  readonly group: THREE.Group;
  readonly mesh: THREE.Mesh;
  readonly glow?: THREE.Sprite;
  readonly ring?: THREE.Mesh;
}

/**
 * 正式 SceneController（B）：純 Three.js、不依賴 React；實作 A 的 `SceneController` 草案
 * （mount／update／resize／subscribe／dispose），並額外提供相機與顯示層的 `command()`（B 的建議，待 A 定案）。
 * 科學運算與狀態在 `SceneLogic`（可單元測試）；本類別只負責 WebGL 物件與 DOM 標籤。
 * 掛載後的實例不可重用：dispose 後請重新 create（React Strict Mode 以此模式運作）。
 */
export class RenderSceneController implements SceneController {
  private readonly logic: SceneLogic;
  private canvas: HTMLCanvasElement | null = null;
  private renderer: THREE.WebGLRenderer | null = null;
  private readonly scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private input: SceneInput | null = null;
  private labelRoot: HTMLElement | null = null;
  private readonly labelEls = new Map<BodyId, HTMLDivElement>();
  private readonly bodyObjects = new Map<BodyId, BodyObjects>();
  private readonly orbitLines = new Map<BodyId, THREE.Line>();
  private highlight: THREE.Sprite | null = null;
  private readonly disposables: Array<{ dispose(): void }> = [];
  private sizeCss = { w: 0, h: 0 };
  private raf = 0;
  private lastTime = 0;
  private frames = 0;
  private lastFrame: FrameModel | null = null;
  private mounted = false;
  private disposed = false;
  private readyEmitted = false;
  private quality: QualityLevel = 'high';
  private post: PostPipeline | null = null;
  private governor = new ResolutionGovernor(QUALITY_PRESETS.high.budgetMs);
  private readonly visuals = new Map<BodyId, SunVisual>();
  private integratedGpu = false;
  private softwareRenderer = false;
  /** 每次 visibilitychange 加一；與上一幀記下的值相同才代表這一幀期間頁面持續可見（R-05）。 */
  private visibilityEpoch = 0;
  private covered = false;
  private frameVisibilityEpoch = -1;
  private readonly onVisibilityChange = (): void => {
    this.visibilityEpoch += 1;
  };
  private gpuTimer: GpuTimer | null = null;
  private autoResolution = true;
  private fallback2d = false;
  private clockS = 0;
  private jdTdbNow = 0;
  private dpr = 1;

  constructor(private readonly options: SceneControllerOptions) {
    this.logic = new SceneLogic(options.provider);
    this.camera = new THREE.PerspectiveCamera(FOV_DEG, 1, CAMERA_NEAR, CAMERA_FAR);
  }

  // ── SceneController 契約 ──────────────────────────────────────────────

  mount(canvas: HTMLCanvasElement): void {
    if (this.disposed) throw new Error('SceneController is disposed; create a new instance');
    if (this.mounted) throw new Error('SceneController.mount() may only be called once');
    this.mounted = true;
    this.canvas = canvas;
    this.logic.emit({ type: 'loadState', state: 'loading' });
    try {
      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true });
    } catch (err) {
      // 2D 降級畫面只在 WebGL 初始化失敗時需要：動態載入，不進首屏 chunk
      void import('./sunFallback2d').then((m) => (this.fallback2d = m.drawSunFallback2d(canvas)), () => undefined);
      this.logic.emit({ type: 'loadState', state: 'error', message: err instanceof Error ? err.message : 'WebGL 初始化失敗' });
      return;
    }
    this.renderer.setClearColor(0x05070d);
    this.renderer.info.autoReset = false; // 後處理會多次 render：每幀手動重設，統計整幀總和
    this.buildScene();
    const rendererName = String(this.renderer.getContext().getParameter(this.renderer.getContext().getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? this.renderer.getContext().RENDERER));
    this.integratedGpu = looksLikeIntegratedGpu(rendererName);
    this.softwareRenderer = looksLikeSoftwareRenderer(rendererName);
    this.applyQuality(this.integratedGpu ? 'medium' : 'high');
    this.warmUp();
    this.input = new SceneInput(canvas, window, document, {
      controller: this.logic.camera,
      pick: (x, y, w, h) => pickScreen(this.projectBodies(w, h), x, y),
      onPick: (id) => {
        if (window.__ASTRO_DEBUG__) window.__ASTRO_DEBUG__.lastPickId = id;
        if (id) this.logic.pickBody(id);
      },
      onToggleOrbits: () => this.logic.toggleOrbits(),
      onToggleFree: () => this.logic.toggleFreeFlight(),
      onExitFree: () => this.logic.command({ type: 'setCameraMode', mode: 'orbit' }),
      onFlySpeed: (factor) => this.logic.command({ type: 'setFlySpeedScale', scale: this.logic.flySpeedScale * factor }),
    });
    canvas.addEventListener('webglcontextlost', this.onContextLost);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.publishDebugHandles();
    this.lastTime = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }

  update(input: SceneFrameInput): void {
    if (this.disposed) return;
    this.jdTdbNow = input.jdTdb;
    this.logic.applyInput(input);
  }

  resize(widthPx: number, heightPx: number, devicePixelRatio: number): void {
    if (this.disposed || widthPx <= 0 || heightPx <= 0) return;
    this.sizeCss = { w: widthPx, h: heightPx };
    this.dpr = Math.min(devicePixelRatio || 1, 2);
    this.applySize();
    this.camera.aspect = widthPx / heightPx;
    this.camera.updateProjectionMatrix();
  }

  /**
   * 契約的訂閱（A 草案的 `SceneEvent`）：只收到契約已定義的事件；
   * 契約尚未定義的（flight 的 `failed`、`cameraMode`）不會送到這裡，請改用 `subscribeAll`。
   */
  subscribe(listener: (event: SceneEvent) => void): () => void {
    return this.logic.subscribe((e) => {
      const c = toContractEvent(e);
      if (c) listener(c);
    });
  }

  /** B 的延伸：完整事件（A 草案 `SceneEvent` 的超集合——flight 多出 failed／flightId／reason，另有 cameraMode）。 */
  subscribeAll(listener: (event: RenderSceneEvent) => void): () => void {
    return this.logic.subscribe(listener);
  }
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.input?.dispose();
    this.canvas?.removeEventListener('webglcontextlost', this.onContextLost);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.logic.dispose();
    this.post?.dispose();
    this.gpuTimer?.dispose();
    this.gpuTimer = null;
    this.post = null;
    for (const v of this.visuals.values()) v.dispose();
    this.visuals.clear();
    for (const el of this.labelEls.values()) el.remove();
    this.labelEls.clear();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose?.();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose?.();
    });
    this.disposables.forEach((d) => d.dispose());
    this.disposables.length = 0;
    this.renderer?.dispose();
    this.renderer = null;
    if (window.__ASTRO_SCENE__ === this) delete window.__ASTRO_SCENE__;
  }

  // ── B 的延伸（待 A 定案）────────────────────────────────────────────────

  /** 相機／顯示層指令（相機模式、飛行速度、軌道與標籤顯示、重設相機、減少動態）。 */
  command(c: SceneCommand): void {
    if (this.disposed) return;
    if (c.type === 'setQuality') {
      this.setQuality(c.quality);
      return;
    }
    this.logic.command(c);
  }

  /** 標籤疊加層的容器（需為 position:relative／absolute 的元素）；null 則不顯示標籤。 */
  setLabelContainer(el: HTMLElement | null): void {
    this.labelRoot = el;
    if (!el) {
      for (const e of this.labelEls.values()) e.remove();
      this.labelEls.clear();
    }
  }

  /** 目前狀態快照（測試／除錯／D 的座標讀數）。 */
  getState() {
    const cam = this.logic.camera;
    return {
      mode: cam.mode,
      focusId: this.logic.currentFocusId,
      selectedId: this.logic.selectedId,
      flySpeedScale: this.logic.flySpeedScale,
      orbitsVisible: this.logic.orbitsVisible,
      labelsVisible: this.logic.labelsVisible,
      reducedMotion: this.logic.reducedMotion,
      cameraDistanceUnits: cam.orbit.distanceUnits,
      activeFlight: cam.activeFlight,
      scaleMode: this.logic.scaleMode,
    };
  }

  /** 切換畫質檔位（P1A）。重設動態解析度；`post` 檔位變更時重建後處理管線並釋放舊資源。 */
  setQuality(level: QualityLevel): void {
    if (this.disposed || !this.renderer) return;
    this.applyQuality(level);
  }

  /** 渲染統計（除錯／效能驗收用）：整幀的 draw calls、triangles 與 GPU 資源計數。 */
  getRenderStats() {
    const r = this.renderer;
    const info = r?.info;
    return {
      quality: this.quality,
      renderScale: this.governor.scale,
      governorLocked: this.governor.locked,
      integratedGpu: this.integratedGpu,
      fallback2d: this.fallback2d,
      drawingBuffer: r ? { w: r.domElement.width, h: r.domElement.height } : null,
      internalTarget: this.post ? this.post.internalSize : null,
      calls: info?.render.calls ?? 0,
      triangles: info?.render.triangles ?? 0,
      geometries: info?.memory.geometries ?? 0,
      textures: info?.memory.textures ?? 0,
      programs: info?.programs?.length ?? 0,
      /** 太陽米粒教學放大倍率（1＝接近真實尺度；> 1 時 UI 必須標示「教學放大」）。 */
      sunGranuleMagnification: [...this.visuals.values()][0]?.teachingMagnification ?? 1,
      /** 太陽大氣（P1C）狀態：RT 尺寸、是否執行。 */
      sunAtmosphere: [...this.visuals.values()][0]?.atmosphere?.stats() ?? null,
    };
  }

  /** 測試用：停用／啟用動態解析度（停用後固定為預設比例 1.0）。 */
  setAutoResolution(on: boolean): void {
    this.autoResolution = on;
    this.governor.reset();
    if (!on) {
      this.governor = new ResolutionGovernor(QUALITY_PRESETS[this.quality].budgetMs);
      this.applySize();
    }
  }

  /** 太陽米粒教學放大（1–50，1＝接近真實尺度）。> 1 時呼叫端（UI）必須另外標示「教學放大」；本階段 UI 未接線。 */
  setSunTeachingMagnification(k: number): number {
    let applied = 1;
    for (const v of this.visuals.values()) applied = v.setTeachingMagnification(k);
    return applied;
  }

  /** 效能驗收用：啟用 GPU pass 計時（EXT_disjoint_timer_query_webgl2；不可用則回報 supported=false）。 */
  enableGpuTimer(on: boolean): { supported: boolean } {
    const gl = this.renderer?.getContext() as WebGL2RenderingContext | undefined;
    if (!gl) return { supported: false };
    this.gpuTimer ??= new GpuTimer(gl);
    this.gpuTimer.enabled = on;
    this.gpuTimer.reset();
    return { supported: this.gpuTimer.supported };
  }

  getGpuTimerSummary(): ReturnType<GpuTimer['summary']> | null {
    return this.gpuTimer?.summary() ?? null;
  }

  /** 顯示／隱藏黑子與光斑（前後對照用）。 */
  setSunActiveRegionsVisible(on: boolean): void {
    for (const v of this.visuals.values()) v.setActiveRegionsVisible(on);
  }

  /** 黑子的世界座標方向（截圖腳本對準視角用；非渲染路徑）。 */
  getSunSpotDirs(): ReturnType<SunVisual['spotWorldDirs']> {
    return [...this.visuals.values()][0]?.spotWorldDirs() ?? [];
  }

  /**
   * 診斷（P1C.1）：本幀相機、科學時間、整幀 draw calls／triangles，以及在視錐內且可見的可繪物件清單
   * （類型、名稱、UUID、geometry／material 類型、父物件名稱）。只供效能調查，非渲染路徑。
   */
  getSceneDiagnostics() {
    const cam = this.camera;
    cam.updateMatrixWorld();
    const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const objects: Array<{ type: string; name: string; uuid: string; geometry: string; material: string; parent: string; distUnits: number }> = [];
    this.scene.traverseVisible((o) => {
      const r = o as THREE.Mesh;
      if (!(r.isMesh || (o as THREE.Points).isPoints || (o as THREE.Line).isLine || (o as THREE.Sprite).isSprite)) return;
      const inView = o.frustumCulled === false || (r.geometry ? (r.geometry.boundingSphere ?? (r.geometry.computeBoundingSphere(), r.geometry.boundingSphere)) && frustum.intersectsObject(o) : true);
      if (!inView) return;
      const m = r.material as THREE.Material | THREE.Material[] | undefined;
      const wp = new THREE.Vector3();
      o.getWorldPosition(wp);
      objects.push({ type: o.type, name: o.name, uuid: o.uuid, geometry: r.geometry?.type ?? '', material: Array.isArray(m) ? m.map((x) => x.type).join('+') : m?.type ?? '', parent: o.parent?.name || o.parent?.type || '', distUnits: +wp.distanceTo(cam.position).toPrecision(4) });
    });
    const info = this.renderer?.info;
    return {
      jdTdb: this.jdTdbNow,
      camera: { position: cam.position.toArray(), quaternion: cam.quaternion.toArray(), distanceUnits: this.logic.camera.orbit.distanceUnits, yawRad: this.logic.camera.orbit.yawRad, pitchRad: this.logic.camera.orbit.pitchRad, mode: this.logic.camera.mode },
      calls: info?.render.calls ?? 0,
      triangles: info?.render.triangles ?? 0,
      memory: { geometries: info?.memory.geometries ?? 0, textures: info?.memory.textures ?? 0, programs: info?.programs?.length ?? 0 },
      objects,
    };
  }

  /** 日冕環／日珥頂點方向（截圖腳本對準視角用；非渲染路徑）。 */
  getSunArcDirs(): ReturnType<SunVisual['arcWorldDirs']> {
    return [...this.visuals.values()][0]?.arcWorldDirs() ?? [];
  }

  /** 顯示／隱藏太陽大氣（P1C 前後對照用）。 */
  setSunAtmosphereVisible(on: boolean): void {
    for (const v of this.visuals.values()) if (v.atmosphere) v.atmosphere.visible = on;
  }

  /**
   * 太陽磁力線圖層（P1D-3）：資料由科學層經 App 傳入（控制器不做科學計算）。null＝清除。
   * 回傳繪製統計；場景沒有太陽視覺時回傳全 0。
   */
  async setSunFieldLines(batch: FieldLineBatch | null): Promise<FieldLineStats> {
    const sun = [...this.visuals.values()][0];
    return sun ? sun.setFieldLines(batch) : { linesDrawn: 0, linesSkipped: 0, segments: 0 };
  }

  /** 每幀掛鉤（Batch E：動態載入的 world 圖層在 apply 之後、繪製之前更新自己的物件）。 */
  frameHook: ((model: FrameModel, dtS: number) => void) | null = null;

  /** world 圖層需要的內部物件（同一個場景與相機，不另建）。 */
  getInternals() {
    return { scene: this.scene, camera: this.camera, renderer: this.renderer, bodies: this.bodyObjects, highlight: this.highlight, orbitLines: this.orbitLines, sizeCss: this.sizeCss, quality: this.quality };
  }

  /**
   * 螢幕飛行控制（觸控／滑鼠按鈕）：與鍵盤共用同一組按鍵狀態。`key` 為 w/a/s/d/q/e/z/c/shift；
   * `stopFlight()` 放開所有按鍵（煞停）。
   */
  setFlyKey(key: string, down: boolean): void {
    this.input?.setKey(key, down);
  }

  stopFlight(): void {
    this.input?.releaseAll();
  }

  /** 自由飛行的姿態讀值（介面與世界狀態快照用；環繞模式回傳 null）。 */
  getFlightState(): { rollDeg: number; leveled: boolean; speedScale: number } | null {
    const cam = this.logic.camera;
    if (cam.mode !== 'free') return null;
    return { rollDeg: (cam.fly.rollRad * 180) / Math.PI, leveled: cam.fly.leveled, speedScale: this.logic.flySpeedScale };
  }

  /** 既有相機控制器（供實驗室自動取景；不另建相機）。 */
  getCameraRig() {
    return this.logic.camera;
  }

  /** 天體的場景節點（供動態載入的疊加圖層定位；找不到回傳 null）。 */
  getBodyGroup(id: BodyId): THREE.Group | null {
    return this.bodyObjects.get(id)?.group ?? null;
  }

  /** 太陽視覺（供延遲載入的觀測圖層掛載；尚未建立回傳 null）。 */
  getSunVisual(): SunVisual | null {
    return [...this.visuals.values()][0] ?? null;
  }

  /** 活動區（示意佈局）的日面座標：供科學層在同一位置建立雙極磁場（緯度／經度，度；SUN_BODY）。 */
  getSunActiveRegions(): { id: number; latitudeDeg: number; longitudeDeg: number }[] {
    const sun = [...this.visuals.values()][0];
    return sun ? sun.spotLayout.regions.map((r) => ({ id: r.id, latitudeDeg: r.latitudeDeg, longitudeDeg: r.longitudeDeg })) : [];
  }

  /** 測試：固定太陽視覺時間（重現截圖）。 */
  setSunVisualTime(seconds: number): void {
    for (const v of this.visuals.values()) v.clock.set(seconds);
  }

  // ── 內部 ────────────────────────────────────────────────────────────

  /**
   * 暖機（P1C.1）：預先編譯場景中所有材質（含目前在視錐外的行星）並上傳貼圖，避免天體第一次進入畫面時
   * 同步編譯 shader／上傳貼圖造成單幀停頓（跨尺度錄影約 12 s 的 60–67 ms 停頓即發生在環繞、行星首次入鏡時）。
   * 大氣模組為動態載入，其 shader 於首次繪製時編譯。
   */
  private warmUp(): void {
    const r = this.renderer;
    if (!r) return;
    try {
      r.compile(this.scene, this.camera);
      for (const d of this.disposables) if (d instanceof THREE.Texture) r.initTexture(d);
    } catch {
      /* 暖機失敗不影響正常繪製（首次繪製時仍會編譯） */
    }
  }

  private applyQuality(level: QualityLevel): void {
    const r = this.renderer;
    if (!r) return;
    const p = QUALITY_PRESETS[level];
    this.quality = level;
    this.governor = new ResolutionGovernor(p.budgetMs, {}, governorStartStep(p.baseRenderScale, this.softwareRenderer));
    // 後處理管線：需要時建立、不需要時釋放（GPU 資源生命週期）
    if (p.post && !this.post) {
      this.post = new PostPipeline(r, this.scene, this.camera, Math.max(1, this.sizeCss.w), Math.max(1, this.sizeCss.h), this.dpr, p);
      r.toneMapping = THREE.NeutralToneMapping;
      r.toneMappingExposure = 1;
    } else if (!p.post && this.post) {
      this.post.dispose();
      this.post = null;
      r.toneMapping = THREE.NoToneMapping;
    } else if (p.post && this.post) {
      this.post.setPreset(p);
    }
    if (!p.post) r.toneMapping = THREE.NoToneMapping;
    for (const v of this.visuals.values()) v.setQuality(level, p);
    for (const o of this.bodyObjects.values()) if (o.glow) (o.glow.material as THREE.SpriteMaterial).opacity = p.glowOpacity;
    this.applySize();
  }

  /** drawing buffer 維持完整解析度；`renderScale` 只縮放內部渲染（後處理 RT，或無後處理時的 pixelRatio）。 */
  private applySize(): void {
    const r = this.renderer;
    if (!r || this.sizeCss.w <= 0) return;
    const scale = this.governor.scale;
    const { w, h } = this.sizeCss;
    if (this.post) {
      r.setPixelRatio(this.dpr);
      r.setSize(w, h, false);
      this.post.setSize(w, h, this.dpr * scale);
    } else {
      r.setPixelRatio(this.dpr * scale);
      r.setSize(w, h, false);
    }
  }

  private updateVisuals(model: FrameModel, dt: number): void {
    for (const fb of model.bodies) {
      const v = this.visuals.get(fb.body.id);
      if (!v) continue;
      const p = fb.renderPosition;
      v.update({
        radiusUnits: fb.radiusUnits,
        cameraDistanceUnits: Math.hypot(p.x, p.y, p.z),
        jdTdb: this.jdTdbNow,
        dtS: dt,
        fovRad: THREE.MathUtils.degToRad(FOV_DEG),
        viewportHeightPx: this.sizeCss.h,
        reducedMotion: this.logic.reducedMotion,
      });
    }
  }

  private readonly onContextLost = (e: Event): void => {
    e.preventDefault();
    cancelAnimationFrame(this.raf);
    this.logic.emit({ type: 'loadState', state: 'error', message: 'WebGL context lost' });
  };

  private buildScene(): void {
    const scene = this.scene;
    scene.add(new THREE.AmbientLight(0xffffff, AMBIENT_INTENSITY));
    scene.add(makeStarField());
    const glowTex = makeGlowTexture();
    const ringTex = makeRingTexture();
    const hlTex = makeHighlightTexture();
    this.disposables.push(glowTex, ringTex, hlTex);

    this.glowTex = glowTex;
    this.ringTex = ringTex;
    this.options.provider.listBodies().forEach((body, i) => this.addBody(body, i));

    this.highlight = new THREE.Sprite(new THREE.SpriteMaterial({ map: hlTex, transparent: true, depthTest: false, depthWrite: false }));
    this.highlight.renderOrder = 10;
    this.highlight.visible = false;
    scene.add(this.highlight);
  }

  private glowTex: THREE.Texture | null = null;
  private ringTex: THREE.Texture | null = null;

  /** 建立一個天體的場景節點（擴充目錄載入後的新天體也走這裡）。 */
  private addBody(body: CelestialBody, i: number): BodyObjects {
    const scene = this.scene;
    const glowTex = this.glowTex as THREE.Texture;
    const ringTex = this.ringTex as THREE.Texture;
    {
      const group = new THREE.Group();
      const map = makeBodyTexture(body.color, i);
      this.disposables.push(map);
      let mesh: THREE.Mesh;
      if (body.kind === 'star') {
        // 太陽：程序化電漿表面（SunVisual，示意 concept）；貼圖 map 不再使用
        const sun = new SunVisual(body.id);
        sun.attach(group);
        this.visuals.set(body.id, sun);
        mesh = sun.mesh as THREE.Mesh;
      } else {
        mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), new THREE.MeshStandardMaterial({ map, roughness: 0.9 }));
        mesh.name = body.id;
        group.add(mesh);
      }
      let glow: THREE.Sprite | undefined;
      let ring: THREE.Mesh | undefined;
      if (body.kind === 'star') {
        const light = new THREE.PointLight(0xffffff, 3, 0, 0);
        group.add(light);
        glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
        group.add(glow);
      }
      if (body.id === 'saturn') {
        ring = makeSaturnRing(ringTex);
        group.add(ring);
      }
      scene.add(group);
      const o: BodyObjects = { group, mesh, glow, ring };
      this.bodyObjects.set(body.id, o);
      return o;
    }
  }

  /**
   * 場景被不透明的整頁（課程、來源、設定…）完全蓋住時停止 GPU 繪製與標籤排版；時間、飛行、事件照常推進，
   * 蓋住的頁面關閉後下一幀就接續。看不見的畫面不該佔用主執行緒與顯示卡（EL-25 的主要負載來源）。
   */
  setCovered(covered: boolean): void {
    this.covered = covered;
  }

  private readonly tick = (now: number): void => {
    if (this.disposed || !this.renderer) return;
    this.raf = requestAnimationFrame(this.tick);
    const dt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    this.syncSizeIfNeeded();
    const model = this.logic.frame(dt, this.input?.flyInput() ?? {}, this.input?.boost ?? false);
    if (!model) return;
    this.lastFrame = model;
    this.apply(model);
    this.frameHook?.(model, dt);
    if (this.covered && this.readyEmitted && this.frames >= 3) return;
    this.updateVisuals(model, dt);
    this.renderer.info.reset();
    this.gpuTimer?.begin();
    if (this.post) {
      const { w, h } = this.post.internalSize;
      for (const v of this.visuals.values()) v.beforeRender?.(this.renderer, this.camera, w, h);
      this.post.render(dt);
    }
    else this.renderer.render(this.scene, this.camera);
    if (this.gpuTimer) { this.gpuTimer.end(); this.gpuTimer.poll(); }
    this.frames += 1;
    this.clockS += Math.max(0, Math.min(dt, 0.25));
    const steadilyVisible = document.visibilityState === 'visible' && this.frameVisibilityEpoch === this.visibilityEpoch;
    this.frameVisibilityEpoch = this.visibilityEpoch;
    const next = this.autoResolution ? this.governor.push(dt * 1000, this.clockS, steadilyVisible) : null;
    if (next !== null) this.applySize();
    if (!this.readyEmitted) {
      this.readyEmitted = true;
      this.logic.emit({ type: 'loadState', state: 'ready' });
    }
    this.updateLabels(model);
    this.updateDebug(model);
  };

  /** 宿主若沒呼叫 resize()，退回以 canvas 的 CSS 尺寸自動調整。 */
  private syncSizeIfNeeded(): void {
    const c = this.canvas;
    if (!c || this.sizeCss.w > 0) return;
    const w = c.clientWidth;
    const h = c.clientHeight;
    if (w > 0 && h > 0) this.resize(w, h, window.devicePixelRatio);
  }

  private apply(model: FrameModel): void {
    const fovRad = THREE.MathUtils.degToRad(FOV_DEG);
    const heightPx = this.sizeCss.h || 1;
    for (const fb of model.bodies) {
      const o = this.bodyObjects.get(fb.body.id) ?? this.addBody(fb.body, this.bodyObjects.size);
      const p = fb.renderPosition;
      o.group.position.set(p.x, p.y, p.z);
      o.group.rotation.y = fb.rotationRad;
      o.mesh.scale.setScalar(fb.radiusUnits);
      const dist = Math.hypot(p.x, p.y, p.z);
      if (o.glow) o.glow.scale.setScalar(markerDiameterUnits(2 * fb.radiusUnits * SUN_GLOW_RADII, dist, fovRad, heightPx, GLOW_MIN_PX));
      if (o.ring) o.ring.scale.setScalar(fb.radiusUnits * SATURN_RING_VISUAL.outerRadii);
    }

    // 選取高亮
    const sel = model.selectedId ? model.bodies.find((b) => b.body.id === model.selectedId) : undefined;
    if (this.highlight) {
      // 天體在畫面上很大時（例如近距太陽）高亮環會變成厚帶學蛋：隐藏
      const selDist = sel ? Math.hypot(sel.renderPosition.x, sel.renderPosition.y, sel.renderPosition.z) : 0;
      const selRadiusFrac = sel && selDist > 0 ? sel.radiusUnits / (selDist * Math.tan(fovRad / 2)) : 0;
      this.highlight.visible = !!sel && highlightVisible(sel.body.kind, selRadiusFrac, heightPx);
      if (sel) {
        const p = sel.renderPosition;
        this.highlight.position.set(p.x, p.y, p.z);
        this.highlight.scale.setScalar(markerDiameterUnits(2 * sel.radiusUnits * 1.12, Math.hypot(p.x, p.y, p.z), fovRad, heightPx, HIGHLIGHT_MIN_PX));
      }
    }

    // 軌道線
    const live = new Set<BodyId>();
    for (const orb of model.orbits) {
      live.add(orb.id);
      let line = this.orbitLines.get(orb.id);
      if (!line) {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ORBIT_POINTS * 3), 3));
        line = new THREE.Line(geo, new THREE.LineBasicMaterial({ transparent: true }));
        line.frustumCulled = false;
        this.orbitLines.set(orb.id, line);
        this.scene.add(line);
      }
      const attr = line.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      const n = Math.min(orb.points.length, ORBIT_POINTS);
      for (let i = 0; i < n; i++) {
        const q = orb.points[i];
        if (!q) continue;
        arr[i * 3] = q.x;
        arr[i * 3 + 1] = q.y;
        arr[i * 3 + 2] = q.z;
      }
      line.geometry.setDrawRange(0, n);
      attr.needsUpdate = true;
      const st = orbitLineStyle({ selected: orb.selected, focus: orb.focus });
      const mat = line.material as THREE.LineBasicMaterial;
      mat.color.setHex(st.color);
      mat.opacity = st.opacity;
      line.visible = true;
    }
    for (const [id, line] of this.orbitLines) if (!live.has(id)) line.visible = false;

    // 相機（永遠在渲染原點）
    this.camera.position.set(0, 0, 0);
    const l = model.lookAt;
    this.camera.up.set(model.up.x, model.up.y, model.up.z);
    if (Math.hypot(l.x, l.y, l.z) > 1e-12) this.camera.lookAt(l.x, l.y, l.z);
  }

  private projectBodies(widthPx: number, heightPx: number): PickItem[] {
    const model = this.lastFrame;
    if (!model) return [];
    const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(FOV_DEG / 2));
    const forward = this.camera.getWorldDirection(new THREE.Vector3());
    const tmp = new THREE.Vector3();
    const items: PickItem[] = [];
    for (const fb of model.bodies) {
      tmp.set(fb.renderPosition.x, fb.renderPosition.y, fb.renderPosition.z);
      const dist = tmp.length();
      const behind = isBehindCamera(tmp, forward);
      tmp.project(this.camera);
      items.push({
        id: fb.body.id,
        xPx: ((tmp.x + 1) / 2) * widthPx,
        yPx: ((1 - tmp.y) / 2) * heightPx,
        radiusPx: (fb.radiusUnits / (dist * tanHalfFov)) * (heightPx / 2),
        behind,
      });
    }
    return items;
  }

  private placedLabelCount = 0;

  private updateLabels(model: FrameModel): void {
    const root = this.labelRoot;
    if (!root || !this.logic.labelsVisible) {
      this.labelEls.forEach((e) => (e.style.display = 'none'));
      this.placedLabelCount = 0;
      return;
    }
    const w = this.sizeCss.w || root.clientWidth;
    const h = this.sizeCss.h || root.clientHeight;
    const byId = new Map(this.projectBodies(w, h).map((i) => [i.id, i] as const));
    const cands: LabelCandidate[] = [];
    for (const fb of model.bodies) {
      const p = byId.get(fb.body.id);
      if (!p) continue;
      const priority = fb.body.id === model.selectedId ? 3 : fb.body.id === model.focusId ? 2 : fb.body.kind === 'planet' || fb.body.kind === 'star' ? 1 : 0;
      cands.push({ id: fb.body.id, text: fb.body.name.zhTW, xPx: p.xPx, yPx: p.yPx, radiusPx: p.radiusPx, priority, behind: !!p.behind });
    }
    const placed = layoutLabels(cands, w, h);
    const shown = new Set<BodyId>();
    for (const l of placed) {
      shown.add(l.id);
      let el = this.labelEls.get(l.id);
      if (!el) {
        el = document.createElement('div');
        el.setAttribute('aria-hidden', 'true');
        el.dataset['bodyLabel'] = l.id;
        Object.assign(el.style, { position: 'absolute', left: '0', top: '0', pointerEvents: 'none', font: '12px system-ui, "Microsoft JhengHei", sans-serif', textShadow: '0 0 3px #000, 0 0 6px #000', whiteSpace: 'nowrap', willChange: 'transform' });
        root.appendChild(el);
        this.labelEls.set(l.id, el);
      }
      if (el.textContent !== l.text) el.textContent = l.text;
      el.style.display = '';
      el.style.color = l.id === model.selectedId ? '#ffb703' : l.id === model.focusId ? '#ffe9a8' : '#dfe6f3';
      el.style.transform = `translate(${Math.round(l.leftPx)}px, ${Math.round(l.topPx)}px)`;
    }
    for (const [id, el] of this.labelEls) if (!shown.has(id)) el.style.display = 'none';
    this.placedLabelCount = placed.length;
  }

  private updateDebug(model: FrameModel): void {
    const dbg = window.__ASTRO_DEBUG__;
    if (!dbg) return;
    const cam = this.logic.camera;
    dbg.frames += 1;
    const scene: SceneDebugInfo = {
      mode: model.mode,
      focusId: model.focusId,
      selectedId: model.selectedId,
      scaleMode: model.scaleMode,
      orbitDistanceUnits: cam.orbit.distanceUnits,
      orbitYawRad: cam.orbit.yawRad,
      orbitPitchRad: cam.orbit.pitchRad,
      panOffsetUnits: [cam.panOffsetUnits.x, cam.panOffsetUnits.y, cam.panOffsetUnits.z],
      flyPositionUnits: [cam.fly.positionUnits.x, cam.fly.positionUnits.y, cam.fly.positionUnits.z],
      flySpeedScale: this.logic.flySpeedScale,
      activeFlight: cam.activeFlight,
      bodyCount: model.bodies.length,
      orbitLineCount: model.orbits.length,
      labelCount: this.placedLabelCount,
      renderPositionsUnits: Object.fromEntries(model.bodies.map((b) => [b.body.id, [b.renderPosition.x, b.renderPosition.y, b.renderPosition.z] as const])),
    };
    dbg.scene = scene;
  }

  private publishDebugHandles(): void {
    const gl = this.renderer?.getContext();
    if (gl) {
      const isWebGL2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const renderer = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
      window.__ASTRO_DEBUG__ = { frames: 0, renderer, isWebGL2 };
    }
    window.__ASTRO_SCENE__ = this;
  }
}

/** 簡化的土星環：平面圓環（半徑方向的 UV 對應明暗帶），傾角與尺寸是**示意**（見 visualStyle.ts）。 */
function makeSaturnRing(ringTex: THREE.Texture): THREE.Mesh {
  const inner = SATURN_RING_VISUAL.innerRadii / SATURN_RING_VISUAL.outerRadii;
  const geo = new THREE.RingGeometry(inner, 1, 96, 1);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const r = Math.hypot(pos.getX(i), pos.getY(i));
    uv.setXY(i, (r - inner) / (1 - inner), 0.5);
  }
  const mat = new THREE.MeshBasicMaterial({ map: ringTex, transparent: true, side: THREE.DoubleSide, depthWrite: false });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2; // 放到水平面
  mesh.rotation.order = 'ZXY';
  mesh.rotation.z = SATURN_RING_VISUAL.tiltRad;
  mesh.name = 'saturn-ring-visual';
  return mesh;
}

export const createRenderSceneController: CreateSceneController = (options) => new RenderSceneController(options);
