import { aurora, earthDipole, magnetopause, parker, physics } from '../../science';
import { seededRandom } from './labClock';
import type { ParticleBuffers } from './windSim';

/**
 * 地球磁層動態實驗的模擬（純函式／無 three）：「平靜 → 增壓 → 恢復」情境。
 *
 * 座標：地心、+X 指向太陽、+Z 為偶極軸（取黃道北，無傾角）、單位 R_E。時間為動畫秒，科學時間＝動畫秒 × MAG_TIME_COMPRESSION。
 *
 * 各部分的層級（介面必須分開標示）：
 * - 磁層頂位置：既有 Shue 1998 經驗模型（approx），輸入是「已抵達鼻尖的太陽風」；邊界以一階鬆弛跟上（concept，時間常數為教學設定）。
 * - 弓形震波：既有 standoff 比例式＋概念外形（concept）。
 * - 太陽風示蹤粒子：上游等速直線運動（simulated，運動學）；震波後減速、沿磁層頂繞流的流線是運動學示意（concept），不是 MHD／氣體動力解。
 * - 高速高密度的「增壓段」是一段以自身速度前進的太陽風：前緣抵達前，地球附近不會有任何變化。
 */
export const MAG_TIME_COMPRESSION = 30;
export const MAG_DURATION_S = 72;
export const MAG_SPAWN_X = 36;
export const MAG_CAPACITY = 15000;
const TAIL_X = -44;
const DISC_R = 23;
const RELAX_S = 1.6;
const FIXED_DT = 1 / 30;
const RE_KM = physics.PHYSICS.rEarthM / 1e3;
const THETA_MAX = (150 * Math.PI) / 180;
const TABLE = 96;

export interface WindState {
  readonly densityCm3: number;
  readonly speedKmS: number;
  readonly bzNt: number;
}

export interface MagnetoParams {
  readonly quiet: WindState;
  readonly storm: WindState;
  /** 增壓段前緣離開上游邊界（x = MAG_SPAWN_X）的動畫時刻（秒）。 */
  readonly onsetS: number;
  /** 增壓段在上游邊界持續的動畫秒數。 */
  readonly stormDurationS: number;
}

export const DEFAULT_MAGNETO: MagnetoParams = {
  quiet: { densityCm3: 5, speedKmS: 400, bzNt: 2 },
  storm: { densityCm3: 20, speedKmS: 650, bzNt: -10 },
  onsetS: 10,
  stormDurationS: 24,
};

export type MagnetoPhase = 'quiet' | 'approaching' | 'compressed' | 'recovering';

interface Surface {
  readonly x: Float64Array;
  readonly rho: Float64Array;
}

/** 動畫秒內行進的距離（R_E）。 */
export function reSpeed(speedKmS: number): number {
  return (speedKmS * MAG_TIME_COMPRESSION) / RE_KM;
}

function tabulate(radius: (theta: number) => number): Surface {
  const x = new Float64Array(TABLE);
  const rho = new Float64Array(TABLE);
  for (let i = 0; i < TABLE; i += 1) {
    const th = (i / (TABLE - 1)) * THETA_MAX;
    const r = radius(th);
    x[i] = r * Math.cos(th);
    rho[i] = r * Math.sin(th);
  }
  return { x, rho };
}

/** 曲面在軸向座標 x 處的柱半徑；x 在鼻尖之前回傳 0，超出表格尾端取末端值。 */
function rhoAtX(s: Surface, x: number): number {
  if (x >= s.x[0]!) return 0;
  let a = 0;
  let b = TABLE - 1;
  if (x <= s.x[b]!) return s.rho[b]!;
  while (b - a > 1) {
    const m = (a + b) >> 1;
    if (s.x[m]! >= x) a = m;
    else b = m;
  }
  const f = (s.x[a]! - x) / (s.x[a]! - s.x[b]!);
  return s.rho[a]! + (s.rho[b]! - s.rho[a]!) * f;
}

