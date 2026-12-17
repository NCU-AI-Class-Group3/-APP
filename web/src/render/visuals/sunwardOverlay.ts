import * as THREE from 'three';

/**
 * 以天體為中心、+X 指向太陽的線段疊加圖層（動態載入；例如地球磁層的概念示意）。
 *
 * 局部座標：+X 朝太陽、+Z 朝黃道北（對 X 正交化）、+Y 完成右手系；單位＝天體半徑。
 * 不繼承天體自轉：掛在場景根節點，每次繪製前由 `onBeforeRender` 以天體與太陽的渲染座標直接重算 matrixWorld
 * （場景採相機相對座標，位置每幀都會變）。資料由呼叫端計算後傳入，本圖層不做科學計算。
 */
export class SunwardOverlay {
  readonly object: THREE.LineSegments;
  private geometry = new THREE.BufferGeometry();
  private readonly material = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false });
  private disposed = false;
  private segments = 0;

  constructor(body: THREE.Object3D, bodyMesh: THREE.Object3D, sun: THREE.Object3D, name: string) {
    const obj = new THREE.LineSegments(this.geometry, this.material);
    obj.name = name;
    obj.frustumCulled = false;
    obj.matrixAutoUpdate = false;
    obj.matrixWorldAutoUpdate = false;
    obj.visible = false;
    obj.renderOrder = 3;
    const x = new THREE.Vector3();
    const y = new THREE.Vector3();
    const z = new THREE.Vector3();
    obj.onBeforeRender = () => {
      sunwardBasis(body.position, sun.position, x, y, z);
      const s = bodyMesh.scale.x;
      obj.matrixWorld.makeBasis(x.multiplyScalar(s), y.multiplyScalar(s), z.multiplyScalar(s)).setPosition(body.position);
    };
    this.object = obj;
    (body.parent ?? body).add(obj);
  }

  /** 取代線段（xyz 連續排列，每兩個頂點一段）；null 清空。回傳實際繪製的線段數。 */
  setSegments(data: { positions: Float32Array; colors: Float32Array } | null): number {
    if (this.disposed) return 0;
    this.geometry.dispose();
    this.geometry = new THREE.BufferGeometry();
    this.object.geometry = this.geometry;
    this.segments = 0;
    if (data && data.positions.length >= 6 && data.positions.length === data.colors.length && data.positions.every(Number.isFinite)) {
      this.geometry.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
      this.geometry.setAttribute('color', new THREE.BufferAttribute(data.colors, 3));
      this.segments = Math.floor(data.positions.length / 6);
    }
    this.object.visible = this.segments > 0;
    return this.segments;
  }

  get segmentCount(): number {
    return this.segments;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.object.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}

/**
 * 由天體與太陽位置求正交基底：x 朝太陽、z 為黃道北（three 的 +Y）對 x 正交化、y = z × x。
 * 太陽與天體重合或 x 與北極平行等退化情形退回固定軸，不產生 NaN。
 */
export function sunwardBasis(body: THREE.Vector3, sun: THREE.Vector3, x: THREE.Vector3, y: THREE.Vector3, z: THREE.Vector3): void {
  x.subVectors(sun, body);
  if (!(x.lengthSq() > 0) || !Number.isFinite(x.lengthSq())) x.set(1, 0, 0);
  x.normalize();
  z.set(0, 1, 0).addScaledVector(x, -x.y);
  if (z.lengthSq() < 1e-12) z.set(0, 0, 1).addScaledVector(x, -x.z);
  z.normalize();
  y.crossVectors(z, x);
}
