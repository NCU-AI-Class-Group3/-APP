import { interior } from '../../science';
import { seededRandom } from './labClock';
import type { ParticleBuffers } from './windSim';

/**
 * 太陽內部剖面動畫（D3）的純函式部分（不 import three）。座標：+X 為被切開保留的半球方向，單位 R☉。
 *
 * 三種能量傳輸方式用三種「運動方式」呈現（概念示意，時間未按比例）：
 * - 核心（r < 0.25，教學分區）：核融合產能，以閃爍表示；越靠中心越密集。
 * - 輻射層（到 0.713 R☉）：光子不斷被吸收再放出，方向隨機，只有極緩慢的淨向外移動——以帶少量向外偏移的隨機行走表示。
 * - 對流層（0.713–1 R☉）：熱電漿上升、冷卻後下沉，以循環的對流胞表示（上升＝亮、下沉＝暗）。
 * - 光球之外：光子直線飛離。
 * 分區半徑取自既有 `science/sun/interior`；粒子路徑是程序化示意，不是輻射傳輸或對流模擬。
 */
export const R_CORE = interior.CORE_OUTER_R.value;
export const R_CZ = interior.CONVECTION_ZONE_BASE_R.value;
export const INTERIOR_CAPACITY = 5200;
const N_CORE = 520;
const N_WALK = 1300;
const N_CELL = 96;
const PER_CELL = 28;
const N_ESCAPE = INTERIOR_CAPACITY - N_CORE - N_WALK - N_CELL * PER_CELL;
const WALK_NODES = 56;
const TAU = Math.PI * 2;

export interface InteriorShow {
  readonly core: boolean;
  readonly radiative: boolean;
  readonly convective: boolean;
  readonly escape: boolean;
}

function halfDir(rand: () => number, minX: number): [number, number, number] {
  // 均勻取保留半球（x ≥ minX）上的方向
  const x = minX + (1 - minX) * rand();
  const s = Math.sqrt(Math.max(0, 1 - x * x));
  const a = rand() * TAU;
  return [x, s * Math.cos(a), s * Math.sin(a)];
}

export class InteriorSim {
  private readonly core: Float32Array; // xyz, omega, phase
  private readonly walk: Float32Array; // 每個行走者 WALK_NODES 個節點
  private readonly walkRate: Float32Array;
  private readonly walkPhase: Float32Array;
  private readonly cell: Float32Array; // dir(3) + tangent(3) + phase
  private readonly esc: Float32Array; // dir(3) + phase