/** 柱半徑 rho 的流線撞上曲面的軸向位置；rho 超出表格（不會撞上）回傳 −Infinity。 */
function xAtRho(s: Surface, rho: number): number {
  let a = 0;
  let b = TABLE - 1;
  if (rho >= s.rho[b]!) return -Infinity;
  while (b - a > 1) {
    const m = (a + b) >> 1;
    if (s.rho[m]! <= rho) a = m;
    else b = m;
  }
  const f = (rho - s.rho[a]!) / (s.rho[b]! - s.rho[a]!);
  return s.x[a]! + (s.x[b]! - s.x[a]!) * f;
}

export class MagnetoSim {
  private rand: () => number;
  private t = 0;
  private count = 0;
  private readonly px = new Float32Array(MAG_CAPACITY);
  private readonly pb = new Float32Array(MAG_CAPACITY);
  private readonly pphi = new Float32Array(MAG_CAPACITY);
  private readonly pv = new Float32Array(MAG_CAPACITY);
  /** 進入震波後的行進距離；< 0＝仍在上游。 */
  private readonly pd = new Float32Array(MAG_CAPACITY);
  private readonly pstorm = new Uint8Array(MAG_CAPACITY);
  private readonly prevX = new Float32Array(MAG_CAPACITY);
  private readonly prevRho = new Float32Array(MAG_CAPACITY);
  private readonly curRho = new Float32Array(MAG_CAPACITY);
  private spawnDebt = 0;
  private pdynEff: number;
  private bzEff: number;
  private mp!: magnetopause.ShueParams;
  private bow = 0;
  private mpTable!: Surface;
  private bsTable!: Surface;
  private arrivedAt: number | null = null;
  /** 邊界形狀每變動超過 0.3% 就加一：繪圖端據此重建曲面與磁力線。 */
  shapeVersion = 0;
  private shapeR0 = 0;
  /** 平靜態每動畫秒釋放的粒子數；其他狀態依通量 n·v 等比例。 */
  private readonly quietRate: number;

  /** `particles=false`：只算邊界（供時間軸圖表預先計算整段情境，成本極低）。 */
  constructor(readonly params: MagnetoParams, private readonly seed: number, particles = true) {
    this.quietRate = particles ? 78 : 0;
    for (const w of [params.quiet, params.storm]) {
      physics.requireFinite(w.densityCm3, 'densityCm3', 0.5, 100);
      physics.requireFinite(w.speedKmS, 'speedKmS', 200, 1500);
      physics.requireFinite(w.bzNt, 'bzNt', -40, 40);
    }
    physics.requireFinite(params.onsetS, 'onsetS', 0, MAG_DURATION_S);
    physics.requireFinite(params.stormDurationS, 'stormDurationS', 1, MAG_DURATION_S);
    this.rand = seededRandom(seed);
    this.pdynEff = parker.dynamicPressureNPa(params.quiet.densityCm3, params.quiet.speedKmS);
    this.bzEff = params.quiet.bzNt;
    this.reset();
  }

  /** 回到 t = 0：先以平靜太陽風把整個區域填滿（預跑），因此一開始就是穩態繞流。 */
  reset(): void {
    this.rand = seededRandom(this.seed);
    this.t = 0;
    this.count = 0;
    this.spawnDebt = 0;
    this.arrivedAt = null;
    this.pdynEff = parker.dynamicPressureNPa(this.params.quiet.densityCm3, this.params.quiet.speedKmS);
    this.bzEff = this.params.quiet.bzNt;
    this.shapeR0 = 0;
    this.updateShape();
    const warm = Math.ceil(((MAG_SPAWN_X - TAIL_X) / reSpeed(this.params.quiet.speedKmS)) * 1.25 / FIXED_DT);
    for (let i = 0; i < warm; i += 1) this.step(FIXED_DT, true);
    this.t = 0;
  }

