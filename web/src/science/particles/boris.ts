/**
 * 帶電粒子軌道積分（SL-M5 粒子實驗室）。資料層級：`simulated`（單粒子測試粒子；無碰撞、無自洽場）。
 *
 * - `borisStep`：相對論性 Boris 推進（半步電場—磁旋轉—半步電場），磁場中嚴格保持 |u|（能量），長時間穩定。
 * - `rk4Step`：古典 RK4（對照組；能量會緩慢漂移，供數值精度比較）。
 * 狀態：位置 x（m）、u = γv（m/s）。Float64。場函式輸入位置（m）、輸出 Tesla／V/m。
 * 所有積分皆有界：步數上限、時間步上限；呼叫端可用 `shouldCancel` 取消過時任務。
 * 這是逐粒子科學積分；渲染端的裝飾性粒子不得冒充本模組輸出。
 */
import { vec3, type Vec3 } from '../../core/vector';
import { PHYSICS, requireFinite } from '../physics';
import { addScaled, cross, dot, isFiniteVec } from '../vec';

export type FieldFn = (positionM: Vec3) => Vec3;

export interface Species {
  readonly name: 'electron' | 'proton';
  readonly chargeC: number;
  readonly massKg: number;
}

export const ELECTRON: Species = { name: 'electron', chargeC: -PHYSICS.e, massKg: PHYSICS.me };
export const PROTON: Species = { name: 'proton', chargeC: PHYSICS.e, massKg: PHYSICS.mp };

export interface ParticleState {
  readonly positionM: Vec3;
  /** u = γ v（m/s）。 */
  readonly uMS: Vec3;
}

const C2 = PHYSICS.c * PHYSICS.c;
export const lorentzGamma = (uMS: Vec3): number => Math.sqrt(1 + dot(uMS, uMS) / C2);

/** 由動能（eV）求速率（m/s）與 γ。 */
export function speedFromKineticEnergy(energyEv: number, species: Species): { speedMS: number; gamma: number } {
  requireFinite(energyEv, 'energyEv', 0, 1e13);
  const gamma = 1 + (energyEv * PHYSICS.e) / (species.massKg * C2);
  return { speedMS: PHYSICS.c * Math.sqrt(1 - 1 / (gamma * gamma)), gamma };
}

/** 迴旋角頻率 |q|B/(γm)（rad/s）。 */
export function gyroFrequencyRadS(species: Species, fieldT: number, gamma = 1): number {
  return (Math.abs(species.chargeC) * fieldT) / (gamma * species.massKg);
}

/** 迴旋半徑 γ m v_perp/(|q| B)（m）。 */
export function gyroRadiusM(species: Species, perpSpeedMS: number, fieldT: number, gamma = 1): number {
  requireFinite(fieldT, 'fieldT', 1e-15, 1e6);
  return (gamma * species.massKg * perpSpeedMS) / (Math.abs(species.chargeC) * fieldT);
}

export function borisStep(state: ParticleState, species: Species, dtS: number, bField: FieldFn, eField?: FieldFn): ParticleState {
  const qmHalf = (species.chargeC / species.massKg) * dtS * 0.5;
  const x = state.positionM;
  const e = eField ? eField(x) : vec3(0, 0, 0);
  const b = bField(x);
  const uMinus = addScaled(state.uMS, e, qmHalf);
  const gamma = lorentzGamma(uMinus);
  const t = vec3((b.x * qmHalf) / gamma, (b.y * qmHalf) / gamma, (b.z * qmHalf) / gamma);
  const t2 = dot(t, t);
  const uPrime = addScaled(uMinus, cross(uMinus, t), 1);
  const uPlus = addScaled(uMinus, cross(uPrime, t), 2 / (1 + t2));
  const uNew = addScaled(uPlus, e, qmHalf);
  const g = lorentzGamma(uNew);
  return { positionM: addScaled(x, uNew, dtS / g), uMS: uNew };
}

export function rk4Step(state: ParticleState, species: Species, dtS: number, bField: FieldFn, eField?: FieldFn): ParticleState {
  const qm = species.chargeC / species.massKg;
  const deriv = (s: ParticleState): { dx: Vec3; du: Vec3 } => {
    const g = lorentzGamma(s.uMS);
    const v = vec3(s.uMS.x / g, s.uMS.y / g, s.uMS.z / g);
    const f = cross(v, bField(s.positionM));
    const e = eField ? eField(s.positionM) : vec3(0, 0, 0);
    return { dx: v, du: vec3(qm * (e.x + f.x), qm * (e.y + f.y), qm * (e.z + f.z)) };
  };
  const adv = (k: { dx: Vec3; du: Vec3 }, h: number): ParticleState => ({ positionM: addScaled(state.positionM, k.dx, h), uMS: addScaled(state.uMS, k.du, h) });
  const k1 = deriv(state);
  const k2 = deriv(adv(k1, dtS / 2));
  const k3 = deriv(adv(k2, dtS / 2));
  const k4 = deriv(adv(k3, dtS));
  const mix = (a: Vec3, b: Vec3, c: Vec3, d: Vec3): Vec3 => vec3((a.x + 2 * b.x + 2 * c.x + d.x) / 6, (a.y + 2 * b.y + 2 * c.y + d.y) / 6, (a.z + 2 * b.z + 2 * c.z + d.z) / 6);
  return {
    positionM: addScaled(state.positionM, mix(k1.dx, k2.dx, k3.dx, k4.dx), dtS),
    uMS: addScaled(state.uMS, mix(k1.du, k2.du, k3.du, k4.du), dtS),
  };
}

