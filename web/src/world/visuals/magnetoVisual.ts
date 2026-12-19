import * as THREE from 'three';
import { icrfToEcliptic } from '../../core/frames';
import { vec3 } from '../../core/vector';
import { eclipticToThreeAxes } from '../../render/renderSpace';

/**
 * 主世界中的地球磁層（Batch E1／H；示意外觀，數值來自事件模型）。
 *
 * - **磁層頂**：Shue et al. (1998) 的形狀 r(θ) = r0 (2 / (1 + cos θ))^α，鼻尖朝向太陽；日下點距離 r0 由呼叫端傳入
 *   （與實驗頁同一套邊界計算）。α 固定取 0.58（典型值）——只有 r0 隨事件改變，磁尾張開程度不隨 Bz 改變。
 * - **磁力線**：中心偶極 r = L cos²λ；靠近磁層頂的部分被平滑壓進磁層頂以內（示意，不是 Tsyganenko 類模型，夜側有示意性的磁尾拉伸（非磁尾模型輸出））。
 *   偶極軸簡化為與地球自轉軸對齊（實際地磁軸與自轉軸約差 9°）。
 * - **極光橢圓**：南北各一圈，隨活動度向低緯擴張、變亮；夜側較亮。形狀與亮度是示意，不是 OVATION 類預報。
 *
 * 位置用該幀的相機相對座標；大小以地球的渲染半徑為單位（展示尺度下地球被放大，磁層跟著放大，與行星際距離不成比例）。
 */
const DEG = Math.PI / 180;
const SHUE_ALPHA = 0.58; // Shue et al. (1998), JGR 103, 17691：Bz≈0、P_dyn≈2 nPa 時的張開係數
const THETA_MAX = 2.25;
const L_SHELLS = [3, 4.5, 6, 8] as const;
const LONGITUDES = 8;
const SEG = 44;
const OVAL_SEG = 128;
/** 超過這個距離（地球半徑）就不畫，避免遠看時一團線條。 */
const FAR_RE = 45;

/** 地球自轉軸（北極方向）在 Three.js 軸向的單位向量。 */
export const EARTH_POLE_THREE = ((): THREE.Vector3 => {
  const t = eclipticToThreeAxes(icrfToEcliptic(vec3(0, 0, 1)));
  return new THREE.Vector3(t.x, t.y, t.z).normalize();
})();
const POLE = EARTH_POLE_THREE;

const shueRadius = (r0: number, cosTheta: number): number => r0 * Math.pow(2 / Math.max(0.05, 1 + cosTheta), SHUE_ALPHA);