  get time(): number {
    return this.t;
  }

  /** 增壓段前緣與後緣的位置（R_E）；尚未出發回傳 null。 */
  slab(t = this.t): { lead: number; trail: number } | null {
    const p = this.params;
    if (t < p.onsetS) return null;
    const v = reSpeed(p.storm.speedKmS);
    const lead = MAG_SPAWN_X - v * (t - p.onsetS);
    const trail = t < p.onsetS + p.stormDurationS ? MAG_SPAWN_X : MAG_SPAWN_X - v * (t - p.onsetS - p.stormDurationS);
    return { lead, trail };
  }

  /** 位置 x、時刻 t 的上游太陽風狀態。 */
  windAt(x: number, t = this.t): WindState {
    const s = this.slab(t);
    return s && x >= s.lead && x <= s.trail ? this.params.storm : this.params.quiet;
  }

  private updateShape(): void {
    this.mp = magnetopause.shue1998(this.bzEff, this.pdynEff);
    this.bow = magnetopause.bowShockStandoffRe(this.mp.standoffRe, 8);
    if (Math.abs(this.mp.standoffRe / (this.shapeR0 || 1e-9) - 1) > 0.003) {
      this.shapeR0 = this.mp.standoffRe;
      this.shapeVersion += 1;
    }
    this.mpTable = tabulate((th) => magnetopause.magnetopauseRadiusRe(this.mp, th));
    this.bsTable = tabulate((th) => magnetopause.bowShockRadiusRe(this.bow, th));
  }

  private spawn(storm: boolean, x: number): void {
    if (this.count >= MAG_CAPACITY) return;
    const i = this.count;
    this.count += 1;
    this.px[i] = x;
    this.pb[i] = DISC_R * Math.sqrt(this.rand());
    this.pphi[i] = this.rand() * Math.PI * 2;
    this.pv[i] = reSpeed(storm ? this.params.storm.speedKmS : this.params.quiet.speedKmS);
    this.pd[i] = -1;
    this.pstorm[i] = storm ? 1 : 0;
    this.prevX[i] = x;
    this.prevRho[i] = this.pb[i]!;
    this.curRho[i] = this.pb[i]!;
  }

  private step(dt: number, warmup = false): void {
    const p = this.params;
    if (!warmup) this.t += dt;
    const t = warmup ? 0 : this.t;
    // 邊界：以「目前抵達弓形震波鼻尖的太陽風」為輸入，一階鬆弛
    const at = this.windAt(this.bow, t);
    const target = parker.dynamicPressureNPa(at.densityCm3, at.speedKmS);
    const k = 1 - Math.exp(-dt / RELAX_S);
    this.pdynEff += (target - this.pdynEff) * k;
    this.bzEff += (at.bzNt - this.bzEff) * k;
    if (!warmup && this.arrivedAt === null && at === p.storm) this.arrivedAt = t;
    this.updateShape();
    // 釋放：通量 n·v 等比例
    const src = this.windAt(MAG_SPAWN_X, t);
    const rate = (this.quietRate * (src.densityCm3 * src.speedKmS)) / (p.quiet.densityCm3 * p.quiet.speedKmS);
    this.spawnDebt += rate * dt;
    while (this.spawnDebt >= 1) {
      this.spawnDebt -= 1;
      this.spawn(src === p.storm, MAG_SPAWN_X - this.rand() * reSpeed(src.speedKmS) * dt);
    }
    // 推進
    let i = 0;
    while (i < this.count) {
      const b = this.pb[i]!;
      this.prevX[i] = this.px[i]!;
      this.prevRho[i] = this.curRho[i]!;
      let x = this.px[i]!;
      let d = this.pd[i]!;
      const v = this.pv[i]!;
      if (d < 0) {
        x -= v * dt;
        const xs = xAtRho(this.bsTable, b);
        if (x <= xs) d = Math.max(0, xs - x);
      } else {
        const local = v * (1 - 0.72 * Math.exp(-d / 7));
        x -= local * dt;
        d += local * dt;
      }
      let rho = b;
      if (d >= 0) {
        const rb = rhoAtX(this.bsTable, x);
        const rm = rhoAtX(this.mpTable, x);
        const f = rb > 0 ? Math.min(1, (b * b) / (rb * rb)) : 1;
        rho = Math.sqrt(b * b + rm * rm * (1 - f));
      }
      if (x < TAIL_X) {
        // 移除：以最後一顆覆蓋
        const last = this.count - 1;
        this.px[i] = this.px[last]!;
        this.pb[i] = this.pb[last]!;
        this.pphi[i] = this.pphi[last]!;
        this.pv[i] = this.pv[last]!;
        this.pd[i] = this.pd[last]!;
        this.pstorm[i] = this.pstorm[last]!;
        this.prevX[i] = this.prevX[last]!;
        this.prevRho[i] = this.prevRho[last]!;
        this.curRho[i] = this.curRho[last]!;
        this.count = last;
        continue;
      }
      this.px[i] = x;
      this.pd[i] = d;
      this.curRho[i] = rho;
      i += 1;
    }
  }

