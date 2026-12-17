/**
 * 磁力線 RK4 積分器（P1D-2）。純資料輸出（折線 `Vec3[]`，SUN_BODY、單位 R☉），不依賴渲染。
 *
 * 方法：沿弧長 s 積分單位切向場 dx/ds = ±B̂(x)（古典四階 Runge–Kutta，固定步長 h＝`stepRsun`）。
 * 弧長參數化使步長有明確幾何意義（R☉），誤差與場強尺度無關。
 *
 * 終止條件（`TerminationReason`），每一種都會在折線末端精確落在邊界（見下）或當前點：
 * - `surface`：場線回到光球（r ≤ `surfaceRadiusRsun`）；以二分法求步內與球面的交點，末點 r=surface（誤差 ≲ 1e-12 R☉）。
 *   「離開過表面」之後才判定，避免起點在表面時誤判。
 * - `outside`：離開計算域（r > `outerRadiusRsun`）；同樣二分求末點落在外球面。
 * - `zeroField`：任一 RK4 階段 |B| < `minFieldNorm`（零場／中性點附近，切向不定義）；末點為上一個接受的點。
 * - `nonFinite`：場或位置出現 NaN／Infinity（例如種子位於偶極源上）；末點為上一個接受的點。
 * - `maxSteps`：達步數上限；折線為截斷結果，分類為 `incomplete`。
 *
 * 分類（`FieldLine.classification`）：兩端皆回到表面（或錨定於表面的足點）→ `closed`；
 * 任一端離開計算域且另一端為表面／離開 → `open`；其餘 → `incomplete`。
 * 注意：`closed` 表示「兩端都落在光球」，不是「幾何上自我閉合的迴圈」（磁力線不會自閉合）。
 */
import { vec3, type Vec3 } from '../../core/vector';
import { addScaled, dot, isFiniteVec } from '../vec';
import { latLonToVec } from './frames';
import { fieldAt, type MagneticModel } from './magnetic';

export type TerminationReason = 'surface' | 'outside' | 'zeroField' | 'nonFinite' | 'maxSteps';
export type FieldLineClass = 'closed' | 'open' | 'incomplete';

export interface TraceOptions {
  /** 固定步長（R☉）。預設 0.01。 */
  readonly stepRsun?: number;
  readonly maxSteps?: number;
  /** 計算域外邊界半徑（R☉）。預設 30。 */
  readonly outerRadiusRsun?: number;
  readonly surfaceRadiusRsun?: number;
  /** |B| 低於此值視為零場（單位 B0）。預設 1e-12。 */
  readonly minFieldNorm?: number;
}

interface ResolvedOptions {
  stepRsun: number;
  maxSteps: number;
  outerRadiusRsun: number;
  surfaceRadiusRsun: number;
  minFieldNorm: number;
}

export function resolveTraceOptions(o: TraceOptions = {}): ResolvedOptions {
  const r = {
    stepRsun: o.stepRsun ?? 0.01,
    maxSteps: o.maxSteps ?? 20000,
    outerRadiusRsun: o.outerRadiusRsun ?? 30,
    surfaceRadiusRsun: o.surfaceRadiusRsun ?? 1,
    minFieldNorm: o.minFieldNorm ?? 1e-12,
  };
  if (!(r.stepRsun > 0) || !Number.isFinite(r.stepRsun)) throw new RangeError('stepRsun 需為正的有限值');
  if (!Number.isInteger(r.maxSteps) || r.maxSteps < 1) throw new RangeError('maxSteps 需為 ≥1 的整數');
  if (!(r.surfaceRadiusRsun > 0) || !(r.outerRadiusRsun > r.surfaceRadiusRsun) || !Number.isFinite(r.outerRadiusRsun)) {
    throw new RangeError('需滿足 0 < surfaceRadiusRsun < outerRadiusRsun（有限）');
  }
  if (!(r.minFieldNorm > 0)) throw new RangeError('minFieldNorm 需 > 0');
  return r;
}

export interface OneWayTrace {
  /** 含起點。 */
  readonly points: readonly Vec3[];
  readonly reason: TerminationReason;
  readonly steps: number;
  readonly lengthRsun: number;
}

