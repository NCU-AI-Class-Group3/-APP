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
/** 纏繞與浮現段的長度（動畫秒）；之後是爆發段（慢動作示意，時間不按比例）。 */
export const SUN_BUILD_S = 40;
export const SUN_ERUPT_S = 7;
export const SUN_DURATION_S = SUN_BUILD_S + SUN_ERUPT_S;
export const PROMINENCE_START_DAY = 150;
export const PROMINENCE_CAPACITY = 520;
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

  /** 磁環 li 上弧長參數 u（0–1）處的位置（含浮現高度與較差自轉落後）。 */
  sample(li: number, u: number, days: number, out: Float32Array, o: number): void {
    const l = this.loops[li]!;
    this.place(l, Math.min(l.count - 1, Math.max(0, Math.round(u * (l.count - 1)))), emergence(days), days, out, o);
  }

  /** 南半球活動區中最高的幾條磁環（日珥懸掛處）；依環頂高度由高到低。 */
  tallestSouthLoops(count: number): number[] {
    const tops = this.loops.map((l, i) => {
      let m = 0;
      for (let k = 0; k < l.count; k += 1) m = Math.max(m, Math.hypot(l.points[k * 3]!, l.points[k * 3 + 1]!, l.points[k * 3 + 2]!));
      return { i, m, south: l.latDeg < 0 };
    });
    return tops.filter((t) => t.south).sort((a, b) => b.m - a.m).slice(0, count).map((t) => t.i);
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

/**
 * 日珥（概念示意）：較冷、較密的電漿懸在磁環頂部；質量隨時間累積，部分沿磁環兩腳滑落（日冕雨）。
 * 爆發（erupt 0→1）時整團向外拋出並變淡。粒子位置沿既有勢場磁環取樣；累積速率、滑落與拋出都不是模型。
 */
export class Prominence {
  private readonly loops: number[];
  private readonly u0: Float32Array;
  private readonly phase: Float32Array;
  private readonly rain: Float32Array;
  constructor(private readonly flow: LoopFlow, seed: number) {
    this.loops = flow.tallestSouthLoops(4);
    const rand = seededRandom(seed ^ 0x3c6ef372);
    this.u0 = new Float32Array(PROMINENCE_CAPACITY);
    this.phase = new Float32Array(PROMINENCE_CAPACITY);
    this.rain = new Float32Array(PROMINENCE_CAPACITY);
    for (let i = 0; i < PROMINENCE_CAPACITY; i += 1) {
      this.u0[i] = 0.5 + (rand() + rand() - 1) * 0.16; // 集中在環頂
      this.phase[i] = rand();
      this.rain[i] = rand() < 0.16 ? (rand() < 0.5 ? -1 : 1) : 0;
    }
  }

  /** 日珥質量（0–1）：從 PROMINENCE_START_DAY 起逐漸累積。 */
  static mass(days: number): number {
    const u = Math.min(1, Math.max(0, (days - PROMINENCE_START_DAY) / 70));
    return u * u * (3 - 2 * u);
  }

  /** 爆發方向（單位向量）：最高磁環的環頂方向；沒有磁環時回傳 +X。 */
  axis(days: number): [number, number, number] {
    if (this.loops.length === 0) return [1, 0, 0];
    const p = new Float32Array(3);
    this.flow.sample(this.loops[0]!, 0.5, Math.max(days, EMERGE_END_DAY), p, 0);
    const n = Math.hypot(p[0]!, p[1]!, p[2]!);
    return [p[0]! / n, p[1]! / n, p[2]! / n];
  }

  write(tS: number, days: number, erupt: number, out: ParticleBuffers, offset = 0): number {
    if (this.loops.length === 0) return 0;
    const n = Math.round(PROMINENCE_CAPACITY * Prominence.mass(days) * (erupt >= 1 ? 0 : 1));
    const lift = 1 + 5 * erupt * erupt;
    for (let i = 0; i < n; i += 1) {
      const k = offset + i;
      const w = k * 3;
      const li = this.loops[i % this.loops.length]!;
      let u = this.u0[i]! + 0.02 * Math.sin(tS * 0.9 + this.phase[i]! * 6.283);
      if (this.rain[i] !== 0 && erupt <= 0) u = 0.5 + this.rain[i]! * 0.5 * ((tS * 0.07 + this.phase[i]!) % 1); // 日冕雨：沿磁環滑向足點
      this.flow.sample(li, u, days, out.position, w);
      this.flow.sample(li, u - 0.03 * (this.rain[i] || 1), days, out.tail, w);
      for (let a = 0; a < 3; a += 1) {
        out.position[w + a] = out.position[w + a]! * lift;
        out.tail[w + a] = out.tail[w + a]! * (lift - 0.04 * erupt);
      }
      out.color[w] = 1.5;
      out.color[w + 1] = 0.25;
      out.color[w + 2] = 0.45;
      out.size[k] = 0.02;
      out.alpha[k] = 0.85 * (1 - erupt);
    }
    return n;
  }
}

/** 爆發段的 CME 前緣距離（R☉，示意）：前 12% 只有閃焰；之後向外加速。 */
export function eruptionFront(erupt: number): number | null {
  if (!(erupt > 0.12)) return null;
  return 1.05 + 7.5 * ((Math.min(1, erupt) - 0.12) / 0.88) ** 1.5;
}

/** 閃焰亮度（0–1，示意光變）：快速上升、較慢衰減。 */
export function eruptionFlare(erupt: number): number {
  if (!(erupt > 0)) return 0;
  return erupt < 0.1 ? erupt / 0.1 : Math.exp(-(erupt - 0.1) / 0.22);
}

/** 把以 +X 為軸寫入的粒子（位置與拖尾）轉到以 `axis` 為軸。 */
export function rotateToAxis(out: ParticleBuffers, count: number, axis: readonly [number, number, number]): void {
  const [ax, ay, az] = axis;
  // 與 axis 垂直的兩個單位向量
  const ref = Math.abs(az) < 0.9 ? [0, 0, 1] : [0, 1, 0];
  let bx = ay * ref[2]! - az * ref[1]!;
  let by = az * ref[0]! - ax * ref[2]!;
  let bz = ax * ref[1]! - ay * ref[0]!;
  const bn = Math.hypot(bx, by, bz);
  bx /= bn;
  by /= bn;
  bz /= bn;
  const cx = ay * bz - az * by;
  const cy = az * bx - ax * bz;
  const cz = ax * by - ay * bx;
  for (const buf of [out.position, out.tail]) {
    for (let i = 0; i < count; i += 1) {
      const w = i * 3;
      const x = buf[w]!;
      const y = buf[w + 1]!;
      const z = buf[w + 2]!;
      buf[w] = x * ax + y * bx + z * cx;
      buf[w + 1] = x * ay + y * by + z * cy;
      buf[w + 2] = x * az + y * bz + z * cz;
    }
  }
}

export const SPOT_POINTS_PER_FOOT = 16;
export const SPOT_DECAY_START_DAY = 185;

/**
 * 黑子演化（概念示意）：磁環兩端的足點就是黑子所在。隨磁束浮現，黑子由小變大、兩極性分開；
 * 之後「後隨」黑子先碎裂衰減、「領先」黑子維持較久（觀測上常見的不對稱）。
 * 面積成長與衰減的時間表是教學設定，不是模型輸出；與日面貼圖上的黑子無對應關係。
 */
export class SpotField {
  private readonly jitter: Float32Array;
  private readonly feet: { loop: number; u: 0 | 1 }[] = [];
  private readonly leading: boolean[] = [];
  constructor(private readonly flow: LoopFlow, seed: number) {
    const tmp = new Float32Array(6);
    flow.loops.forEach((_, li) => {
      flow.sample(li, 0, EMERGE_END_DAY, tmp, 0);
      flow.sample(li, 1, EMERGE_END_DAY, tmp, 3);
      // 自轉方向為 +經度：經度較大的一端是「領先」黑子
      const cross = tmp[0]! * tmp[4]! - tmp[1]! * tmp[3]!;
      this.feet.push({ loop: li, u: 0 }, { loop: li, u: 1 });
      this.leading.push(cross < 0, cross >= 0);
    });
    const rand = seededRandom(seed ^ 0x7f4a7c15);
    const n = this.feet.length * SPOT_POINTS_PER_FOOT;
    this.jitter = new Float32Array(n * 3);
    for (let i = 0; i < n; i += 1) {
      const rr = Math.sqrt(rand());
      const ph = rand() * Math.PI * 2;
      this.jitter[i * 3] = rr * Math.cos(ph);
      this.jitter[i * 3 + 1] = rr * Math.sin(ph);
      this.jitter[i * 3 + 2] = rr;
    }
  }

  get capacity(): number {
    return Math.max(1, this.feet.length * SPOT_POINTS_PER_FOOT);
  }

  /** 相對面積（0–1）：隨浮現成長；衰減期後隨黑子降到 25%、領先黑子降到 80%。 */
  static area(days: number, leading: boolean): number {
    const u = Math.min(1, Math.max(0, (days - SPOT_DECAY_START_DAY) / 55));
    const decay = u * u * (3 - 2 * u);
    return emergence(days) * (1 - (leading ? 0.2 : 0.75) * decay);
  }

  write(days: number, out: ParticleBuffers): number {
    let k = 0;
    const p = new Float32Array(3);
    this.feet.forEach((f, fi) => {
      const area = SpotField.area(days, this.leading[fi]!);
      if (area <= 0.01) return;
      this.flow.sample(f.loop, f.u, days, p, 0);
      const pn = Math.hypot(p[0]!, p[1]!, p[2]!);
      const nx = p[0]! / pn;
      const ny = p[1]! / pn;
      const nz = p[2]! / pn;
      // 切平面基底（東向、北向）
      const en = Math.hypot(nx, ny) || 1;
      const ex = -ny / en;
      const ey = nx / en;
      const qx = -nz * ey;
      const qy = nz * ex;
      const qz = nx * ey - ny * ex;
      const radius = 0.05 * Math.sqrt(area);
      for (let j = 0; j < SPOT_POINTS_PER_FOOT; j += 1) {
        const ji = (fi * SPOT_POINTS_PER_FOOT + j) * 3;
        const a = this.jitter[ji]! * radius;
        const b = this.jitter[ji + 1]! * radius;
        const w = k * 3;
        const x = nx + ex * a + qx * b;
        const y = ny + ey * a + qy * b;
        const z = nz + qz * b;
        const s = 1.0035 / Math.hypot(x, y, z);
        out.position[w] = x * s;
        out.position[w + 1] = y * s;
        out.position[w + 2] = z * s;
        out.tail.set(out.position.subarray(w, w + 3), w);
        const umbra = this.jitter[ji + 2]! < 0.55;
        out.color[w] = umbra ? 0.05 : 0.33;
        out.color[w + 1] = umbra ? 0.025 : 0.15;
        out.color[w + 2] = umbra ? 0.01 : 0.05;
        out.size[k] = (umbra ? 0.042 : 0.05) * Math.sqrt(area);
        out.alpha[k] = umbra ? 0.95 : 0.6;
        k += 1;
      }
    });
    return k;
  }
}