  /** 前進（或倒回後重算）到動畫時間 t：固定步長，結果只取決於 (種子, 參數, t)。 */
  /**
   * 把模擬推進到 t（倒回時從頭重算）。`maxSteps` 限制這次呼叫最多走幾步：拖曳時間軸後的快轉分散到多幀，
   * 不會讓畫面凍結一秒以上。回傳是否已追上 t；結果與一次走完完全相同（同樣的固定步長序列）。
   */
  advanceTo(t: number, maxSteps = Number.POSITIVE_INFINITY): boolean {
    const target = Math.min(Math.max(0, t), MAG_DURATION_S);
    if (target < this.t - 1e-9) this.reset();
    let n = 0;
    while (this.t + FIXED_DT <= target + 1e-9) {
      if (n >= maxSteps) return false;
      this.step(FIXED_DT);
      n += 1;
    }
    return true;
  }

  get particleCount(): number {
    return this.count;
  }

  get magnetopause(): magnetopause.ShueParams {
    return this.mp;
  }

  get bowShockStandoffRe(): number {
    return this.bow;
  }

  get dynamicPressureNPa(): number {
    return this.pdynEff;
  }

  get bzNt(): number {
    return this.bzEff;
  }

  /** 增壓段前緣抵達弓形震波的動畫時刻；尚未抵達為 null。 */
  get arrivalS(): number | null {
    return this.arrivedAt;
  }

  get phase(): MagnetoPhase {
    const s = this.slab();
    if (!s) return 'quiet';
    if (this.arrivedAt === null) return 'approaching';
    return this.windAt(this.bow) === this.params.storm ? 'compressed' : this.pdynEff > 1.15 * parker.dynamicPressureNPa(this.params.quiet.densityCm3, this.params.quiet.speedKmS) ? 'recovering' : 'quiet';
  }

  /**
   * 概念活動度 0–1（concept）：由鼻尖的動壓增幅與南向 B_z 合成，只用來驅動極光亮度與沉降粒子數的教學示意；
   * 不是 Kp、不是任何官方指數，也不是預報。
   */
  get activity(): number {
    const q = parker.dynamicPressureNPa(this.params.quiet.densityCm3, this.params.quiet.speedKmS);
    const press = Math.max(0, Math.log(this.pdynEff / q) / Math.log(12));
    const south = Math.max(0, -this.bzEff) / 12;
    return Math.min(1, 0.12 + 0.45 * press + 0.55 * south);
  }

