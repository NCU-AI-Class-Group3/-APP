import { parker, physics } from '../../science';
import { seededRandom } from './labClock';

/**
 * 太陽風動態實驗的模擬（純函式／無 three）：以既有 Parker 等溫跨音速解的 v(r) 推進示蹤電漿團。
 *
 * 每一團電漿只做徑向運動（dr/dt = v(r)），位置是 (種子, 參數, 科學時間) 的確定性函數——因此可暫停、重播、任意拖曳時間。
 * 以固定速率在時間上均勻釋放 → 空間數密度自然 ∝ 1/(r² v)（質量守恆），不是另外調出來的。
 * 「同一個旋轉足點」陸續釋放的電漿團連起來就是 Parker 螺旋磁力線：粒子直線向外、線卻是螺旋。
 *
 * 座標（輸出）：日心、+X 指向地球、+Z 黃道北、單位 R☉。太陽自轉採相對日地連線的會合週期。
 * 層級：simulated（對 Parker 等溫模型而言是精確的運動學）；模型本身為 approx（等溫、球對稱、穩態、無磁力）。
 */
const RSUN = physics.PHYSICS.rSunM;
export const SYNODIC_ROTATION_DAYS = 27.2753;
export const WIND_R_MIN_RSUN = 1.05;
export const WIND_R_NEAR_RSUN = 26;
export const WIND_R_HELIO_RSUN = 340;
export const START_MACH = 0.08;

export interface WindProfile {
  readonly temperatureK: number;
  readonly soundSpeedKmS: number;
  readonly criticalRadiusRsun: number;
  readonly speedAt1AuKmS: number;
  /**
   * 示蹤起點（R☉）：流速達到聲速 START_MACH（0.08） 倍的高度（至少 1.05 R☉）。
   * 等溫 Parker 解在日面附近的流速極低（1 MK 時 1.5 R☉ 只有約 1 km/s，走出去要數百小時），從日面開始示蹤看不到任何運動。
   */
  readonly startRadiusRsun: number;
  /** 由示蹤起點出發經過 τ 秒後的日心距離（R☉）；超出表格則回傳表格末端。 */
  radiusAt(tauS: number): number;
  /** 由示蹤起點到 r 的行進時間（秒）；r 在起點以內回傳 0。 */
  travelTimeS(rRsun: number): number;
  speedKmS(rRsun: number): number;
}

export function buildWindProfile(temperatureK: number, sampleCount = 480): WindProfile {
  let samples = sampleCount;
  const wind = parker.createParkerWind(temperatureK);
  const lo = Math.log(WIND_R_MIN_RSUN);
  const hi = Math.log(WIND_R_HELIO_RSUN * 1.02);
  const rAll = new Float64Array(samples);
  const vAll = new Float64Array(samples);
  let start = samples - 2;
  for (let i = 0; i < samples; i += 1) {
    rAll[i] = Math.exp(lo + ((hi - lo) * i) / (samples - 1));
    vAll[i] = wind.at(rAll[i]! * RSUN).speedMS;
    if (start === samples - 2 && vAll[i]! >= START_MACH * wind.soundSpeedMS) start = Math.min(i, samples - 2);
  }
  const r = rAll.subarray(start);
  const v = vAll.subarray(start);
  samples = r.length;
  const tau = new Float64Array(samples);
  for (let i = 1; i < samples; i += 1) tau[i] = tau[i - 1]! + ((r[i]! - r[i - 1]!) * RSUN * 2) / (v[i]! + v[i - 1]!);
  const index = (arr: Float64Array, x: number): number => {
    let a = 0;
    let b = samples - 1;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (arr[m]! <= x) a = m;
      else b = m;
    }
    return a;
  };
  const lerp = (xs: Float64Array, ys: Float64Array, x: number): number => {
    if (x <= xs[0]!) return ys[0]!;
    if (x >= xs[samples - 1]!) return ys[samples - 1]!;
    const i = index(xs, x);
    const f = (x - xs[i]!) / (xs[i + 1]! - xs[i]!);
    return ys[i]! + (ys[i + 1]! - ys[i]!) * f;
  };
  return {
    temperatureK,
    soundSpeedKmS: wind.soundSpeedMS / 1e3,
    criticalRadiusRsun: wind.criticalRadiusM / RSUN,
    speedAt1AuKmS: wind.speedAt1AuMS / 1e3,
    startRadiusRsun: r[0]!,
    radiusAt: (t) => lerp(tau, r, t),
    travelTimeS: (x) => lerp(r, tau, x),
    speedKmS: (x) => lerp(r, v, x) / 1e3,
  };
}

