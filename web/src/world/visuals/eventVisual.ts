import * as THREE from 'three';

/**
 * 主世界中的 CME 前緣（Batch E1／H；示意外觀）。
 *
 * 一片以太陽為球心、朝向地球的球冠：半徑＝前緣日心距離（依 DBM），張角＝事件的半張角。
 * 位置由呼叫端以「已扣除 floating origin 的相機相對座標」傳入（太陽與地球的渲染位置），本檔不接觸絕對座標。
 * 外觀是示意（半透明殼層＋較亮的前緣鞘層），不代表真實的密度或亮度分布；展示尺度下距離已被壓縮。
 */
const VERT = /* glsl */ `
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

const FRAG = /* glsl */ `
precision highp float;
uniform vec3 uColor;
uniform float uOpacity;
uniform float uTime;
varying vec3 vN;
varying vec3 vV;
varying vec2 vUv;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  // 邊緣（掠射角）較亮：薄殼沿視線的厚度較大
  float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.6);
  // uv.y：球冠頂點為 1、邊界為 0；邊界淡出，避免硬邊
  float rim = smoothstep(0.0, 0.18, vUv.y);
  float n = noise(vec2(vUv.x * 28.0, vUv.y * 9.0 - uTime * 0.05)) * 0.5 + noise(vec2(vUv.x * 61.0 + 3.0, vUv.y * 21.0)) * 0.5;
  // 正對視線時幾乎透明（不把整個畫面染色），掠射處與緯向紋理顯出殼層的曲面
  float bands = smoothstep(0.86, 1.0, sin(vUv.y * 75.0 + n * 2.5) * 0.5 + 0.5);
  float a = uOpacity * rim * (0.05 + 0.95 * fres + 0.10 * bands) * (0.5 + 0.5 * n);
  gl_FragColor = vec4(uColor * (0.6 + 0.8 * fres), a);
}`;

export class EventVisual {
  private readonly group = new THREE.Group();
  private readonly front: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly sheath: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** 來源活動區：日面上朝向地球的一小塊亮斑（示意；閃焰時增亮）。 */
  private readonly source: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private geoHalfDeg = 0;
  private readonly yAxis = new THREE.Vector3(0, 1, 0);
  private readonly dir = new THREE.Vector3();

  constructor(private readonly scene: THREE.Scene) {
    const mat = (color: number): THREE.ShaderMaterial =>
      new THREE.ShaderMaterial({
        uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: 0 }, uTime: { value: 0 } },
        vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      });
    this.front = new THREE.Mesh(new THREE.BufferGeometry(), mat(0xffb35c));
    this.sheath = new THREE.Mesh(new THREE.BufferGeometry(), mat(0xff6a3d));
    for (const m of [this.front, this.sheath]) {
      m.frustumCulled = false;
      m.renderOrder = 5;
    }
    this.source = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 6, 0, Math.PI * 2, 0, (5 * Math.PI) / 180), new THREE.MeshBasicMaterial({ color: 0xfff0b8, transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.source.name = 'world-cme-source';
    this.source.frustumCulled = false;
    this.source.renderOrder = 5;
    this.source.visible = false;
    scene.add(this.source);
    this.group.name = 'world-cme-front';
    this.group.visible = false;
    this.group.add(this.front, this.sheath);
    scene.add(this.group);
  }

  private setHalfAngle(halfDeg: number): void {
    if (halfDeg === this.geoHalfDeg) return;
    this.geoHalfDeg = halfDeg;
    const geo = new THREE.SphereGeometry(1, 72, 24, 0, Math.PI * 2, 0, (halfDeg * Math.PI) / 180);
    this.front.geometry.dispose();
    this.front.geometry = geo;
    this.sheath.geometry = geo;
  }

  get visible(): boolean {
    return this.group.visible;
  }

  hide(): void {
    this.group.visible = false;
    this.source.visible = false;
  }

  /** 來源活動區的位置與亮度（flare：0–1 的閃焰光變）；事件存在期間一直顯示，方便回到同一處。 */
  updateSource(sun: { x: number; y: number; z: number }, earth: { x: number; y: number; z: number }, sunRadiusUnits: number, flare: number, dirOverride?: { x: number; y: number; z: number } | null): void {
    // 有指定來源活動區時，亮斑畫在該活動區此刻的位置（跟著太陽自轉）；否則畫在日面上朝向地球的那一點
    if (dirOverride) this.dir.set(dirOverride.x, dirOverride.y, dirOverride.z);
    else this.dir.set(earth.x - sun.x, earth.y - sun.y, earth.z - sun.z);
    if (!(this.dir.lengthSq() > 0) || !(sunRadiusUnits > 0)) {
      this.source.visible = false;
      return;
    }
    this.dir.normalize();
    this.source.visible = true;
    this.source.position.set(sun.x, sun.y, sun.z);
    this.source.quaternion.setFromUnitVectors(this.yAxis, this.dir);
    this.source.scale.setScalar(sunRadiusUnits * 1.006);
    this.source.material.opacity = 0.28 + 0.72 * Math.min(1, Math.max(0, flare));
  }

  /**
   * @param sun  太陽的渲染位置（相機相對）
   * @param earth 地球的渲染位置（相機相對）
   * @param fraction 前緣日心距離／日地距離（0–1.3）
   */
  update(sun: { x: number; y: number; z: number }, earth: { x: number; y: number; z: number }, fraction: number, halfWidthDeg: number, timeS: number): void {
    this.dir.set(earth.x - sun.x, earth.y - sun.y, earth.z - sun.z);
    const d = this.dir.length();
    if (!(d > 0) || !(fraction > 0)) return this.hide();
    this.dir.multiplyScalar(1 / d);
    this.setHalfAngle(halfWidthDeg);
    // 通過地球後逐漸淡出（1.0 → 1.3 倍日地距離）
    const fade = fraction <= 1 ? 1 : Math.max(0, 1 - (fraction - 1) / 0.3);
    if (fade <= 0) return this.hide();
    this.group.visible = true;
    this.group.position.set(sun.x, sun.y, sun.z);
    this.group.quaternion.setFromUnitVectors(this.yAxis, this.dir);
    const r = fraction * d;
    this.front.scale.setScalar(r);
    this.sheath.scale.setScalar(r * 0.93);
    this.front.material.uniforms['uOpacity']!.value = 0.34 * fade;
    this.sheath.material.uniforms['uOpacity']!.value = 0.16 * fade;
    this.front.material.uniforms['uTime']!.value = timeS;
    this.sheath.material.uniforms['uTime']!.value = timeS * 0.7 + 11;
  }

  dispose(): void {
    this.scene.remove(this.group);
    this.scene.remove(this.source);
    this.source.geometry.dispose();
    this.source.material.dispose();
    this.front.geometry.dispose();
    this.front.material.dispose();
    this.sheath.material.dispose();
  }
}
