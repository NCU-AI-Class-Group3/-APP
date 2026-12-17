/**
 * 磁力線 RK4 積分器（P1D-2）。純資料輸出（折線 `Vec3[]`，SUN_BODY、單位 R☉），不依賴渲染。
 *
 * 方法：沿弧長 s 積分單位切向場 dx/ds = ±B̂(x)（古典四階 Runge–Kutta，固定步長 h＝`stepRsun`）。
 * 弧長參數化使步長有明確幾何意義（R☉），誤差與場強尺度無關。
 *
 * 終止條件（`TerminationReason`），每一種都會在折線末端精確落在邊界（見下）或當前點：
 * - `surface`：場線回到光球（r ≤ `surfaceRadiusRsun`）；以二分法求步內與球面的交點，末點 r=surface（誤差 ≲ 1e-12 R☉）。
 *   表面向內的種子直接終止（零弧長）；不輸出光球內頂點。
 * - `outside`：抵達計算域外界（r ≥ `outerRadiusRsun`）；同樣二分求末點落在外球面。
 * - `zeroField`：任一 RK4 階段 |B| ≤ `minFieldNorm`（零場／中性點附近，切向不定義）；末點為上一個接受的點。
 * - `nonFinite`：場／位置非有限，或步長已無法產生可表示的位移；保留上一個接受點（非有限種子不輸出）。
 * - `maxSteps`：達步數上限；折線為截斷結果，分類為 `incomplete`。
 *
 * 分類（`FieldLine.classification`）：兩端皆回到表面（或錨定於表面的足點）→ `closed`；
 * 任一端離開計算域且另一端為表面／離開 → `open`；其餘 → `incomplete`。
 * 注意：`closed` 表示非零弧長的光球連接；`open` 僅為相容既有 API 的數值域截斷分類，不代表真實開放磁通。
 * 固定名目步長；靠近邊界檢查半步，遇到無效 stage 直接終止，不能保證捕捉所有掠切或未被採樣的磁零點。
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
  /** |B| 不大於此值視為零場（無因次 B/B_ref）。預設 1e-12。 */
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
  if (!Number.isSafeInteger(r.maxSteps) || r.maxSteps < 1) throw new RangeError('maxSteps 需為 ≥1 的整數');
  if (!(r.surfaceRadiusRsun > 0) || !(r.outerRadiusRsun > r.surfaceRadiusRsun) || !Number.isFinite(r.outerRadiusRsun)) {
    throw new RangeError('需滿足 0 < surfaceRadiusRsun < outerRadiusRsun（有限）');
  }
  if (!(r.minFieldNorm > 0) || !Number.isFinite(r.minFieldNorm)) throw new RangeError('minFieldNorm 需為有限正值');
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
  /** `open` 是計算域截斷（非 PFSS 的物理開放場）；`closed` 需有非零弧長。 */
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
  if (n <= minNorm) return { ok: false, reason: 'zeroField' };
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

/** 只在已確認合法的 bracket 中二分；求值失敗不能當作越界。 */
type Crossing = { ok: true; p: Vec3; s: number } | { ok: false; reason: 'zeroField' | 'nonFinite' };
function bisectCrossing(
  model: MagneticModel, x: Vec3, dir: 1 | -1, h: number, target: number, goingOut: boolean, minNorm: number, end: Vec3,
): Crossing {
  let lo = 0;
  let hi = h;
  let best = end;
  for (let i = 0; i < 60; i++) {
    const mid = lo + (hi - lo) / 2;
    if (mid === lo || mid === hi) break;
    const res = rk4Step(model, x, dir, mid, minNorm);
    if (!res.ok) return res;
    const crossed = goingOut ? radius(res.p) >= target : radius(res.p) <= target;
    if (crossed) { hi = mid; best = res.p; } else lo = mid;
  }
  const r = radius(best);
  // 只有已定位至浮點精度的交點才消除徑向捨入誤差，不能投影任意越界點。
  if (!(r > 0) || Math.abs(r - target) > 1e-10 * target) return { ok: false, reason: 'nonFinite' };
  return { ok: true, p: vec3(best.x * target / r, best.y * target / r, best.z * target / r), s: hi };
}