export interface FieldLine {
  /** 由 tail 端到 head 端（沿 +B 方向排序；footpoint 追蹤時為「由足點向外」，見 `footPolarity`）。 */
  readonly points: readonly Vec3[];
  readonly tailEnd: TerminationReason | 'anchor';
  readonly headEnd: TerminationReason | 'anchor';
  readonly classification: FieldLineClass;
  readonly lengthRsun: number;
  readonly steps: number;
}

type Stage = { ok: true; t: Vec3 } | { ok: false; reason: 'zeroField' | 'nonFinite' };

function unitTangent(model: MagneticModel, p: Vec3, dir: 1 | -1, minNorm: number): Stage {
  if (!isFiniteVec(p)) return { ok: false, reason: 'nonFinite' };
  const b = fieldAt(model, p);
  if (!isFiniteVec(b)) return { ok: false, reason: 'nonFinite' };
  const n = Math.hypot(b.x, b.y, b.z);
  if (!Number.isFinite(n)) return { ok: false, reason: 'nonFinite' };
  if (n < minNorm) return { ok: false, reason: 'zeroField' };
  return { ok: true, t: vec3((b.x / n) * dir, (b.y / n) * dir, (b.z / n) * dir) };
}

type StepResult = { ok: true; p: Vec3 } | { ok: false; reason: 'zeroField' | 'nonFinite' };

/** 一步古典 RK4（弧長 s）。 */
function rk4Step(model: MagneticModel, x: Vec3, dir: 1 | -1, s: number, minNorm: number): StepResult {
  const k1 = unitTangent(model, x, dir, minNorm);
  if (!k1.ok) return k1;
  const k2 = unitTangent(model, addScaled(x, k1.t, s / 2), dir, minNorm);
  if (!k2.ok) return k2;
  const k3 = unitTangent(model, addScaled(x, k2.t, s / 2), dir, minNorm);
  if (!k3.ok) return k3;
  const k4 = unitTangent(model, addScaled(x, k3.t, s), dir, minNorm);
  if (!k4.ok) return k4;
  const p = vec3(
    x.x + (s / 6) * (k1.t.x + 2 * k2.t.x + 2 * k3.t.x + k4.t.x),
    x.y + (s / 6) * (k1.t.y + 2 * k2.t.y + 2 * k3.t.y + k4.t.y),
    x.z + (s / 6) * (k1.t.z + 2 * k2.t.z + 2 * k3.t.z + k4.t.z),
  );
  return isFiniteVec(p) ? { ok: true, p } : { ok: false, reason: 'nonFinite' };
}

const radius = (p: Vec3): number => Math.hypot(p.x, p.y, p.z);

/** 在 (0, h] 內二分求使 r(step(s)) 越過 `target` 的步長，回傳越界瞬間的點與該步長。 */
function bisectCrossing(
  model: MagneticModel, x: Vec3, dir: 1 | -1, h: number, target: number, goingOut: boolean, minNorm: number,
): { p: Vec3; s: number } {
  let lo = 0;
  let hi = h;
  let best: { p: Vec3; s: number } | null = null;
  for (let i = 0; i < 60; i++) {
    const mid = 0.5 * (lo + hi);
    const res = rk4Step(model, x, dir, mid, minNorm);
    const crossed = res.ok ? (goingOut ? radius(res.p) > target : radius(res.p) < target) : true;
    if (crossed) {
      hi = mid;
      if (res.ok) best = { p: res.p, s: mid };
    } else lo = mid;
  }
  if (best) return best;
  const last = rk4Step(model, x, dir, hi, minNorm);
  return last.ok ? { p: last.p, s: hi } : { p: x, s: 0 };
}