export type Integrator = 'boris' | 'rk4';
export type TrajectoryEnd = 'maxSteps' | 'stopped' | 'nonFinite' | 'cancelled';

export interface TrajectoryOptions {
  readonly integrator?: Integrator;
  readonly dtS: number;
  /** 步數上限（硬上限 2,000,000）。 */
  readonly maxSteps: number;
  /** 每幾步輸出一個取樣點（預設 1）。 */
  readonly sampleEvery?: number;
  readonly eField?: FieldFn;
  /** 回傳 true 則在該點終止（例如撞到大氣、離開計算域）。 */
  readonly stopWhen?: (state: ParticleState, step: number) => boolean;
  readonly shouldCancel?: () => boolean;
}

export interface Trajectory {
  /** 取樣位置，[x0,y0,z0,x1,…]（m）。Float64；渲染端自行轉 Float32。 */
  readonly positionsM: Float64Array;
  readonly sampleCount: number;
  readonly steps: number;
  readonly end: TrajectoryEnd;
  readonly finalState: ParticleState;
  /** |u| 相對漂移（磁場中理論為 0）：max_t | |u|/|u0| − 1 |。 */
  readonly maxSpeedDrift: number;
}

export const MAX_TRAJECTORY_STEPS = 2_000_000;

export function integrateTrajectory(initial: ParticleState, species: Species, bField: FieldFn, options: TrajectoryOptions): Trajectory {
  requireFinite(options.dtS, 'dtS', 1e-15, 1e6);
  if (!Number.isSafeInteger(options.maxSteps) || options.maxSteps < 1 || options.maxSteps > MAX_TRAJECTORY_STEPS) {
    throw new RangeError(`maxSteps 需為 1–${MAX_TRAJECTORY_STEPS} 的整數`);
  }
  if (!isFiniteVec(initial.positionM) || !isFiniteVec(initial.uMS)) throw new RangeError('初始狀態需為有限值');
  const every = options.sampleEvery ?? 1;
  if (!Number.isSafeInteger(every) || every < 1) throw new RangeError('sampleEvery 需為正整數');
  const step = options.integrator === 'rk4' ? rk4Step : borisStep;
  const buf = new Float64Array((Math.floor(options.maxSteps / every) + 2) * 3);
  let n = 0;
  const push = (p: Vec3): void => {
    buf[n * 3] = p.x;
    buf[n * 3 + 1] = p.y;
    buf[n * 3 + 2] = p.z;
    n += 1;
  };
  push(initial.positionM);
  const u0 = Math.sqrt(dot(initial.uMS, initial.uMS));
  let state = initial;
  let drift = 0;
  let end: TrajectoryEnd = 'maxSteps';
  let steps = 0;
  for (let i = 1; i <= options.maxSteps; i += 1) {
    if ((i & 1023) === 0 && options.shouldCancel?.()) {
      end = 'cancelled';
      break;
    }
    const next = step(state, species, options.dtS, bField, options.eField);
    if (!isFiniteVec(next.positionM) || !isFiniteVec(next.uMS)) {
      end = 'nonFinite';
      break;
    }
    state = next;
    steps = i;
    if (u0 > 0) drift = Math.max(drift, Math.abs(Math.sqrt(dot(state.uMS, state.uMS)) / u0 - 1));
    if (i % every === 0) push(state.positionM);
    if (options.stopWhen?.(state, i)) {
      if (i % every !== 0) push(state.positionM);
      end = 'stopped';
      break;
    }
  }
  return { positionsM: buf.slice(0, n * 3), sampleCount: n, steps, end, finalState: state, maxSpeedDrift: drift };
}

/** 投擲角（rad）：速度與磁場夾角，[0, π]。零場回傳 NaN。 */
export function pitchAngleRad(uMS: Vec3, fieldT: Vec3): number {
  const b = Math.sqrt(dot(fieldT, fieldT));
  const u = Math.sqrt(dot(uMS, uMS));
  if (!(b > 0) || !(u > 0)) return NaN;
  return Math.acos(Math.max(-1, Math.min(1, dot(uMS, fieldT) / (b * u))));
}

/** 第一絕熱不變量 μ = p_perp²/(2 m B)（J/T）。 */
export function magneticMoment(uMS: Vec3, fieldT: Vec3, species: Species): number {
  const b = Math.sqrt(dot(fieldT, fieldT));
  const par = dot(uMS, fieldT) / b;
  const perp2 = dot(uMS, uMS) - par * par;
  return (species.massKg * perp2) / (2 * b);
}