  /** 寫入粒子（位置、拖尾、顏色、大小、透明度），回傳粒子數。 */
  write(out: ParticleBuffers): number {
    const n = this.count;
    for (let i = 0; i < n; i += 1) {
      const c = Math.cos(this.pphi[i]!);
      const s = Math.sin(this.pphi[i]!);
      const x = this.px[i]!;
      const rho = this.curRho[i]!;
      const w = i * 3;
      out.position[w] = x;
      out.position[w + 1] = rho * c;
      out.position[w + 2] = rho * s;
      const k = 7;
      out.tail[w] = x + (this.prevX[i]! - x) * k;
      out.tail[w + 1] = (rho + (this.prevRho[i]! - rho) * k) * c;
      out.tail[w + 2] = (rho + (this.prevRho[i]! - rho) * k) * s;
      const sheath = this.pd[i]! >= 0;
      const heat = sheath ? Math.exp(-this.pd[i]! / 26) : 0;
      const storm = this.pstorm[i] === 1;
      // 上游：冷色；增壓段略亮；震波後受壓縮加熱 → 暖色，往下游逐漸回復
      out.color[w] = (storm ? 0.95 : 0.55) + 0.75 * heat;
      out.color[w + 1] = (storm ? 0.95 : 0.8) + 0.05 * heat;
      out.color[w + 2] = (storm ? 1.0 : 1.15) - 0.7 * heat;
      out.size[i] = 0.2 + 0.1 * heat;
      const edge = Math.min(1, (MAG_SPAWN_X - x) / 3) * Math.min(1, (x - TAIL_X) / 6);
      out.alpha[i] = Math.max(0, edge) * (storm ? 0.95 : 0.7);
    }
    return n;
  }

  /**
   * 磁力線（線段）：日側用既有的平面鏡像偶極追蹤（concept）；夜側再加上沿 −X 的拉伸示意磁尾（concept，非計算結果）。
   * 超出磁層頂的部分不畫。`rgba` 以亮度區分內外殼層與近／遠側，增加空間層次。
   */
  fieldLineSegments(): { positions: Float32Array; rgba: Float32Array } {
    const job = this.fieldLineJob();
    while (!job.step(1000)) { /* 一次做完 */ }
    return job.result();
  }

  /**
   * 分批追蹤磁力線：一次完整重建約需數十毫秒，邊界連續變化時會造成掉幀；呼叫端每幀只做幾條、做完再整批換上。
   * 建立工作時就固定邊界與活動度，之後模擬繼續前進也不影響這一批的一致性。
   */
  fieldLineJob(): { step(lines: number): boolean; result(): { positions: Float32Array; rgba: Float32Array } } {
    const pos: number[] = [];
    const col: number[] = [];
    const mp = this.mp;
    const r0 = mp.standoffRe;
    const stretch = 0.35 + 0.9 * this.activity;
    const inside = (x: number, y: number, z: number): boolean => {
      const r = Math.hypot(x, y, z);
      if (r < 1e-6) return true;
      const th = Math.min(Math.acos(Math.max(-1, Math.min(1, x / r))), (170 * Math.PI) / 180);
      return r <= magnetopause.magnetopauseRadiusRe(mp, th) * 0.985;
    };
    const todo: [number, number][] = [];
    for (const l of [2.5, 3.5, 5, 6.6, 8.5, 11, 14]) {
      const lons = l <= 3.5 ? 8 : 12;
      for (let k = 0; k < lons; k += 1) todo.push([l, (k * 2 * Math.PI) / lons + (l > 6 ? Math.PI / lons : 0)]);
    }
    let next = 0;
    const one = (l: number, lon: number): void => {
      const line = earthDipole.traceCompressedLine(earthDipole.invariantLatitudeRad(l), lon, r0, 70, 1500).points;
      const shade = 0.42 + 0.58 * (1 - (l - 2.5) / 11.5);
      let ax = 0;
      let ay = 0;
      let az = 0;
      let has = false;
      for (let i = 0; i < line.length; i += 2) {
        const q = line[i]!;
        // 夜側拉伸：離地球越遠、越靠近赤道面拉得越長
        const far = q.x < 0 ? Math.min(1, Math.hypot(q.x, q.y, q.z) / 12) : 0;
        const x = q.x < 0 ? q.x * (1 + stretch * far * far * 1.6) : q.x;
        const ok = x > TAIL_X && inside(x, q.y, q.z);
        if (has && ok) {
          pos.push(ax, ay, az, x, q.y, q.z);
          const a = shade * (x < 0 ? 0.8 : 1) * Math.min(1, 0.12 + Math.hypot(x, q.y, q.z) / 4.5);
          col.push(0.32, 0.8, 1.0, a, 0.32, 0.8, 1.0, a);
        }
        ax = x;
        ay = q.y;
        az = q.z;
        has = ok;
      }
    };
    return {
      step: (lines) => {
        for (let n = 0; n < lines && next < todo.length; n += 1, next += 1) one(todo[next]![0], todo[next]![1]);
        return next >= todo.length;
      },
      result: () => ({ positions: new Float32Array(pos), rgba: new Float32Array(col) }),
    };
  }
}

