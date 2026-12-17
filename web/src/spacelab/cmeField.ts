import { physics } from '../science';

/**
 * CME 前緣 3D 概念圖層資料（純函式）：以太陽為頂點的圓錐，前緣為半徑 r 的球冠線框。
 * 座標：+X 由太陽指向地球、+Z 黃道北、單位 R☉；傳播方向在黃道面上，與日地連線夾 `directionDeg`
 * （正值＝由北方看逆時針＝由地球看的日面西側，與 Parker 螺旋足點經度同向）。
 *
 * 限制：真實 CME 不是剛性圓錐，前緣會變形、偏轉並與太陽風交互作用；本圖只表示
 * 「Drag-Based Model 給出的前緣距離」與「固定半角」的幾何關係。
 */
export interface CmeSceneParams {
  readonly distanceRsun: number;
  readonly halfWidthDeg: number;
  readonly directionDeg: number;
}

export interface CmeSceneData {
  readonly positions: Float32Array;
  readonly colors: Float32Array;
  readonly segments: number;
}

const DEG = Math.PI / 180;
const C_FRONT: readonly [number, number, number] = [1.0, 0.42, 0.18];
const C_EDGE: readonly [number, number, number] = [0.6, 0.28, 0.16];

/** 地球（位於 +X 軸）是否落在圓錐內。 */
export function earthInsideCone(halfWidthDeg: number, directionDeg: number): boolean {
  physics.requireFinite(halfWidthDeg, 'halfWidthDeg', 1, 90);
  physics.requireFinite(directionDeg, 'directionDeg', -180, 180);
  return Math.abs(directionDeg) <= halfWidthDeg;
}

export function buildCmeScene(p: CmeSceneParams): CmeSceneData {
  physics.requireFinite(p.distanceRsun, 'distanceRsun', 1, 1e5);
  physics.requireFinite(p.halfWidthDeg, 'halfWidthDeg', 1, 90);
  physics.requireFinite(p.directionDeg, 'directionDeg', -180, 180);
  const r = p.distanceRsun;
  const dir = p.directionDeg * DEG;
  // 圓錐軸 a 與其垂直基底（b 在黃道面內、c 朝北）
  const a: [number, number, number] = [Math.cos(dir), Math.sin(dir), 0];
  const b: [number, number, number] = [-Math.sin(dir), Math.cos(dir), 0];
  const c: [number, number, number] = [0, 0, 1];
  const pt = (theta: number, phi: number, radius: number): [number, number, number] => {
    const ct = Math.cos(theta);
    const st = Math.sin(theta);
    const cp = Math.cos(phi);
    const sp = Math.sin(phi);
    return [radius * (ct * a[0] + st * (cp * b[0] + sp * c[0])), radius * (ct * a[1] + st * (cp * b[1] + sp * c[1])), radius * (ct * a[2] + st * (cp * b[2] + sp * c[2]))];
  };
  const pos: number[] = [];
  const col: number[] = [];
  const seg = (u: readonly number[], v: readonly number[], k: readonly [number, number, number]): void => {
    pos.push(u[0]!, u[1]!, u[2]!, v[0]!, v[1]!, v[2]!);
    col.push(k[0], k[1], k[2], k[0], k[1], k[2]);
  };
  const half = p.halfWidthDeg * DEG;
  const rings = Math.max(2, Math.ceil(p.halfWidthDeg / 10));
  const N = 48;
  // 前緣球冠：等 θ 圓環
  for (let i = 1; i <= rings; i += 1) {
    const theta = (half * i) / rings;
    for (let m = 0; m < N; m += 1) seg(pt(theta, (m * 2 * Math.PI) / N, r), pt(theta, ((m + 1) * 2 * Math.PI) / N, r), C_FRONT);
  }
  // 前緣球冠：子午弧
  const M = 12;
  for (let m = 0; m < M; m += 1) {
    const phi = (m * 2 * Math.PI) / M;
    for (let i = 0; i < rings * 2; i += 1) seg(pt((half * i) / (rings * 2), phi, r), pt((half * (i + 1)) / (rings * 2), phi, r), C_FRONT);
  }
  // 圓錐側邊（由日面到前緣）
  for (let m = 0; m < M; m += 1) seg(pt(half, (m * 2 * Math.PI) / M, 1), pt(half, (m * 2 * Math.PI) / M, r), C_EDGE);
  return { positions: new Float32Array(pos), colors: new Float32Array(col), segments: pos.length / 6 };
}
