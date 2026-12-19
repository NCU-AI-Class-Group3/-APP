import * as THREE from 'three';

/**
 * 太陽磁力線圖層（P1D-3）。只負責畫：折線由科學層（`science/sun/fieldLine`）計算、經 App 轉成 Float32 後傳入。
 *
 * 這是**磁力線幾何**（理想化勢場：全域偶極＋活動區雙極），與日冕電漿發光（P1C 大氣）是不同物理量，
 * 兩者各自獨立開關；本圖層不是觀測磁圖，也不是 PFSS／MHD 結果。
 *
 * 消費端契約（P1D）：
 * - `polarity` 可為 0（＝科學層的 `footPolarity: null`，極性未定義）→ 以中性灰繪製，不猜測極性。
 * - 頂點數 < 2 的線（零長度、無效軌跡）一律略過，不產生退化線段。
 * - `truncated`＝抵達計算域外界（科學層分類 `open`）：只代表數值域截斷，**不**代表真實開放磁力線；以較低亮度繪製。
 * - 含非有限座標的線整條略過。
 */
export interface FieldLineBatch {
  /** 所有線的頂點（物件座標 Y 向上、單位 R☉），xyz 連續排列。 */
  readonly positions: Float32Array;
  /** 每條線在 `positions` 的起始頂點索引。 */
  readonly lineStarts: Uint32Array;
  /** 每條線的頂點數。 */
  readonly lineCounts: Uint32Array;
  /** 足點極性：+1 朝外、−1 朝內、0 未定義（null）。 */
  readonly polarity: Int8Array;
  /** 1＝計算域截斷。 */
  readonly truncated: Uint8Array;
}

export interface FieldLineStats {
  readonly linesDrawn: number;
  readonly linesSkipped: number;
  readonly segments: number;
}

const COLOR_OUT = new THREE.Color(1.0, 0.42, 0.18);
const COLOR_IN = new THREE.Color(0.25, 0.62, 1.0);
const COLOR_NULL = new THREE.Color(0.62, 0.62, 0.62);

/** 把批次資料轉成 LineSegments 的頂點／顏色陣列（純函式，可測試）。 */
export function buildFieldLineSegments(batch: FieldLineBatch): { positions: Float32Array; colors: Float32Array; stats: FieldLineStats } {
  const n = Math.min(batch.lineStarts.length, batch.lineCounts.length);
  const totalVerts = batch.positions.length / 3;
  let segs = 0;
  const ok: boolean[] = [];
  for (let i = 0; i < n; i += 1) {
    const start = batch.lineStarts[i]!;
    const count = batch.lineCounts[i]!;
    let valid = count >= 2 && start + count <= totalVerts;
    for (let k = start * 3; valid && k < (start + count) * 3; k += 1) if (!Number.isFinite(batch.positions[k]!)) valid = false;
    ok.push(valid);
    if (valid) segs += count - 1;
  }
  const positions = new Float32Array(segs * 6);
  const colors = new Float32Array(segs * 6);
  let w = 0;
  let drawn = 0;
  for (let i = 0; i < n; i += 1) {
    if (!ok[i]) continue;
    drawn += 1;
    const start = batch.lineStarts[i]!;
    const count = batch.lineCounts[i]!;
    const pol = batch.polarity[i] ?? 0;
    const base = pol > 0 ? COLOR_OUT : pol < 0 ? COLOR_IN : COLOR_NULL;
    const gain = batch.truncated[i] ? 0.45 : 1;
    for (let j = 0; j < count - 1; j += 1) {
      const a = (start + j) * 3;
      // 沿線由足點向外略為變暗，讓足點連接處可辨
      const fa = gain * (1 - 0.5 * (j / (count - 1)));
      const fb = gain * (1 - 0.5 * ((j + 1) / (count - 1)));
      for (let c = 0; c < 6; c += 1) positions[w + c] = batch.positions[a + c]!;
      colors[w] = base.r * fa;
      colors[w + 1] = base.g * fa;
      colors[w + 2] = base.b * fa;
      colors[w + 3] = base.r * fb;
      colors[w + 4] = base.g * fb;
      colors[w + 5] = base.b * fb;
      w += 6;
    }
  }
  return { positions, colors, stats: { linesDrawn: drawn, linesSkipped: n - drawn, segments: segs } };
}

export class SunFieldLines {
  readonly object: THREE.LineSegments;
  private geometry: THREE.BufferGeometry;
  private readonly material: THREE.LineBasicMaterial;
  private disposed = false;
  private lastStats: FieldLineStats = { linesDrawn: 0, linesSkipped: 0, segments: 0 };

  constructor() {
    this.geometry = new THREE.BufferGeometry();
    this.material = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false });
    this.object = new THREE.LineSegments(this.geometry, this.material);
    this.object.name = 'sun-field-lines';
    this.object.frustumCulled = false;
    this.object.visible = false;
    this.object.renderOrder = 3;
  }

  /** 取代目前的線；傳 null 清空並釋放 GPU 緩衝。 */
  setBatch(batch: FieldLineBatch | null): FieldLineStats {
    if (this.disposed) return this.lastStats;
    this.geometry.dispose();
    this.geometry = new THREE.BufferGeometry();
    this.object.geometry = this.geometry;
    if (!batch) {
      this.object.visible = false;
      this.lastStats = { linesDrawn: 0, linesSkipped: 0, segments: 0 };
      return this.lastStats;
    }
    const built = buildFieldLineSegments(batch);
    this.geometry.setAttribute('position', new THREE.BufferAttribute(built.positions, 3));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(built.colors, 3));
    this.object.visible = built.stats.segments > 0;
    this.lastStats = built.stats;
    return this.lastStats;
  }

  stats(): FieldLineStats {
    return this.lastStats;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.object.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}