/** 極光幕的高度誇大倍率（真實約 100–300 km，只有地球半徑的 2–5%，原比例在全景幾乎看不見）。 */
export const AURORA_HEIGHT_EXAGGERATION = 3;

/**
 * 極光幾何（兩極各一組）：沿既有概念極光橢圓的赤道側邊界立一圈垂直光幕，橢圓帶本身再鋪一層水平的漫射光。
 * 底部高度約 100 km（真實比例）；光幕上緣高度誇大 AURORA_HEIGHT_EXAGGERATION 倍，介面須標示。
 */
export function auroraGeometry(activity: number, segments = 160): { positions: Float32Array; uvs: Float32Array; day: Float32Array; indices: Uint32Array } {
  const a = Math.min(1, Math.max(0, activity));
  const kp = 1 + 6 * a; // 概念對應，僅用來查既有的概念橢圓；不是 Kp 觀測或預報
  const verts = (segments + 1) * 4 * 2;
  const positions = new Float32Array(verts * 3);
  const uvs = new Float32Array(verts * 2);
  const day = new Float32Array(verts);
  const indices = new Uint32Array(segments * 12 * 2);
  const rBottom = 1 + 100 / RE_KM;
  const rTop = 1 + ((300 + 180 * a) * AURORA_HEIGHT_EXAGGERATION) / RE_KM;
  let v = 0;
  let ix = 0;
  for (const sign of [1, -1]) {
    const base = v;
    for (let j = 0; j <= segments; j += 1) {
      const ang = (j / segments) * Math.PI * 2; // 0＝向日（正午）
      const mlt = ((ang / (2 * Math.PI)) * 24 + 12) % 24;
      const oval = aurora.conceptualOval(kp, mlt);
      const lat = (oval.equatorwardDeg * Math.PI) / 180;
      const latP = (oval.polewardDeg * Math.PI) / 180;
      // 0,1：垂直光幕（底、頂）；2,3：水平橢圓帶（赤道側、極側），uv.y 取光幕下半段的亮度
      const pts: readonly [number, number, number][] = [[rBottom, lat, 0], [rTop, lat, 1], [rBottom * 1.002, lat, 0.1], [rBottom * 1.002, latP, 0.42]];
      for (const [r, la, h] of pts) {
        positions[v * 3] = r * Math.cos(la) * Math.cos(ang);
        positions[v * 3 + 1] = r * Math.cos(la) * Math.sin(ang);
        positions[v * 3 + 2] = sign * r * Math.sin(la);
        uvs[v * 2] = j / segments;
        uvs[v * 2 + 1] = h;
        day[v] = 0.5 + 0.5 * Math.cos(ang);
        v += 1;
      }
      if (j < segments) {
        const q = base + j * 4;
        indices.set([q, q + 1, q + 4, q + 4, q + 1, q + 5, q + 2, q + 3, q + 6, q + 6, q + 3, q + 7], ix);
        ix += 12;
      }
    }
  }
  return { positions, uvs, day, indices };
}

