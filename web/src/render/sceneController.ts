import * as THREE from 'three';
import type { CreateSceneController, SceneController, SceneControllerOptions, SceneEvent, SceneFrameInput } from '../contracts/scene';
import type { BodyId } from '../core/types';
import { isBehindCamera, pickScreen, type PickItem } from './pick';
import { layoutLabels, type LabelCandidate } from './labels';
import { SceneInput } from './sceneInput';
import { SceneLogic, toContractEvent, type FrameModel, type RenderSceneEvent, type SceneCommand } from './sceneLogic';
import './sceneDebug';
import type { SceneDebugInfo } from './sceneDebug';
import { makeBodyTexture, makeGlowTexture, makeHighlightTexture, makeRingTexture, makeStarField } from './visualTextures';
import {
  AMBIENT_INTENSITY,
  GLOW_MIN_PX,
  HIGHLIGHT_MIN_PX,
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
      this.logic.emit({ type: 'loadState', state: 'error', message: err instanceof Error ? err.message : 'WebGL 初始化失敗' });
      return;
    }
    this.renderer.setClearColor(0x05070d);
    this.buildScene();
    this.input = new SceneInput(canvas, window, document, {
      controller: this.logic.camera,
      pick: (x, y, w, h) => pickScreen(this.projectBodies(w, h), x, y),
      onPick: (id) => {
        if (window.__ASTRO_DEBUG__) window.__ASTRO_DEBUG__.lastPickId = id;
        if (id) this.logic.pickBody(id);
      },
      onToggleOrbits: () => this.logic.toggleOrbits(),
      onToggleFree: () => this.logic.toggleFreeFlight(),
    });
    canvas.addEventListener('webglcontextlost', this.onContextLost);
    this.publishDebugHandles();
    this.lastTime = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }

  update(input: SceneFrameInput): void {
    if (this.disposed) return;
    this.logic.applyInput(input);
  }

  resize(widthPx: number, heightPx: number, devicePixelRatio: number): void {
    if (this.disposed || widthPx <= 0 || heightPx <= 0) return;
    this.sizeCss = { w: widthPx, h: heightPx };
    this.renderer?.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    this.renderer?.setSize(widthPx, heightPx, false);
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
    this.logic.dispose();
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
    if (!this.disposed) this.logic.command(c);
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
    };
  }

  // ── 內部 ────────────────────────────────────────────────────────────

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

    this.options.provider.listBodies().forEach((body, i) => {
      const group = new THREE.Group();
      const map = makeBodyTexture(body.color, i);
      this.disposables.push(map);
      const material = body.kind === 'star' ? new THREE.MeshBasicMaterial({ map, color: body.color }) : new THREE.MeshStandardMaterial({ map, roughness: 0.9 });
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), material);
      mesh.name = body.id;
      group.add(mesh);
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
      this.bodyObjects.set(body.id, { group, mesh, glow, ring });
    });

    this.highlight = new THREE.Sprite(new THREE.SpriteMaterial({ map: hlTex, transparent: true, depthTest: false, depthWrite: false }));
    this.highlight.renderOrder = 10;
    this.highlight.visible = false;
    scene.add(this.highlight);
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
    this.renderer.render(this.scene, this.camera);
    this.frames += 1;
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
      const o = this.bodyObjects.get(fb.body.id);
      if (!o) continue;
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
      this.highlight.visible = !!sel;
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