const SHELL_VERT = /* glsl */ `
varying vec3 vN;
varying vec3 vV;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;
const SHELL_FRAG = /* glsl */ `
precision highp float;
uniform vec3 uColor;
uniform float uOpacity;
varying vec3 vN;
varying vec3 vV;
varying vec2 vUv;
void main() {
  float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2);
  float tail = 1.0 - smoothstep(0.55, 1.0, vUv.y);
  gl_FragColor = vec4(uColor, uOpacity * tail * (0.04 + 0.96 * fres));
}`;

const OVAL_VERT = /* glsl */ `
varying vec3 vP;
varying vec2 vUv;
void main() {
  vP = position;
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const OVAL_FRAG = /* glsl */ `
precision highp float;
uniform vec3 uSun;
uniform float uAct;
uniform float uTime;
uniform float uOpacity;
varying vec3 vP;
varying vec2 vUv;
float hash(float n) { return fract(sin(n) * 43758.5453); }
void main() {
  float night = smoothstep(-0.35, 0.35, -dot(normalize(vP), uSun));
  float edge = smoothstep(0.0, 0.3, vUv.y) * (1.0 - smoothstep(0.7, 1.0, vUv.y));
  float a = vUv.x * 180.0;
  float rays = 0.65 + 0.35 * mix(hash(floor(a)), hash(floor(a) + 1.0), fract(a)) * (0.6 + 0.4 * sin(uTime * 1.7 + a * 0.6));
  float b = (0.12 + 0.88 * uAct) * (0.45 + 0.55 * night) * edge * rays;
  vec3 col = mix(vec3(0.25, 1.0, 0.5), vec3(0.75, 0.35, 0.9), smoothstep(0.6, 1.0, vUv.y) * uAct * 0.6);
  gl_FragColor = vec4(col, b * uOpacity);
}`;

/**
 * 夜側磁力線的拉伸倍率（示意）：離地 3 R_E 以內為 0，往外平滑增加；
 * 日下點距離 r0 越小（磁層被壓得越扁）倍率越大。回傳「背日分量額外增加的比例」。
 */
export function tailStretch(rRe: number, standoffRe: number): number {
  const w = Math.min(1, Math.max(0, (rRe - 3) / 5));
  const smooth = w * w * (3 - 2 * w);
  const drive = Math.min(1, Math.max(0, (10.9 - standoffRe) / 4.4));
  return smooth * (0.7 + 0.7 * drive);
}

export class MagnetoVisual {
  private readonly group = new THREE.Group();
  /** 鼻尖朝向太陽的磁層頂。 */
  private readonly shell: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** 以自轉軸為 +Y 的座標：磁力線與極光橢圓。 */
  private readonly axial = new THREE.Group();
  private readonly lines: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  private readonly ovals: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly base: Float32Array;
  private lastR0 = 0;
  private lastSunY = 9;
  private lastColat = 0;
  private readonly sunDir = new THREE.Vector3();
  private readonly xm = new THREE.Vector3();
  private readonly zm = new THREE.Vector3();
  private readonly basis = new THREE.Matrix4();
  private readonly from = new THREE.Vector3(1, 0, 0);

  constructor(private readonly scene: THREE.Scene) {
    // 磁層頂（r0 = 1 的單位曲面，以縮放套用 r0）
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const NT = 40;
    const NP = 48;
    for (let i = 0; i <= NT; i += 1) {
      const th = (i / NT) * THETA_MAX;
      const r = shueRadius(1, Math.cos(th));
      for (let j = 0; j <= NP; j += 1) {
        const ph = (j / NP) * Math.PI * 2;
        pos.push(r * Math.cos(th), r * Math.sin(th) * Math.cos(ph), r * Math.sin(th) * Math.sin(ph));
        uv.push(j / NP, i / NT);
      }
    }
    for (let i = 0; i < NT; i += 1) for (let j = 0; j < NP; j += 1) {
      const a = i * (NP + 1) + j;
      idx.push(a, a + NP + 1, a + 1, a + 1, a + NP + 1, a + NP + 2);
    }
    const shellGeo = new THREE.BufferGeometry();
    shellGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    shellGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    shellGeo.setIndex(idx);
    shellGeo.computeVertexNormals();
    this.shell = new THREE.Mesh(shellGeo, new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(0x6fc3ff) }, uOpacity: { value: 0 } },
      vertexShader: SHELL_VERT, fragmentShader: SHELL_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    }));

    // 偶極磁力線（軸向座標：+Y 為自轉軸；尚未壓縮的原始位置存在 base）
    const lp: number[] = [];
    for (const L of L_SHELLS) {
      const lamMax = Math.acos(Math.sqrt(1.02 / L));
      for (let k = 0; k < LONGITUDES; k += 1) {
        const ph = (k / LONGITUDES) * Math.PI * 2;
        const at = (s: number): [number, number, number] => {
          const lam = -lamMax + (2 * lamMax * s) / SEG;
          const r = L * Math.cos(lam) ** 2;
          return [r * Math.cos(lam) * Math.cos(ph), r * Math.sin(lam), r * Math.cos(lam) * Math.sin(ph)];
        };
        for (let s = 0; s < SEG; s += 1) lp.push(...at(s), ...at(s + 1));
      }
    }
    this.base = new Float32Array(lp);
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(lp), 3));
    this.lines = new THREE.LineSegments(lineGeo, new THREE.LineBasicMaterial({ color: 0x8fd0ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));

    const ovalGeo = new THREE.BufferGeometry();
    ovalGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((OVAL_SEG + 1) * 4 * 3), 3));
    const ouv: number[] = [];
    const oidx: number[] = [];
    for (let h = 0; h < 2; h += 1) for (let j = 0; j <= OVAL_SEG; j += 1) {
      ouv.push(j / OVAL_SEG, 0, j / OVAL_SEG, 1);
      if (j < OVAL_SEG) {
        const a = h * (OVAL_SEG + 1) * 2 + j * 2;
        oidx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
      }
    }
    ovalGeo.setAttribute('uv', new THREE.Float32BufferAttribute(ouv, 2));
    ovalGeo.setIndex(oidx);
    this.ovals = new THREE.Mesh(ovalGeo, new THREE.ShaderMaterial({
      uniforms: { uSun: { value: new THREE.Vector3(1, 0, 0) }, uAct: { value: 0 }, uTime: { value: 0 }, uOpacity: { value: 0 } },
      vertexShader: OVAL_VERT, fragmentShader: OVAL_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    }));

    for (const m of [this.shell, this.lines, this.ovals]) {
      m.frustumCulled = false;
      m.renderOrder = 4;
    }
    this.axial.add(this.lines, this.ovals);
    this.group.name = 'world-magnetosphere';
    this.group.visible = false;
    this.group.add(this.shell, this.axial);
    scene.add(this.group);
  }

  get visible(): boolean {
    return this.group.visible;
  }

  hide(): void {
    this.group.visible = false;
  }

  /** 把偶極磁力線平滑地壓進磁層頂以內（sun：軸向座標中的太陽方向）。 */
  private squash(r0: number, sun: THREE.Vector3): void {
    const out = this.lines.geometry.getAttribute('position') as THREE.BufferAttribute;
    const a = out.array as Float32Array;
    const b = this.base;
    for (let i = 0; i < b.length; i += 3) {
      const x = b[i]!;
      const y = b[i + 1]!;
      const z = b[i + 2]!;
      const r = Math.hypot(x, y, z);
      const lim = 0.93 * shueRadius(r0, (x * sun.x + y * sun.y + z * sun.z) / r);
      const k = 1 / Math.pow(1 + Math.pow(r / lim, 6), 1 / 6);
      // 夜側磁尾拉伸（示意）：背向太陽的分量依離地距離放大，近地（< 3 R_E）幾乎不變；
      // 日下點越內縮（太陽風越強）拉得越長。倍率為教學示意，不是磁尾模型（如 Tsyganenko）的輸出。
      const c = (x * sun.x + y * sun.y + z * sun.z) * k;
      const t = c < 0 ? -c * tailStretch(r, r0) : 0;
      a[i] = x * k - sun.x * t;
      a[i + 1] = y * k - sun.y * t;
      a[i + 2] = z * k - sun.z * t;
    }
    out.needsUpdate = true;
  }

  private setOval(colatDeg: number, halfDeg: number): void {
    const p = this.ovals.geometry.getAttribute('position') as THREE.BufferAttribute;
    const a = p.array as Float32Array;
    let w = 0;
    for (let h = 0; h < 2; h += 1) {
      const sgn = h === 0 ? 1 : -1;
      for (let j = 0; j <= OVAL_SEG; j += 1) {
        const ph = (j / OVAL_SEG) * Math.PI * 2;
        // 內緣（靠極）在地表上方 1.02，外緣略高：一條貼著高層大氣的光帶
        for (const [c, r] of [[colatDeg - halfDeg, 1.02], [colatDeg + halfDeg, 1.035]] as const) {
          const s = Math.sin(c * DEG);
          a[w] = r * s * Math.cos(ph);
          a[w + 1] = sgn * r * Math.cos(c * DEG);
          a[w + 2] = r * s * Math.sin(ph);
          w += 3;
        }
      }
    }
    p.needsUpdate = true;
  }

  /**
   * @param earth／sun 相機相對的渲染位置
   * @param radiusUnits 地球的渲染半徑（場景單位）
   * @param standoffRe 磁層頂日下點距離（R_E）
   * @param activity 極光活動度 0–1
   */
  update(earth: { x: number; y: number; z: number }, sun: { x: number; y: number; z: number }, radiusUnits: number, standoffRe: number, activity: number, timeS: number): void {
    const distRe = Math.hypot(earth.x, earth.y, earth.z) / radiusUnits;
    const fade = 1 - Math.min(1, Math.max(0, (distRe - FAR_RE * 0.5) / (FAR_RE * 0.5)));
    this.sunDir.set(sun.x - earth.x, sun.y - earth.y, sun.z - earth.z);
    const d = this.sunDir.length();
    if (!(fade > 0) || !(d > 0) || !(radiusUnits > 0) || !(standoffRe > 1)) return this.hide();
    this.sunDir.multiplyScalar(1 / d);
    this.group.visible = true;
    this.group.position.set(earth.x, earth.y, earth.z);
    this.group.scale.setScalar(radiusUnits);

    this.shell.quaternion.setFromUnitVectors(this.from, this.sunDir);
    this.shell.scale.setScalar(standoffRe);
    this.shell.material.uniforms['uOpacity']!.value = 0.5 * fade;

    // 軸向座標：+Y＝自轉軸，+X＝太陽方向在赤道面上的投影
    this.xm.copy(this.sunDir).addScaledVector(POLE, -this.sunDir.dot(POLE)).normalize();
    this.zm.crossVectors(this.xm, POLE);
    this.basis.makeBasis(this.xm, POLE, this.zm);
    this.axial.quaternion.setFromRotationMatrix(this.basis);
    const sunY = this.sunDir.dot(POLE);
    const local = new THREE.Vector3(Math.sqrt(Math.max(0, 1 - sunY * sunY)), sunY, 0);
    if (Math.abs(standoffRe - this.lastR0) > 0.02 || Math.abs(sunY - this.lastSunY) > 0.005) {
      this.lastR0 = standoffRe;
      this.lastSunY = sunY;
      this.squash(standoffRe, local);
    }
    this.lines.material.opacity = 0.3 * fade;

    const act = Math.min(1, Math.max(0, activity));
    const colat = 18 + 9 * act;
    if (Math.abs(colat - this.lastColat) > 0.1) {
      this.lastColat = colat;
      this.setOval(colat, 2 + 3 * act);
    }
    const u = this.ovals.material.uniforms;
    (u['uSun']!.value as THREE.Vector3).copy(local);
    u['uAct']!.value = act;
    u['uTime']!.value = timeS;
    u['uOpacity']!.value = fade;
  }

  dispose(): void {
    this.scene.remove(this.group);
    this.shell.geometry.dispose();
    this.shell.material.dispose();
    this.lines.geometry.dispose();
    this.lines.material.dispose();
    this.ovals.geometry.dispose();
    this.ovals.material.dispose();
  }
}