export type WindView = 'near' | 'helio';

export interface WindParams {
  readonly temperatureMK: number;
  /** 1 AU 質子數密度（cm⁻³）。 */
  readonly densityCm3: number;
  readonly view: WindView;
}

export interface ParticleBuffers {
  readonly position: Float32Array;
  readonly tail: Float32Array;
  readonly color: Float32Array;
  readonly size: Float32Array;
  readonly alpha: Float32Array;
}

export interface TrackedParcel {
  readonly radiusRsun: number;
  readonly speedKmS: number;
  readonly mach: number;
  readonly ageS: number;
  readonly longitudeRad: number;
}

export const WIND_CAPACITY = 24000;
const STREAM = 420;
const REF_FLUX = 5 * 430; // 參考通量（n=5 cm⁻³、v≈430 km/s）：此時顯示約 1/5 的粒子容量
/** 各視角的教學時間壓縮：1 動畫秒對應的科學秒數。 */
export const WIND_TIME_COMPRESSION: Readonly<Record<WindView, number>> = { near: 1.5 * 3600, helio: 8 * 3600 };

export class WindSim {
  readonly profile: WindProfile;
  private readonly dir: Float32Array;
  private readonly phase: Float32Array;
  private readonly lifeS: number;
  private readonly omega = (2 * Math.PI) / (SYNODIC_ROTATION_DAYS * 86400);
  /** 實際顯示的環境粒子數（依通量 n·v 等比例；達容量上限時為 true）。 */
  readonly ambientCount: number;
  readonly saturated: boolean;

  constructor(readonly params: WindParams, seed: number) {
    physics.requireFinite(params.temperatureMK, 'temperatureMK', 0.3, 5);
    physics.requireFinite(params.densityCm3, 'densityCm3', 0.1, 200);
    this.profile = buildWindProfile(params.temperatureMK * 1e6);
    const rMax = params.view === 'near' ? WIND_R_NEAR_RSUN : WIND_R_HELIO_RSUN;
    this.lifeS = this.profile.travelTimeS(rMax);
    const rand = seededRandom(seed);
    const n = WIND_CAPACITY;
    this.dir = new Float32Array(n * 3);
    this.phase = new Float32Array(n);
    // 近日視角：各向同性；日球層視角：集中在黃道面附近的薄層（±10°），才能看清螺旋
    const band = params.view === 'near' ? 1 : Math.sin((10 * Math.PI) / 180);
    for (let i = 0; i < n; i += 1) {
      const z = (rand() * 2 - 1) * band;
      const lon = rand() * Math.PI * 2;
      const c = Math.sqrt(1 - z * z);
      this.dir[i * 3] = c * Math.cos(lon);
      this.dir[i * 3 + 1] = c * Math.sin(lon);
      this.dir[i * 3 + 2] = z;
      this.phase[i] = rand();
    }
    const flux = params.densityCm3 * this.profile.speedAt1AuKmS;
    const want = Math.round(((n - STREAM) / 5) * (flux / REF_FLUX));
    this.saturated = want > n - STREAM;
    this.ambientCount = Math.max(200, Math.min(n - STREAM, want));
  }

  get lifetimeS(): number {
    return this.lifeS;
  }

  /** 被追蹤足點在科學時間 t 的經度（rad）。 */
  footLongitude(tS: number): number {
    return this.omega * tS;
  }

  private age(i: number, tS: number): number {
    const u = tS / this.lifeS + this.phase[i]!;
    return (u - Math.floor(u)) * this.lifeS;
  }

  /** 被追蹤的那一團電漿（由足點釋放的第 0 團）。 */
  tracked(tS: number): TrackedParcel {
    const age = ((tS / this.lifeS) % 1 + 1) % 1 * this.lifeS;
    const r = this.profile.radiusAt(age);
    const v = this.profile.speedKmS(r);
    return { radiusRsun: r, speedKmS: v, mach: v / this.profile.soundSpeedKmS, ageS: age, longitudeRad: this.footLongitude(tS - age) };
  }