/**
 * 沿高緯偶極磁力線沉降的粒子（無狀態：位置是 (種子配置, 動畫時間) 的函數）。概念示意：
 * 粒子數與亮度依活動度；集中在夜側；終點在極光橢圓上方約 100 km。
 */
export class PrecipitationSim {
  private readonly lon: Float32Array;
  private readonly phase: Float32Array;
  private readonly speed: Float32Array;
  private readonly hemi: Int8Array;
  constructor(readonly capacity: number, seed: number) {
    const rand = seededRandom(seed ^ 0x5bd1e995);
    this.lon = new Float32Array(capacity);
    this.phase = new Float32Array(capacity);
    this.speed = new Float32Array(capacity);
    this.hemi = new Int8Array(capacity);
    for (let i = 0; i < capacity; i += 1) {
      // 夜側機率較高：以拒絕取樣偏向 ang = π
      let ang = rand() * Math.PI * 2;
      if (rand() > 0.35 + 0.65 * (0.5 - 0.5 * Math.cos(ang))) ang = Math.PI + (rand() - 0.5) * 2.2;
      this.lon[i] = ang;
      this.phase[i] = rand();
      this.speed[i] = 0.35 + 0.5 * rand();
      this.hemi[i] = rand() < 0.5 ? 1 : -1;
    }
  }

  write(tS: number, activity: number, out: ParticleBuffers): number {
    const a = Math.min(1, Math.max(0, activity));
    const n = Math.round(this.capacity * (0.08 + 0.92 * a));
    const kp = 1 + 6 * a;
    const rEnd = 1 + 100 / RE_KM;
    for (let i = 0; i < n; i += 1) {
      const ang = this.lon[i]!;
      const mlt = ((ang / (2 * Math.PI)) * 24 + 12) % 24;
      const latFoot = (aurora.conceptualOval(kp, mlt).equatorwardDeg * Math.PI) / 180;
      const l = 1 / Math.cos(latFoot) ** 2;
      const u = (tS * this.speed[i]! + this.phase[i]!) % 1;
      const rStart = Math.min(3.2, l * 0.9);
      const at = (uu: number): [number, number, number] => {
        const r = rStart + (rEnd - rStart) * uu * uu;
        const lat = Math.acos(Math.sqrt(Math.min(1, r / l)));
        return [r * Math.cos(lat) * Math.cos(ang), r * Math.cos(lat) * Math.sin(ang), this.hemi[i]! * r * Math.sin(lat)];
      };
      const p = at(u);
      const q = at(Math.max(0, u - 0.06));
      const w = i * 3;
      out.position.set(p, w);
      out.tail.set(q, w);
      out.color[w] = 0.5;
      out.color[w + 1] = 1.3;
      out.color[w + 2] = 0.8;
      out.size[i] = 0.035;
      out.alpha[i] = Math.min(1, u * 8) * (0.35 + 0.65 * a) * (u > 0.97 ? (1 - u) / 0.03 : 1);
    }
    return n;
  }
}

/** 整段情境的邊界時間序列（不含粒子）：供圖表顯示 r0(t)，與動畫使用同一套邊界計算。 */
export function boundaryTimeline(params: MagnetoParams, stepS = 0.5): { t: number; standoffRe: number; pressureNPa: number; activity: number }[] {
  const sim = new MagnetoSim(params, 0, false);
  const out: { t: number; standoffRe: number; pressureNPa: number; activity: number }[] = [];
  for (let t = 0; t <= MAG_DURATION_S + 1e-9; t += stepS) {
    sim.advanceTo(t);
    out.push({ t, standoffRe: sim.magnetopause.standoffRe, pressureNPa: sim.dynamicPressureNPa, activity: sim.activity });
  }
  return out;
}