/** 自 `start` 沿 dir（+1＝順 B、−1＝逆 B）單向積分。 */
export function traceOneWay(model: MagneticModel, start: Vec3, dir: 1 | -1, options?: TraceOptions): OneWayTrace {
  const o = resolveTraceOptions(options);
  const points: Vec3[] = [start];
  if (!isFiniteVec(start)) return { points, reason: 'nonFinite', steps: 0, lengthRsun: 0 };
  let x = start;
  let length = 0;
  let hasLeft = radius(x) > o.surfaceRadiusRsun + 1e-9;
  for (let i = 0; i < o.maxSteps; i++) {
    const res = rk4Step(model, x, dir, o.stepRsun, o.minFieldNorm);
    if (!res.ok) return { points, reason: res.reason, steps: i, lengthRsun: length };
    const r1 = radius(res.p);
    if (r1 > o.outerRadiusRsun) {
      const c = bisectCrossing(model, x, dir, o.stepRsun, o.outerRadiusRsun, true, o.minFieldNorm);
      points.push(c.p);
      return { points, reason: 'outside', steps: i + 1, lengthRsun: length + c.s };
    }
    if (r1 < o.surfaceRadiusRsun) {
      if (!hasLeft) {
        // 起點在表面且第一步即向內：退化（場線沿表面或向內），不求交點。
        points.push(res.p);
        return { points, reason: 'surface', steps: i + 1, lengthRsun: length + o.stepRsun };
      }
      const c = bisectCrossing(model, x, dir, o.stepRsun, o.surfaceRadiusRsun, false, o.minFieldNorm);
      points.push(c.p);
      return { points, reason: 'surface', steps: i + 1, lengthRsun: length + c.s };
    }
    if (r1 > o.surfaceRadiusRsun + 1e-9) hasLeft = true;
    points.push(res.p);
    length += o.stepRsun;
    x = res.p;
  }
  return { points, reason: 'maxSteps', steps: o.maxSteps, lengthRsun: length };
}

function classify(tail: TerminationReason | 'anchor', head: TerminationReason | 'anchor'): FieldLineClass {
  const anchored = (e: TerminationReason | 'anchor'): boolean => e === 'surface' || e === 'anchor';
  if (anchored(tail) && anchored(head)) return 'closed';
  const ok = (e: TerminationReason | 'anchor'): boolean => anchored(e) || e === 'outside';
  return ok(tail) && ok(head) ? 'open' : 'incomplete';
}

/** 通過任意種子點（r ≥ surface）的完整場線：向前、向後各積分一次後接起來。 */
export function traceFieldLine(model: MagneticModel, seed: Vec3, options?: TraceOptions): FieldLine {
  const o = resolveTraceOptions(options);
  if (isFiniteVec(seed) && radius(seed) < o.surfaceRadiusRsun - 1e-12) throw new RangeError('種子點須在光球上或其外');
  const fwd = traceOneWay(model, seed, 1, o);
  const bwd = traceOneWay(model, seed, -1, o);
  const points = [...bwd.points.slice(1).reverse(), ...fwd.points];
  return {
    points,
    tailEnd: bwd.reason,
    headEnd: fwd.reason,
    classification: classify(bwd.reason, fwd.reason),
    lengthRsun: fwd.lengthRsun + bwd.lengthRsun,
    steps: fwd.steps + bwd.steps,
  };
}

export interface FootpointLine extends FieldLine {
  /** 足點處 B·r̂ 的符號：+1＝磁場朝外（場線由此出發順 B），−1＝朝內（逆 B 追蹤向外）。 */
  readonly footPolarity: 1 | -1;
}

/** 由表面足點（緯度、經度，度）向外追蹤；折線由足點出發。足點即錨點（tailEnd＝'anchor'）。 */
export function traceFromFootpoint(model: MagneticModel, latDeg: number, lonDeg: number, options?: TraceOptions): FootpointLine {
  const o = resolveTraceOptions(options);
  const dir0 = latLonToVec(latDeg, lonDeg);
  const start = vec3(dir0.x * o.surfaceRadiusRsun, dir0.y * o.surfaceRadiusRsun, dir0.z * o.surfaceRadiusRsun);
  const b = fieldAt(model, start);
  const br = dot(b, dir0);
  const footPolarity: 1 | -1 = br >= 0 ? 1 : -1;
  const t = traceOneWay(model, start, footPolarity, o);
  return {
    points: t.points,
    tailEnd: 'anchor',
    headEnd: t.reason,
    classification: classify('anchor', t.reason),
    lengthRsun: t.lengthRsun,
    steps: t.steps,
    footPolarity,
  };
}
