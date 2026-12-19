import * as THREE from 'three';
import { sunwardBasis } from './sunwardOverlay';

/**
 * SpaceLab 動態圖層（動態載入，不進首屏）：粒子、流線拖尾、旋轉曲面、發光線、極光幕。
 *
 * 只負責畫：所有位置、顏色、亮度都由呼叫端（`spacelab/sim/*` 的模擬）算好後寫入緩衝區。
 * 掛在既有正式場景的根節點，沿用既有 SceneController 的繪製迴圈與 HDR 管線（不建立第二套控制器或第二個 render loop）。
 *
 * 座標：每個圖層屬於一個 `LabAnchor`——原點在天體中心、+X 指向目標天體（通常是太陽）、+Z 為黃道北、
 * 單位＝該天體在場景中的半徑。場景採相機相對座標，因此每幀在繪製前重算 matrixWorld。
 */
export class LabAnchor {
  readonly matrix = new THREE.Matrix4();
  private frame = -1;
  private readonly x = new THREE.Vector3();
  private readonly y = new THREE.Vector3();
  private readonly z = new THREE.Vector3();

  constructor(private readonly body: THREE.Object3D, private readonly target: THREE.Object3D, private readonly unitSource: THREE.Object3D) {}

  get unit(): number {
    return this.unitSource.scale.x;
  }

  update(frame: number): THREE.Matrix4 {
    if (frame === this.frame) return this.matrix;
    this.frame = frame;
    sunwardBasis(this.body.position, this.target.position, this.x, this.y, this.z);
    const s = this.unit;
    this.matrix.makeBasis(this.x.multiplyScalar(s), this.y.multiplyScalar(s), this.z.multiplyScalar(s)).setPosition(this.body.position);
    return this.matrix;
  }
}

export interface LabLayer {
  readonly object: THREE.Object3D;
  dispose(): void;
}

const LOGDEPTH_V = '#include <common>\n#include <logdepthbuf_pars_vertex>\n';
const LOGDEPTH_F = '#include <common>\n#include <logdepthbuf_pars_fragment>\n';

function prepare(obj: THREE.Object3D, anchor: LabAnchor, name: string, order: number, extra?: (renderer: THREE.WebGLRenderer, camera: THREE.Camera) => void): void {
  obj.name = name;
  obj.frustumCulled = false;
  obj.matrixAutoUpdate = false;
  obj.matrixWorldAutoUpdate = false;
  obj.renderOrder = order;
  obj.onBeforeRender = (renderer, _scene, camera) => {
    obj.matrixWorld.copy(anchor.update(renderer.info.render.frame));
    extra?.(renderer, camera);
  };
}

const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false } as const;

/** 粒子（柔邊光點）＋可選的速度拖尾。緩衝區由呼叫端直接寫入後呼叫 `commit(count)`。 */
export class ParticleLayer implements LabLayer {
  readonly object = new THREE.Group();
  readonly position: Float32Array;
  /** 拖尾末端（與 position 同座標）；長度代表速度。 */
  readonly tail: Float32Array;
  readonly color: Float32Array;
  readonly size: Float32Array;
  readonly alpha: Float32Array;
  private readonly points: THREE.Points;
  private readonly lines: THREE.LineSegments | null;
  private readonly linePos: Float32Array | null;
  private readonly lineCol: Float32Array | null;
  private readonly pointMat: THREE.ShaderMaterial;
  private readonly lineMat: THREE.ShaderMaterial | null;
  private count = 0;