  /**
   * 寫入科學時間 t 的粒子狀態，回傳粒子數。`trailS`：拖尾對應的科學秒數（拖尾長度＝v·trailS，因此越快越長）。
   * 顏色依馬赫數：次音速偏橙、超音速偏藍白；足點釋放的電漿團為金色，被追蹤的一團為白色。
   */
  evaluate(tS: number, out: ParticleBuffers, trailS: number): number {
    const p = this.profile;
    const cs = p.soundSpeedKmS;
    const helio = this.params.view === 'helio';
    const baseSize = helio ? 1.5 : 0.06;
    const total = this.ambientCount + STREAM;
    for (let k = 0; k < total; k += 1) {
      const stream = k >= this.ambientCount;
      const s = k - this.ambientCount;
      let age: number;
      let dx: number;
      let dy: number;
      let dz: number;
      if (stream) {
        const u = tS / this.lifeS + s / STREAM;
        age = (u - Math.floor(u)) * this.lifeS;
        const lon = this.footLongitude(tS - age);
        dx = Math.cos(lon);
        dy = Math.sin(lon);
        dz = 0;
      } else {
        age = this.age(k, tS);
        dx = this.dir[k * 3]!;
        dy = this.dir[k * 3 + 1]!;
        dz = this.dir[k * 3 + 2]!;
      }
      const r = p.radiusAt(age);
      const v = p.speedKmS(r);
      const mach = v / cs;
      const w = k * 3;
      out.position[w] = dx * r;
      out.position[w + 1] = dy * r;
      out.position[w + 2] = dz * r;
      const back = Math.min(r - p.startRadiusRsun, (v * 1e3 * trailS) / RSUN);
      out.tail[w] = dx * (r - back);
      out.tail[w + 1] = dy * (r - back);
      out.tail[w + 2] = dz * (r - back);
      const f = age / this.lifeS;
      const fade = Math.min(1, f * 30) * Math.min(1, (1 - f) * 12);
      if (stream) {
        const tracked = s === 0;
        out.color[w] = tracked ? 1.6 : 1.5;
        out.color[w + 1] = tracked ? 1.6 : 1.05;
        out.color[w + 2] = tracked ? 1.6 : 0.25;
        out.size[k] = baseSize * (tracked ? 3.2 : 1.5);
        out.alpha[k] = fade * (tracked ? 1 : 0.9);
      } else {
        // 馬赫數 0.3 → 橙；1 → 淡黃白；≥ 3 → 藍白
        const m = Math.min(1, Math.max(0, (Math.log(mach) + 1.2) / 2.3));
        out.color[w] = 1.25 - 0.85 * m;
        out.color[w + 1] = 0.5 + 0.5 * m;
        out.color[w + 2] = 0.16 + 1.14 * m;
        out.size[k] = baseSize * (helio ? 0.7 + 0.5 * f : 0.8 + 1.6 * f);
        out.alpha[k] = fade * (helio ? 0.75 : 0.85);
      }
    }
    return total;
  }

  /**
   * 科學時間 t 的 Parker 螺旋磁力線（線段）：由 `lines` 個等間隔足點出發；第 0 條通過被追蹤的足點（較亮）。
   * 線的形狀 φ(r) = φ_foot(t) − Ω·τ(r)，用的是同一個 v(r)，所以足點釋放的電漿團必然落在線上。
   */
  spiralSegments(tS: number, lines = 8, steps = 150): { positions: Float32Array; rgba: Float32Array; flow: Float32Array } {
    const rMax = this.params.view === 'near' ? WIND_R_NEAR_RSUN : WIND_R_HELIO_RSUN;
    const positions = new Float32Array(lines * steps * 6);
    const rgba = new Float32Array(lines * steps * 8);
    const flow = new Float32Array(lines * steps * 2);
    const lo = Math.log(this.profile.startRadiusRsun);
    const hi = Math.log(rMax);
    let o = 0;
    for (let l = 0; l < lines; l += 1) {
      const foot = this.footLongitude(tS) + (l * 2 * Math.PI) / lines;
      const bright = l === 0;
      let px = 0;
      let py = 0;
      for (let i = 0; i <= steps; i += 1) {
        const r = Math.exp(lo + ((hi - lo) * i) / steps);
        const lon = foot - this.omega * this.profile.travelTimeS(r);
        const x = r * Math.cos(lon);
        const y = r * Math.sin(lon);
        if (i > 0) {
          positions.set([px, py, 0, x, y, 0], o * 6);
          const a = (bright ? 0.95 : 0.5) * Math.min(1, (steps - i) / 12 + 0.15);
          const c = bright ? [1.0, 0.45, 0.85] : [0.75, 0.4, 0.9];
          rgba.set([c[0]!, c[1]!, c[2]!, a, c[0]!, c[1]!, c[2]!, a], o * 8);
          flow[o * 2] = (i - 1) / steps;
          flow[o * 2 + 1] = i / steps;
          o += 1;
        }
        px = x;
        py = y;
      }
    }
    return { positions, rgba, flow };
  }
}