/** 自 `start` 沿 dir（+1＝順 B、−1＝逆 B）單向積分；有限種子須在計算域內。 */
export function traceOneWay(model: MagneticModel, start: Vec3, dir: 1 | -1, options?: TraceOptions): OneWayTrace {
  const o = resolveTraceOptions(options);
  if (dir !== 1 && dir !== -1) throw new RangeError('dir 需為 ±1');
  const r0 = radius(start);
  if (!isFiniteVec(start) || !Number.isFinite(r0)) return { points: [], reason: 'nonFinite', steps: 0, lengthRsun: 0 };
  const surfaceEps = 8 * Number.EPSILON * o.surfaceRadiusRsun;
  const outerEps = 8 * Number.EPSILON * o.outerRadiusRsun;
  if (r0 < o.surfaceRadiusRsun - surfaceEps || r0 > o.outerRadiusRsun + outerEps) throw new RangeError('種子點須在光球與外界之間');
  let x = start;
  let length = 0;
  const points: Vec3[] = [start];
  const finish = (reason: TerminationReason, steps: number): OneWayTrace => ({ points, reason, steps, lengthRsun: length });
  const initial = unitTangent(model, x, dir, o.minFieldNorm);
  if (!initial.ok) return finish(initial.reason, 0);
  const radial = dot(x, initial.t) / r0;
  if (r0 <= o.surfaceRadiusRsun + surfaceEps && radial < -8 * Number.EPSILON) return finish('surface', 0);
  if (r0 >= o.outerRadiusRsun - outerEps && radial > 8 * Number.EPSILON) return finish('outside', 0);
  for (let i = 0; i < o.maxSteps; i++) {
    const h = o.stepRsun;
    const r = radius(x);
    const boundary = (p: Vec3): 'surface' | 'outside' | undefined =>
      radius(p) <= o.surfaceRadiusRsun ? 'surface' : radius(p) >= o.outerRadiusRsun ? 'outside' : undefined;
    // 半步探測減少一步內穿越後又返回的漏判；不宣稱是完整事件檢測。
    const near = Math.min(r - o.surfaceRadiusRsun, o.outerRadiusRsun - r) <= h;
    let ds = h;
    let res: StepResult;
    if (near) {
      const mid = rk4Step(model, x, dir, h / 2, o.minFieldNorm);
      if (!mid.ok) return finish(mid.reason, i);
      if (boundary(mid.p)) { res = mid; ds = h / 2; }
      else res = rk4Step(model, x, dir, h, o.minFieldNorm);
    } else res = rk4Step(model, x, dir, h, o.minFieldNorm);
    if (!res.ok) return finish(res.reason, i);
    const stop = boundary(res.p);
    if (stop) {
      const target = stop === 'surface' ? o.surfaceRadiusRsun : o.outerRadiusRsun;
      const c = bisectCrossing(model, x, dir, ds, target, stop === 'outside', o.minFieldNorm, res.p);
      if (!c.ok) return finish(c.reason, i);
      const endpoint = unitTangent(model, c.p, dir, o.minFieldNorm);
      if (!endpoint.ok) return finish(endpoint.reason, i);
      // 表面切向且立即進入光球的退化場線，不能算作正長度的閉合線。
      const epsilon = stop === 'surface' ? surfaceEps : outerEps;
      if (Math.abs(r - target) <= epsilon && c.s <= Math.sqrt(Number.EPSILON) * target) return finish(stop, i);
      points.push(c.p);
      length += c.s;
      return finish(stop, i + 1);
    }
    const endpoint = unitTangent(model, res.p, dir, o.minFieldNorm);
    if (!endpoint.ok) return finish(endpoint.reason, i);
    if ((res.p.x === x.x && res.p.y === x.y && res.p.z === x.z) || !Number.isFinite(length + h)) return finish('nonFinite', i);
    points.push(res.p);
    length += h;
    x = res.p;
  }
  return finish('maxSteps', o.maxSteps);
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
  const fwd = traceOneWay(model, seed, 1, o);
  const bwd = traceOneWay(model, seed, -1, o);
  const points = [...bwd.points.slice(1).reverse(), ...fwd.points];
  return {
    points,
    tailEnd: bwd.reason,
    headEnd: fwd.reason,
    classification: fwd.lengthRsun + bwd.lengthRsun > 0 ? classify(bwd.reason, fwd.reason) : 'incomplete',
    lengthRsun: fwd.lengthRsun + bwd.lengthRsun,
    steps: fwd.steps + bwd.steps,
  };
}

export interface FootpointLine extends FieldLine {
  /** 足點處 B·r̂ 的符號：+1＝磁場朝外（場線由此出發順 B），−1＝朝內（逆 B 追蹤向外）。 */
  readonly footPolarity: 1 | -1 | null; // 零場、非有限場或純切向時未定義
}

/** 由表面足點（緯度、經度，度）向外追蹤；折線由足點出發。足點即錨點（tailEnd＝'anchor'）。 */
export function traceFromFootpoint(model: MagneticModel, latDeg: number, lonDeg: number, options?: TraceOptions): FootpointLine {
  const o = resolveTraceOptions(options);
  const dir0 = latLonToVec(latDeg, lonDeg);
  const start = vec3(dir0.x * o.surfaceRadiusRsun, dir0.y * o.surfaceRadiusRsun, dir0.z * o.surfaceRadiusRsun);
  const tangent = unitTangent(model, start, 1, o.minFieldNorm);
  const footPolarity: 1 | -1 | null = tangent.ok && Math.abs(dot(tangent.t, dir0)) > 8 * Number.EPSILON
    ? (dot(tangent.t, dir0) > 0 ? 1 : -1) : null;
  const t: OneWayTrace = footPolarity === null
    ? { points: [start], reason: tangent.ok ? 'surface' : tangent.reason, steps: 0, lengthRsun: 0 }
    : traceOneWay(model, start, footPolarity, o);
  return {
    points: t.points,
    tailEnd: 'anchor',
    headEnd: t.reason,
    classification: t.lengthRsun > 0 ? classify('anchor', t.reason) : 'incomplete',
    lengthRsun: t.lengthRsun,
    steps: t.steps,
    footPolarity,
  };
}