  constructor(anchor: LabAnchor, readonly capacity: number, name: string, opts: { trails?: boolean; minPx?: number; maxPx?: number; solid?: boolean } = {}) {
    this.position = new Float32Array(capacity * 3);
    this.tail = new Float32Array(capacity * 3);
    this.color = new Float32Array(capacity * 3);
    this.size = new Float32Array(capacity);
    this.alpha = new Float32Array(capacity);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.position, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.color, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setDrawRange(0, 0);
    this.pointMat = new THREE.ShaderMaterial({
      ...additive,
      // solid：一般混色的暗色斑點（例如亮日面上的黑子；加色混合無法變暗）
      ...(opts.solid ? { blending: THREE.NormalBlending } : {}),
      defines: opts.solid ? { SOLID: 1 } : {},
      uniforms: { uPxPerUnit: { value: 500 }, uUnit: { value: 1 }, uMinPx: { value: opts.minPx ?? 1.6 }, uMaxPx: { value: opts.maxPx ?? 42 } },
      vertexShader: `${LOGDEPTH_V}
        attribute vec3 aColor; attribute float aSize; attribute float aAlpha;
        uniform float uPxPerUnit, uUnit, uMinPx, uMaxPx;
        varying vec3 vColor; varying float vAlpha;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          float px = aSize * uUnit * uPxPerUnit / max(1e-9, -mv.z);
          gl_PointSize = clamp(px, uMinPx, uMaxPx);
          // 小於最小像素的粒子以亮度補償，避免遠處過亮或閃爍
          vAlpha = aAlpha * clamp(px / uMinPx, 0.35, 1.0);
          vColor = aColor;
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: `${LOGDEPTH_F}
        varying vec3 vColor; varying float vAlpha;
        void main() {
          #include <logdepthbuf_fragment>
          float d = length(gl_PointCoord - 0.5) * 2.0;
          if (d > 1.0) discard;
          float a = exp(-d * d * 3.2) * (1.0 - d * d) * vAlpha;
          #ifdef SOLID
          gl_FragColor = vec4(vColor, clamp(a * 1.6, 0.0, 1.0));
          #else
          gl_FragColor = vec4(vColor * a, a);
          #endif
        }`,
    });
    this.points = new THREE.Points(g, this.pointMat);
    prepare(this.points, anchor, `${name}-points`, 6, (renderer, camera) => {
      const h = renderer.getDrawingBufferSize(SIZE).y;
      this.pointMat.uniforms.uPxPerUnit!.value = 0.5 * h * (camera as THREE.PerspectiveCamera).projectionMatrix.elements[5]!;
      this.pointMat.uniforms.uUnit!.value = anchor.unit;
    });
    this.object.add(this.points);
    if (opts.trails) {
      this.linePos = new Float32Array(capacity * 6);
      this.lineCol = new Float32Array(capacity * 8);
      const lg = new THREE.BufferGeometry();
      lg.setAttribute('position', new THREE.BufferAttribute(this.linePos, 3).setUsage(THREE.DynamicDrawUsage));
      lg.setAttribute('aRgba', new THREE.BufferAttribute(this.lineCol, 4).setUsage(THREE.DynamicDrawUsage));
      lg.setDrawRange(0, 0);
      this.lineMat = new THREE.ShaderMaterial({
        ...additive,
        vertexShader: `${LOGDEPTH_V}
          attribute vec4 aRgba; varying vec4 vRgba;
          void main() { vRgba = aRgba; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            #include <logdepthbuf_vertex>
          }`,
        fragmentShader: `${LOGDEPTH_F}
          varying vec4 vRgba;
          void main() {
            #include <logdepthbuf_fragment>
            gl_FragColor = vec4(vRgba.rgb * vRgba.a, vRgba.a);
          }`,
      });
      this.lines = new THREE.LineSegments(lg, this.lineMat);
      prepare(this.lines, anchor, `${name}-trails`, 5);
      this.object.add(this.lines);
    } else {
      this.lines = null;
      this.linePos = null;
      this.lineCol = null;
      this.lineMat = null;
    }
    this.object.name = name;
  }

  /** 把前 `count` 顆粒子送上 GPU。含非有限座標的粒子以透明度 0 隱藏。 */
  commit(count: number, trailAlpha = 0.55): number {
    const n = Math.max(0, Math.min(this.capacity, Math.floor(count)));
    this.count = n;
    for (let i = 0; i < n; i += 1) {
      const k = i * 3;
      if (!Number.isFinite(this.position[k]! + this.position[k + 1]! + this.position[k + 2]!)) {
        this.position[k] = 0;
        this.position[k + 1] = 0;
        this.position[k + 2] = 0;
        this.alpha[i] = 0;
      }
    }
    const g = this.points.geometry;
    for (const a of ['position', 'aColor', 'aSize', 'aAlpha']) (g.getAttribute(a) as THREE.BufferAttribute).needsUpdate = true;
    g.setDrawRange(0, n);
    if (this.lines && this.linePos && this.lineCol) {
      for (let i = 0; i < n; i += 1) {
        const k = i * 3;
        const w = i * 6;
        const c = i * 8;
        const ok = Number.isFinite(this.tail[k]! + this.tail[k + 1]! + this.tail[k + 2]!);
        this.linePos[w] = this.position[k]!;
        this.linePos[w + 1] = this.position[k + 1]!;
        this.linePos[w + 2] = this.position[k + 2]!;
        this.linePos[w + 3] = ok ? this.tail[k]! : this.position[k]!;
        this.linePos[w + 4] = ok ? this.tail[k + 1]! : this.position[k + 1]!;
        this.linePos[w + 5] = ok ? this.tail[k + 2]! : this.position[k + 2]!;
        for (let j = 0; j < 2; j += 1) {
          this.lineCol[c + j * 4] = this.color[k]!;
          this.lineCol[c + j * 4 + 1] = this.color[k + 1]!;
          this.lineCol[c + j * 4 + 2] = this.color[k + 2]!;
        }
        this.lineCol[c + 3] = this.alpha[i]! * trailAlpha;
        this.lineCol[c + 7] = 0;
      }
      const lg = this.lines.geometry;
      (lg.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      (lg.getAttribute('aRgba') as THREE.BufferAttribute).needsUpdate = true;
      lg.setDrawRange(0, n * 2);
    }
    return n;
  }

  get drawn(): number {
    return this.count;
  }

  dispose(): void {
    this.object.removeFromParent();
    this.points.geometry.dispose();
    this.pointMat.dispose();
    this.lines?.geometry.dispose();
    this.lineMat?.dispose();
  }
}

const SIZE = new THREE.Vector2();

/**
 * 繞 +X 軸的旋轉曲面（磁層頂、弓形震波、音速臨界面…）：半透明、邊緣較亮（Fresnel），
 * 表面有沿 θ 方向流動的淡條紋表示繞流方向（程序化示意，不是觀測）。
 */
export class RevolvedSurfaceLayer implements LabLayer {
  readonly object: THREE.Mesh;
  private readonly geometry = new THREE.BufferGeometry();
  private readonly material: THREE.ShaderMaterial;
  private readonly pos: Float32Array;

  constructor(anchor: LabAnchor, name: string, private readonly nTheta: number, private readonly nPhi: number, color: readonly [number, number, number], opts: { opacity?: number; rim?: number; flow?: number; order?: number; solid?: boolean } = {}) {
    const verts = (nTheta + 1) * (nPhi + 1);
    this.pos = new Float32Array(verts * 3);
    const uv = new Float32Array(verts * 2);
    const idx: number[] = [];
    for (let i = 0; i <= nTheta; i += 1) {
      for (let j = 0; j <= nPhi; j += 1) {
        const v = i * (nPhi + 1) + j;
        uv[v * 2] = i / nTheta;
        uv[v * 2 + 1] = j / nPhi;
        if (i < nTheta && j < nPhi) idx.push(v, v + nPhi + 1, v + 1, v + 1, v + nPhi + 1, v + nPhi + 2);
      }
    }
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    this.geometry.setIndex(idx);
    this.material = new THREE.ShaderMaterial({
      ...additive,
      // solid：一般混色的不透明罩（例如把日面壓暗成某個波段的合成外觀）；只畫正面
      ...(opts.solid ? { blending: THREE.NormalBlending } : {}),
      defines: opts.solid ? { SOLID: 1 } : {},
      side: opts.solid ? THREE.FrontSide : THREE.DoubleSide,
      uniforms: { uColor: { value: new THREE.Vector3(...color) }, uOpacity: { value: opts.opacity ?? 0.1 }, uRim: { value: opts.rim ?? 0.5 }, uFlow: { value: opts.flow ?? 0 }, uTime: { value: 0 }, uPulse: { value: 0 } },
      vertexShader: `${LOGDEPTH_V}
        varying vec3 vN; varying vec3 vV; varying vec2 vUv;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); vUv = uv;
          gl_Position = projectionMatrix * mv;
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: `${LOGDEPTH_F}
        uniform vec3 uColor; uniform float uOpacity, uRim, uFlow, uTime, uPulse;
        varying vec3 vN; varying vec3 vV; varying vec2 vUv;
        void main() {
          #include <logdepthbuf_fragment>
          float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2);
          float band = 0.5 + 0.5 * sin(vUv.x * 46.0 - uTime * uFlow + sin(vUv.y * 37.7) * 1.3);
          float streak = 0.75 + 0.25 * sin(vUv.y * 6.2832 * 24.0);
          float a = uOpacity * (1.0 + uPulse) + uRim * f;
          a *= mix(1.0, 0.55 + 0.45 * band * streak, step(0.001, uFlow));
          a *= smoothstep(1.0, 0.86, vUv.x);
          #ifdef SOLID
          gl_FragColor = vec4(uColor * (1.0 + uRim * f * 3.0), clamp(uOpacity, 0.0, 1.0));
          #else
          gl_FragColor = vec4(uColor * a, a);
          #endif
        }`,
    });
    this.object = new THREE.Mesh(this.geometry, this.material);
    prepare(this.object, anchor, name, opts.order ?? 4);
    this.object.visible = false;
  }

  /** `radius(θ)`：θ 由 +X 起算；θ 取 0…thetaMax。非有限或非正半徑則隱藏整個曲面。 */
  setProfile(radius: (theta: number) => number, thetaMax: number): boolean {
    let ok = true;
    for (let i = 0; i <= this.nTheta; i += 1) {
      const th = (i / this.nTheta) * thetaMax;
      const r = radius(th);
      if (!(r > 0) || !Number.isFinite(r)) ok = false;
      const x = r * Math.cos(th);
      const rho = r * Math.sin(th);
      for (let j = 0; j <= this.nPhi; j += 1) {
        const ph = (j / this.nPhi) * Math.PI * 2;
        const v = (i * (this.nPhi + 1) + j) * 3;
        this.pos[v] = x;
        this.pos[v + 1] = rho * Math.cos(ph);
        this.pos[v + 2] = rho * Math.sin(ph);
      }
    }
    this.object.visible = ok;
    if (!ok) return false;
    (this.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    this.geometry.computeVertexNormals();
    return true;
  }

  set time(t: number) {
    this.material.uniforms.uTime!.value = t;
  }

  setColor(color: readonly [number, number, number], opacity: number, rim?: number): void {
    (this.material.uniforms.uColor!.value as THREE.Vector3).set(color[0], color[1], color[2]);
    this.material.uniforms.uOpacity!.value = opacity;
    if (rim !== undefined) this.material.uniforms.uRim!.value = rim;
  }

  /** 額外亮度（0–1），例如壓力前緣抵達時的短暫增亮。 */
  set pulse(p: number) {
    this.material.uniforms.uPulse!.value = p;
  }

  dispose(): void {
    this.object.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}

/** 發光線段（磁力線、流線、軌跡）：每頂點 RGBA；可選沿線流動的亮點（`flow` 為弧長參數）。 */
export class GlowLineLayer implements LabLayer {
  readonly object: THREE.LineSegments;
  private geometry = new THREE.BufferGeometry();
  private readonly material: THREE.ShaderMaterial;
  private segments = 0;

  constructor(anchor: LabAnchor, name: string, opts: { order?: number; flowSpeed?: number; flowScale?: number; solid?: boolean } = {}) {
    // solid：一般混色（用於亮背景，例如畫在日面上的線；加色混合在亮面上看不出來）
    this.material = new THREE.ShaderMaterial({
      ...additive,
      ...(opts.solid ? { blending: THREE.NormalBlending } : {}),
      defines: opts.solid ? { SOLID: 1 } : {},
      uniforms: { uTime: { value: 0 }, uFlowSpeed: { value: opts.flowSpeed ?? 0 }, uFlowScale: { value: opts.flowScale ?? 1 }, uGain: { value: 1 } },
      vertexShader: `${LOGDEPTH_V}
        attribute vec4 aRgba; attribute float aFlow; varying vec4 vRgba; varying float vFlow;
        void main() { vRgba = aRgba; vFlow = aFlow; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: `${LOGDEPTH_F}
        uniform float uTime, uFlowSpeed, uFlowScale, uGain; varying vec4 vRgba; varying float vFlow;
        void main() {
          #include <logdepthbuf_fragment>
          float k = 1.0;
          if (uFlowSpeed != 0.0) { float p = fract(vFlow * uFlowScale - uTime * uFlowSpeed); k = 0.45 + 1.6 * exp(-p * 9.0); }
          float a = vRgba.a * k * uGain;
          #ifdef SOLID
          gl_FragColor = vec4(vRgba.rgb, clamp(a, 0.0, 1.0));
          #else
          gl_FragColor = vec4(vRgba.rgb * a, a);
          #endif
        }`,
    });
    this.object = new THREE.LineSegments(this.geometry, this.material);
    prepare(this.object, anchor, name, opts.order ?? 3);
    this.object.visible = false;
  }

  /** positions：xyz（每兩頂點一段）；rgba：每頂點 4 值；flow：每頂點弧長參數（可省略）。資料不合法則清空。 */
  setSegments(data: { positions: Float32Array; rgba: Float32Array; flow?: Float32Array } | null): number {
    // 頂點數不變時就地覆寫（每幀更新的線不必重新配置 GPU 緩衝區）
    const cur = this.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (data && cur && cur.array.length === data.positions.length && data.positions.length >= 6 && data.rgba.length === (data.positions.length / 3) * 4 && data.positions.every(Number.isFinite)) {
      (cur.array as Float32Array).set(data.positions);
      cur.needsUpdate = true;
      const c = this.geometry.getAttribute('aRgba') as THREE.BufferAttribute;
      (c.array as Float32Array).set(data.rgba);
      c.needsUpdate = true;
      if (data.flow && data.flow.length === data.positions.length / 3) {
        const f = this.geometry.getAttribute('aFlow') as THREE.BufferAttribute;
        (f.array as Float32Array).set(data.flow);
        f.needsUpdate = true;
      }
      this.object.visible = this.segments > 0;
      return this.segments;
    }
    this.geometry.dispose();
    this.geometry = new THREE.BufferGeometry();
    this.object.geometry = this.geometry;
    this.segments = 0;
    if (data && data.positions.length >= 6 && data.rgba.length === (data.positions.length / 3) * 4 && data.positions.every(Number.isFinite)) {
      const verts = data.positions.length / 3;
      this.geometry.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
      this.geometry.setAttribute('aRgba', new THREE.BufferAttribute(data.rgba, 4));
      this.geometry.setAttribute('aFlow', new THREE.BufferAttribute(data.flow && data.flow.length === verts ? data.flow : new Float32Array(verts), 1));
      this.segments = Math.floor(verts / 2);
    }
    this.object.visible = this.segments > 0;
    return this.segments;
  }

  /** 以 `base`（與目前線段等長的原始座標）繞 +Z 旋轉 `angle` 後寫回（剛體旋轉的圖樣不必每幀重建幾何）。 */
  rotateZFrom(base: Float32Array, angle: number): void {
    const attr = this.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!attr || attr.array.length !== base.length) return;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const out = attr.array as Float32Array;
    for (let i = 0; i < base.length; i += 3) {
      out[i] = base[i]! * c - base[i + 1]! * s;
      out[i + 1] = base[i]! * s + base[i + 1]! * c;
      out[i + 2] = base[i + 2]!;
    }
    attr.needsUpdate = true;
  }

  set time(t: number) {
    this.material.uniforms.uTime!.value = t;
  }

  set gain(g: number) {
    this.material.uniforms.uGain!.value = g;
  }

  get segmentCount(): number {
    return this.segments;
  }

  dispose(): void {
    this.object.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}

/**
 * 極光幕：沿極光橢圓的垂直帶狀面，著色器產生射線、褶皺與流動（程序化教學示意，不是觀測影像）。
 * 幾何由呼叫端提供：每個頂點的 uv.x 為沿橢圓的位置（0–1）、uv.y 為高度（0 底部、1 頂部）。
 */
export class AuroraLayer implements LabLayer {
  readonly object: THREE.Mesh;
  private geometry = new THREE.BufferGeometry();
  private readonly material: THREE.ShaderMaterial;

  constructor(anchor: LabAnchor, name: string) {
    this.material = new THREE.ShaderMaterial({
      ...additive,
      side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 }, uIntensity: { value: 0 }, uActivity: { value: 0.3 } },
      vertexShader: `${LOGDEPTH_V}
        uniform float uTime, uActivity; varying vec2 vUv; varying float vDay;
        attribute float aDay;
        void main() {
          vUv = uv; vDay = aDay;
          // 褶皺：沿徑向小幅擺動，越高擺幅越大
          vec3 p = position;
          float w = sin(uv.x * 6.2832 * 9.0 + uTime * 0.9) * 0.6 + sin(uv.x * 6.2832 * 23.0 - uTime * 1.7) * 0.4;
          vec3 radial = normalize(vec3(position.x, position.y, 0.0) + vec3(1e-6, 0.0, 0.0));
          p += radial * w * (0.006 + 0.016 * uActivity) * (0.3 + uv.y);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: `${LOGDEPTH_F}
        uniform float uTime, uIntensity, uActivity; varying vec2 vUv; varying float vDay;
        float hash(float n) { return fract(sin(n) * 43758.5453); }
        float noise(float x) { float i = floor(x); float f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(hash(i), hash(i + 1.0), f); }
        void main() {
          #include <logdepthbuf_fragment>
          float x = vUv.x * 6.2832;
          float drift = uTime * (0.25 + 0.9 * uActivity);
          float rays = noise(vUv.x * 420.0 + drift * 3.0) * 0.6 + noise(vUv.x * 130.0 - drift * 1.4) * 0.4;
          float patches = 0.35 + 0.65 * noise(vUv.x * 14.0 + drift * 0.6);
          float lower = smoothstep(0.0, 0.07, vUv.y);
          float upper = exp(-vUv.y * (3.4 - 1.6 * uActivity));
          float curtain = lower * upper * (0.35 + 0.65 * rays) * patches;
          vec3 green = vec3(0.25, 1.0, 0.45); vec3 red = vec3(0.95, 0.18, 0.3); vec3 violet = vec3(0.55, 0.3, 0.95);
          vec3 c = mix(green, red, smoothstep(0.35, 0.95, vUv.y));
          c = mix(c, violet, (1.0 - lower) * 0.6);
          float a = curtain * uIntensity * (0.45 + 0.55 * (1.0 - vDay)) * (0.8 + 0.2 * sin(x * 3.0 + uTime));
          gl_FragColor = vec4(c * a, a);
        }`,
    });
    this.object = new THREE.Mesh(this.geometry, this.material);
    prepare(this.object, anchor, name, 7);
    this.object.visible = false;
  }

  setGeometry(data: { positions: Float32Array; uvs: Float32Array; day: Float32Array; indices: Uint32Array } | null): void {
    this.geometry.dispose();
    this.geometry = new THREE.BufferGeometry();
    this.object.geometry = this.geometry;
    if (!data || data.positions.length < 9 || !data.positions.every(Number.isFinite)) {
      this.object.visible = false;
      return;
    }
    this.geometry.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
    this.geometry.setAttribute('uv', new THREE.BufferAttribute(data.uvs, 2));
    this.geometry.setAttribute('aDay', new THREE.BufferAttribute(data.day, 1));
    this.geometry.setIndex(new THREE.BufferAttribute(data.indices, 1));
    this.object.visible = true;
  }

  set time(t: number) {
    this.material.uniforms.uTime!.value = t;
  }

  /** intensity：整體亮度（0 關閉）；activity：0–1，越高越亮、越高、流動越快。 */
  setState(intensity: number, activity: number): void {
    this.material.uniforms.uIntensity!.value = Math.max(0, intensity);
    this.material.uniforms.uActivity!.value = Math.min(1, Math.max(0, activity));
  }

  dispose(): void {
    this.object.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}

/**
 * 一個實驗的舞台：管理圖層生命週期，並以一個不可見的驅動物件在每次正式繪製前回呼 `onFrame(dt)`。
 * dt 為牆鐘秒（上限 0.1 s，避免分頁切回時跳一大步）；動畫時間由呼叫端的 LabClock 決定（暫停時不前進）。
 */
export class LabStage {
  onFrame: ((dtSeconds: number) => void) | null = null;
  private readonly layers: LabLayer[] = [];
  private readonly driver: THREE.Points;
  private last = -1;
  private disposed = false;
  /** 主畫面的黃色選取光環：實驗進行中會蓋住地球與近地圖層，舞台存在期間淡出，釋放時還原。 */
  private readonly ring: THREE.Sprite | null;
  private readonly ringOpacity: number;

  constructor(private readonly root: THREE.Object3D) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3), 3));
    const m = new THREE.PointsMaterial({ size: 1, colorWrite: false, depthWrite: false, depthTest: false });
    this.driver = new THREE.Points(g, m);
    this.driver.name = 'spacelab-stage-driver';
    this.driver.frustumCulled = false;
    this.driver.renderOrder = -1000;
    this.driver.onBeforeRender = () => {
      const now = performance.now();
      const dt = this.last < 0 ? 0 : Math.min(0.1, Math.max(0, (now - this.last) / 1000));
      this.last = now;
      this.onFrame?.(dt);
    };
    root.add(this.driver);
    let top: THREE.Object3D = root;
    while (top.parent) top = top.parent;
    this.ring = (top.children.find((o) => (o as THREE.Sprite).isSprite && o.renderOrder === 10) as THREE.Sprite | undefined) ?? null;
    this.ringOpacity = this.ring?.material.opacity ?? 1;
    if (this.ring) this.ring.material.opacity = 0;
  }

  add<T extends LabLayer>(layer: T): T {
    if (this.disposed) {
      layer.dispose();
      return layer;
    }
    this.layers.push(layer);
    this.root.add(layer.object);
    return layer;
  }

  get layerCount(): number {
    return this.layers.length;
  }

  dispose(): void {
    if (this.ring && !this.disposed) this.ring.material.opacity = this.ringOpacity;
    if (this.disposed) return;
    this.disposed = true;
    this.onFrame = null;
    for (const l of this.layers) l.dispose();
    this.layers.length = 0;
    this.driver.removeFromParent();
    this.driver.geometry.dispose();
    (this.driver.material as THREE.Material).dispose();
  }
}
