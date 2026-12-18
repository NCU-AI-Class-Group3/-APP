import { createMagneticModel, joyTiltDeg, leadingPolarity, shearLagDeg, traceFromFootpoint, type BipoleSpec } from '../../science';
import { seededRandom } from './labClock';
import type { ParticleBuffers } from './windSim';

/**
 * 太陽磁場動態實驗（D3）的純函式部分（不 import three）。座標：太陽本體系，z＝自轉軸，單位 R☉，
 * 並且**隨赤道一起轉**（赤道上的點不動，高緯的點向後落後）。
 *
 * 1. 較差自轉把磁力線纏繞起來（Ω 效應的概念圖像）：一開始沿經線的磁力線「凍結」在電漿上，各緯度依
 *    Snodgrass & Ulrich (1990) 的自轉率前進，經線被拉成螺旋。真實太陽還有擴散、對流與磁浮現，
 *    纏繞不會無限累積——這裡只呈現「剪切」這一項。
 * 2. 纏緊後的磁束浮出表面形成活動區雙極（概念敘事）：雙極的極性（Hale）與傾角（Joy）取自既有模型，
 *    磁力線由既有勢場模型追蹤；沿磁環流動的電漿是示意（流速、方向未建模）。
 */
export const SUN_DAYS_PER_S = 6;
export const SUN_DURATION_S = 40;
export const EMERGE_START_DAY = 70;
export const EMERGE_END_DAY = 150;
const DEG = Math.PI / 180;

export const lagTurns = (latDeg: number, days: number): number => shearLagDeg(latDeg, days) / 360;

export function emergence(days: number): number {
  const u = Math.min(1, Math.max(0, (days - EMERGE_START_DAY) / (EMERGE_END_DAY - EMERGE_START_DAY)));
  return u * u * (3 - 2 * u);
}

export interface LineBatch {
  readonly positions: Float32Array;
  readonly rgba: Float32Array;
  readonly flow: Float32Array;
}

/** 被較差自轉剪切的經線（每條是一條「凍結」的磁力線）。顏色由深藍（沿經線）轉深紅（被拉向東西方向）。 */
export function windingSegments(days: number, meridians = 12, steps = 96, radius = 1.012, strands = 1): LineBatch {
  if (!Number.isFinite(days) || days < 0) throw new RangeError('days 需為非負有限值');
  const n = meridians * steps * strands;
  const positions = new Float32Array(n * 6);
  const rgba = new Float32Array(n * 8);
  const flow = new Float32Array(n * 2);
  const point = (lon0: number, latDeg: number, out: Float32Array, o: number): number => {
    const lag = shearLagDeg(latDeg, days);
    const lon = (lon0 - lag) * DEG;
    const c = Math.cos(latDeg * DEG);
    out[o] = radius * c * Math.cos(lon);
    out[o + 1] = radius * c * Math.sin(lon);
    out[o + 2] = radius * Math.sin(latDeg * DEG);
    return lag;
  };
  let k = 0;
  for (let m = 0; m < meridians; m += 1) {
    for (let st = 0; st < strands; st += 1) {
    // 多股並排（各差 0.3°）只是把線畫粗，不代表多條磁力線
    const lon0 = (m / meridians) * 360 + (st - (strands - 1) / 2) * 0.3;
    for (let i = 0; i < steps; i += 1) {
      const a = -78 + (156 * i) / steps;
      const b = -78 + (156 * (i + 1)) / steps;
      const lagA = point(lon0, a, positions, k * 6);
      const lagB = point(lon0, b, positions, k * 6 + 3);
      // 這一小段被拉向東西方向的程度：經度差（乘 cos 緯度）相對緯度差
      const mid = (a + b) / 2;
      const twist = Math.min(1, (Math.abs(lagB - lagA) * Math.cos(mid * DEG)) / (b - a) / 6);
      for (let v = 0; v < 2; v += 1) {
        const w = k * 8 + v * 4;
        // 畫在明亮的日面上，用深色才看得清楚：深藍（沿經線）→ 深紅（被拉向東西方向）
        rgba[w] = 0.04 + 0.7 * twist;
        rgba[w + 1] = 0.12 - 0.08 * twist;
        rgba[w + 2] = 0.55 - 0.45 * twist;
        rgba[w + 3] = 0.85;
      }
      flow[k * 2] = i / steps;
      flow[k * 2 + 1] = (i + 1) / steps;
      k += 1;
    }
    }
  }
  return { positions, rgba, flow };
}

export const LOOP_PARTICLES_PER_LINE = 14;

interface Loop {
  readonly points: Float32Array; // xyz…（本體系）
  readonly count: number;
  readonly latDeg: number;
}

/** 活動區磁環與沿磁環流動的電漿（示意）。 */
export class LoopFlow {
  readonly loops: readonly Loop[];
  readonly bipoles: readonly BipoleSpec[];
  private readonly phase: Float32Array;
  private readonly speed: Float32Array;