  constructor(seed: number) {
    const rand = seededRandom(seed ^ 0x2545f491);
    this.core = new Float32Array(N_CORE * 5);
    for (let i = 0; i < N_CORE; i += 1) {
      const r = R_CORE * 0.92 * rand() ** 0.9; // 往中心集中（r² 體積權重之外再加強）
      const z = 2 * rand() - 1;
      const s = Math.sqrt(1 - z * z);
      const a = rand() * TAU;
      this.core.set([r * s * Math.cos(a), r * s * Math.sin(a), r * z, 1.5 + 3 * rand(), rand() * TAU], i * 5);
    }
    this.walk = new Float32Array(N_WALK * WALK_NODES * 3);
    this.walkRate = new Float32Array(N_WALK);
    this.walkPhase = new Float32Array(N_WALK);
    for (let i = 0; i < N_WALK; i += 1) {
      const d = halfDir(rand, 0.02);
      const r0 = R_CORE + 0.01 + 0.04 * rand();
      let x = d[0] * r0;
      let y = d[1] * r0;
      let z = d[2] * r0;
      for (let k = 0; k < WALK_NODES; k += 1) {
        this.walk.set([x, y, z], (i * WALK_NODES + k) * 3);
        const r = Math.hypot(x, y, z);
        if (r >= R_CZ) continue; // 抵達對流層底部後停在那裡（交給對流）
        // 隨機方向的一步＋很小的向外偏移
        const sz = 2 * rand() - 1;
        const ss = Math.sqrt(1 - sz * sz);
        const sa = rand() * TAU;
        const step = 0.034;
        const bias = 0.0092;
        x += step * ss * Math.cos(sa) + (bias * x) / r;
        y += step * ss * Math.sin(sa) + (bias * y) / r;
        z += step * sz + (bias * z) / r;
        if (x < 0.005) x = 0.01 - x; // 留在保留的半球
        const rn = Math.hypot(x, y, z);
        const lim = rn < R_CORE ? R_CORE / rn : rn > R_CZ ? R_CZ / rn : 1;
        x *= lim;
        y *= lim;
        z *= lim;
      }
      this.walkRate[i] = 1 / (22 + 14 * rand());
      this.walkPhase[i] = rand();
    }
    this.cell = new Float32Array(N_CELL * 7);
    for (let c = 0; c < N_CELL; c += 1) {
      const d = halfDir(rand, 0.04);
      // 切向：與 d 垂直的任意單位向量
      const ax = Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0];
      let tx = d[1] * ax[2]! - d[2] * ax[1]!;
      let ty = d[2] * ax[0]! - d[0] * ax[2]!;
      let tz = d[0] * ax[1]! - d[1] * ax[0]!;
      const tn = Math.hypot(tx, ty, tz);
      tx /= tn;
      ty /= tn;
      tz /= tn;
      this.cell.set([d[0], d[1], d[2], tx, ty, tz, rand()], c * 7);
    }
    this.esc = new Float32Array(N_ESCAPE * 4);
    for (let i = 0; i < N_ESCAPE; i += 1) this.esc.set([...halfDir(rand, 0.02), rand()], i * 4);
  }

  /** 行走者 i 在時間 tS 的位置（供測試檢查範圍）。 */
  walker(i: number, tS: number, out: Float32Array, o: number, tail?: Float32Array): void {
    const s = (tS * this.walkRate[i]! + this.walkPhase[i]!) % 1;
    const f = s * (WALK_NODES - 1);
    const k = Math.min(WALK_NODES - 2, Math.floor(f));
    const u = f - k;
    const b = (i * WALK_NODES + k) * 3;
    for (let a = 0; a < 3; a += 1) {
      out[o + a] = this.walk[b + a]! + (this.walk[b + 3 + a]! - this.walk[b + a]!) * u;
      if (tail) tail[o + a] = this.walk[b + a]!;
    }
  }

  write(tS: number, show: InteriorShow, out: ParticleBuffers): number {
    let k = 0;
    if (show.core) {
      for (let i = 0; i < N_CORE; i += 1) {
        const w = k * 3;
        out.position.set(this.core.subarray(i * 5, i * 5 + 3), w);
        out.tail.set(this.core.subarray(i * 5, i * 5 + 3), w);
        const flash = Math.max(0, Math.sin(tS * this.core[i * 5 + 3]! + this.core[i * 5 + 4]!)) ** 10;
        out.color[w] = 1.5;
        out.color[w + 1] = 1.45;
        out.color[w + 2] = 1.3;
        out.size[k] = 0.012 + 0.03 * flash;
        out.alpha[k] = 0.12 + 0.88 * flash;
        k += 1;
      }
    }
    if (show.radiative) {
      for (let i = 0; i < N_WALK; i += 1) {
        const w = k * 3;
        this.walker(i, tS, out.position, w, out.tail);
        const r = Math.hypot(out.position[w]!, out.position[w + 1]!, out.position[w + 2]!);
        const u = Math.min(1, Math.max(0, (r - R_CORE) / (R_CZ - R_CORE)));
        // 內側偏藍白（高能）→ 外側偏黃（示意：能量逐步被分攤成較多、較低能的光子）
        out.color[w] = 0.75 + 0.6 * u;
        out.color[w + 1] = 0.8 + 0.3 * u;
        out.color[w + 2] = 1.4 - 0.9 * u;
        out.size[k] = 0.011;
        out.alpha[k] = 0.85;
        k += 1;
      }
    }
    if (show.convective) {
      const mid = (R_CZ + 1) / 2;
      const amp = (1 - R_CZ) / 2 - 0.012;
      for (let c = 0; c < N_CELL; c += 1) {
        const o = c * 7;
        for (let j = 0; j < PER_CELL; j += 1) {
          const w = k * 3;
          const at = (ph: number, dst: Float32Array): number => {
            const lat = 0.075 * Math.sin(ph);
            const r = mid - amp * Math.cos(ph);
            const x = this.cell[o]! + this.cell[o + 3]! * lat;
            const y = this.cell[o + 1]! + this.cell[o + 4]! * lat;
            const z = this.cell[o + 2]! + this.cell[o + 5]! * lat;
            const n = r / Math.hypot(x, y, z);
            dst[w] = Math.max(0.004, x * n);
            dst[w + 1] = y * n;
            dst[w + 2] = z * n;
            return Math.sin(ph); // > 0：上升
          };
          const ph = TAU * (tS / 6 + j / PER_CELL + this.cell[o + 6]!);
          const rising = at(ph, out.position);
          at(ph - 0.22, out.tail);
          const h = 0.5 + 0.5 * rising;
          out.color[w] = 0.8 + 0.8 * h;
          out.color[w + 1] = 0.28 + 0.9 * h;
          out.color[w + 2] = 0.08 + 0.45 * h * h;
          out.size[k] = 0.013 + 0.008 * h;
          out.alpha[k] = 0.4 + 0.6 * h;
          k += 1;
        }
      }
    }
    if (show.escape) {
      for (let i = 0; i < N_ESCAPE; i += 1) {
        const w = k * 3;
        const u = (tS * 0.45 + this.esc[i * 4 + 3]!) % 1;
        const r = 1.01 + 0.75 * u;
        for (let a = 0; a < 3; a += 1) {
          out.position[w + a] = this.esc[i * 4 + a]! * r;
          out.tail[w + a] = this.esc[i * 4 + a]! * Math.max(1.0, r - 0.09);
        }
        out.color[w] = 1.5;
        out.color[w + 1] = 1.3;
        out.color[w + 2] = 0.7;
        out.size[k] = 0.01;
        out.alpha[k] = 0.9 * (1 - u);
        k += 1;
      }
    }
    return k;
  }
}

/** 剖面（x＝0 平面）上的圓：分區邊界與探針。 */
export function ringSegments(rings: readonly { r: number; rgba: readonly [number, number, number, number] }[], steps = 120): { positions: Float32Array; rgba: Float32Array; flow: Float32Array } {
  const positions = new Float32Array(rings.length * steps * 6);
  const rgba = new Float32Array(rings.length * steps * 8);
  const flow = new Float32Array(rings.length * steps * 2);
  let k = 0;
  for (const ring of rings) {
    if (!Number.isFinite(ring.r) || ring.r <= 0) throw new RangeError('ring.r 需為正的有限值');
    for (let i = 0; i < steps; i += 1) {
      const a = (i / steps) * TAU;
      const b = ((i + 1) / steps) * TAU;
      positions.set([0, ring.r * Math.cos(a), ring.r * Math.sin(a), 0, ring.r * Math.cos(b), ring.r * Math.sin(b)], k * 6);
      rgba.set([...ring.rgba, ...ring.rgba], k * 8);
      flow.set([i / steps, (i + 1) / steps], k * 2);
      k += 1;
    }
  }
  return { positions, rgba, flow };
}