  constructor(readonly latitudeDeg: number, readonly cycleNumber: number, seed: number) {
    if (!Number.isFinite(latitudeDeg) || latitudeDeg < 5 || latitudeDeg > 40) throw new RangeError('latitudeDeg 需在 5–40');
    const mk = (lat: number, lon: number): BipoleSpec => ({ latDeg: lat, lonDeg: lon, separationDeg: 22, tiltDeg: joyTiltDeg(lat), leadingPolarity: leadingPolarity(lat, cycleNumber), peakRadialField: 1 });
    this.bipoles = [mk(latitudeDeg, 18), mk(-latitudeDeg, 8)];
    const model = createMagneticModel(null, this.bipoles);
    const loops: Loop[] = [];
    for (const b of this.bipoles) {
      for (const dLat of [-5, -1.8, 1.8, 5]) {
        for (const dLon of [6, 9, 12.5]) {
          const line = traceFromFootpoint(model, b.latDeg + dLat, b.lonDeg + dLon, { stepRsun: 0.004, maxSteps: 4000, outerRadiusRsun: 2.5 });
          if (line.classification !== 'closed' || line.points.length < 12) continue;
          const pts = new Float32Array(line.points.length * 3);
          line.points.forEach((p, i) => pts.set([p.x, p.y, p.z], i * 3));
          loops.push({ points: pts, count: line.points.length, latDeg: b.latDeg });
        }
      }
    }
    this.loops = loops;
    const rand = seededRandom(seed ^ 0x51ed270b);
    const n = loops.length * LOOP_PARTICLES_PER_LINE;
    this.phase = new Float32Array(n);
    this.speed = new Float32Array(n);
    for (let i = 0; i < n; i += 1) {
      this.phase[i] = rand();
      this.speed[i] = 0.1 + 0.08 * rand();
    }
  }

  get capacity(): number {
    return Math.max(1, this.loops.length * LOOP_PARTICLES_PER_LINE);
  }

  /** 把磁環上的點依浮現程度 e（0–1）縮放高度，並隨所在緯度的較差自轉落後量轉動。 */
  private place(loop: Loop, idx: number, e: number, days: number, out: Float32Array, o: number): void {
    const x = loop.points[idx * 3]!;
    const y = loop.points[idx * 3 + 1]!;
    const z = loop.points[idx * 3 + 2]!;
    const r = Math.hypot(x, y, z);
    const s = (1.004 + (r - 1) * e) / r;
    const a = -shearLagDeg(loop.latDeg, days) * DEG;
    const c = Math.cos(a);
    const sn = Math.sin(a);
    out[o] = (x * c - y * sn) * s;
    out[o + 1] = (x * sn + y * c) * s;
    out[o + 2] = z * s;
  }

  segments(days: number): LineBatch {
    const e = emergence(days);
    let total = 0;
    for (const l of this.loops) total += l.count - 1;
    if (e <= 0) total = 0;
    const positions = new Float32Array(total * 6);
    const rgba = new Float32Array(total * 8);
    const flow = new Float32Array(total * 2);
    let k = 0;
    if (e > 0) {
      for (const l of this.loops) {
        for (let i = 0; i < l.count - 1; i += 1) {
          this.place(l, i, e, days, positions, k * 6);
          this.place(l, i + 1, e, days, positions, k * 6 + 3);
          for (let v = 0; v < 2; v += 1) rgba.set([0.1, 0.85, 0.7, 0.95 * e], k * 8 + v * 4);
          flow[k * 2] = i / l.count;
          flow[k * 2 + 1] = (i + 1) / l.count;
          k += 1;
        }
      }
    }
    return { positions, rgba, flow };
  }

  /** 沿磁環流動的電漿團（示意）。回傳寫入的粒子數。 */
  write(tS: number, days: number, out: ParticleBuffers): number {
    const e = emergence(days);
    if (e <= 0.02) return 0;
    let k = 0;
    this.loops.forEach((l, li) => {
      for (let j = 0; j < LOOP_PARTICLES_PER_LINE; j += 1) {
        const id = li * LOOP_PARTICLES_PER_LINE + j;
        const u = (tS * this.speed[id]! + this.phase[id]!) % 1;
        const f = u * (l.count - 1);
        const i = Math.min(l.count - 2, Math.floor(f));
        this.place(l, i + 1, e, days, out.position, k * 3);
        this.place(l, Math.max(0, i - 2), e, days, out.tail, k * 3);
        // 環頂較熱較亮（示意）
        const top = Math.sin(u * Math.PI);
        out.color[k * 3] = 1.3 + 0.5 * top;
        out.color[k * 3 + 1] = 0.75 + 0.6 * top;
        out.color[k * 3 + 2] = 0.3 + 0.7 * top;
        out.size[k] = 0.012 + 0.012 * top;
        out.alpha[k] = e * (0.45 + 0.55 * top);
        k += 1;
      }
    });
    return k;
  }
}
