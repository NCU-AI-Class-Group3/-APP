import { dbm, physics } from '../../science';
import { seededRandom } from './labClock';
import { DEFAULT_MAGNETO, MAG_TIME_COMPRESSION, type MagnetoParams } from './magnetoSim';
import type { ParticleBuffers } from './windSim';

/**
 * 跨模組日地事件情境（D7）的時間規劃（純函式／無 three）：
 * 太陽活動 → CME 傳播（既有 DBM）→ 抵達地球附近 → 磁層響應 → 粒子沉降與極光。
 *
 * 這是**設定條件下的教學情境**：每一段都由使用者設定的假設值驅動，階段之間沒有「必然」的因果——
 * DBM 只給前緣的距離與速度，不含密度與磁場；密度與 B_z 是另外假設的，B_z 取北向時磁層幾乎沒有地磁活動。
 * 各階段的時間壓縮不同（CME 傳播約數十小時、磁層響應約數十分鐘），介面必須分段標示。
 */
export interface EventParams {
  readonly v0KmS: number;
  readonly windKmS: number;
  /** DBM 阻力參數 γ，單位 10⁻⁷ km⁻¹。 */
  readonly gammaE7: number;
  readonly halfWidthDeg: number;
  /** 假設值：抵達地球時的質子數密度（cm⁻³）。DBM 不提供。 */
  readonly densityCm3: number;
  /** 假設值：抵達地球時的 IMF B_z（nT）。DBM 不提供。 */
  readonly bzNt: number;
}

export const DEFAULT_EVENT: EventParams = { v0KmS: 1200, windKmS: 400, gammaE7: 0.5, halfWidthDeg: 40, densityCm3: 20, bzNt: -12 };
export const EVENT_LAUNCH_S = 6;
export const EVENT_TRANSIT_S = 22;
export const EVENT_DURATION_S = 70;
const RSUN_KM = physics.PHYSICS.rSunM / 1e3;
const R0 = 20;

export type EventStageId = 'flare' | 'transit' | 'arrival' | 'response' | 'aurora';

export interface EventStage {
  readonly id: EventStageId;
  readonly label: string;
  readonly startS: number;
  readonly endS: number;
  /** 這一段 1 動畫秒對應的科學時間說明。 */
  readonly timeNote: string;
  readonly caption: string;
}

export interface EventPlan {
  readonly params: EventParams;
  readonly stages: readonly EventStage[];
  readonly transitHours: number;
  readonly arrivalSpeedKmS: number;
  /** CME 傳播段：1 動畫秒對應的科學秒數。 */
  readonly transitCompressionS: number;
  readonly magneto: MagnetoParams;
  /** CME 前緣的日心距離（R☉）；尚未噴發回傳 null。 */
  frontRsun(tS: number): number | null;
  /** CME 前緣速度（km/s）；DBM 適用範圍外（20 R☉ 以內）回傳 null。 */
  frontSpeedKmS(tS: number): number | null;
  /** 閃焰亮度 0–1（程序化光變曲線示意：快速上升、指數衰減）。 */
  flare(tS: number): number;
  stageAt(tS: number): EventStage;
}

const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));

export function planEvent(p: EventParams, earthDistanceRsun = physics.PHYSICS.auM / physics.PHYSICS.rSunM): EventPlan {
  physics.requireFinite(p.halfWidthDeg, 'halfWidthDeg', 5, 90);
  physics.requireFinite(p.densityCm3, 'densityCm3', 1, 100);
  physics.requireFinite(p.bzNt, 'bzNt', -40, 40);
  physics.requireFinite(earthDistanceRsun, 'earthDistanceRsun', 150, 300);
  const input = { r0Rsun: R0, v0KmS: p.v0KmS, windKmS: p.windKmS, gammaPerKm: p.gammaE7 * 1e-7 };
  const arrival = dbm.dbmArrival(input, earthDistanceRsun * RSUN_KM);
  const comp = arrival.transitS / EVENT_TRANSIT_S;
  const t1 = EVENT_LAUNCH_S;
  const t2 = t1 + EVENT_TRANSIT_S;
  const magneto: MagnetoParams = {
    quiet: { densityCm3: DEFAULT_MAGNETO.quiet.densityCm3, speedKmS: clamp(p.windKmS, 250, 1200), bzNt: DEFAULT_MAGNETO.quiet.bzNt },
    storm: { densityCm3: p.densityCm3, speedKmS: clamp(arrival.arrivalSpeedKmS, 250, 1400), bzNt: p.bzNt },
    onsetS: t2,
    stormDurationS: 26,
  };
  const hours = (comp / 3600).toFixed(1);
  const stages: EventStage[] = [
    { id: 'flare', label: '① 太陽活動：閃焰與 CME 起始', startS: 0, endS: t1, timeNote: '示意動畫（20 R☉ 以內不在 DBM 範圍）', caption: '活動區釋放能量：閃焰增亮，一團日冕物質被拋出。這一段是示意動畫，不是模型計算。' },
    { id: 'transit', label: '② CME 在行星際空間傳播', startS: t1, endS: t2, timeNote: `1 動畫秒 ＝ ${hours} 小時`, caption: 'CME 前緣依阻力模型（DBM）前進：比背景太陽風快就被減速，逐漸趨近背景風速。' },
    { id: 'arrival', label: '③ 抵達地球附近', startS: t2, endS: t2 + 9, timeNote: `1 動畫秒 ＝ ${MAG_TIME_COMPRESSION} 秒`, caption: '高速高密度的太陽風接近地球；在它抵達弓形震波之前，磁層沒有任何變化。' },
    { id: 'response', label: '④ 磁層響應', startS: t2 + 9, endS: t2 + 22, timeNote: `1 動畫秒 ＝ ${MAG_TIME_COMPRESSION} 秒`, caption: '動壓升高把磁層頂推向地球；內縮多少取決於動壓與 B_z（Shue 1998）。' },
    { id: 'aurora', label: '⑤ 粒子沉降與極光', startS: t2 + 22, endS: EVENT_DURATION_S, timeNote: `1 動畫秒 ＝ ${MAG_TIME_COMPRESSION} 秒`, caption: p.bzNt < 0 ? '假設 B_z 為南向：能量較容易進入磁層，極區粒子沉降增強、極光變亮並往低緯擴張（概念示意）。' : '假設 B_z 為北向：即使 CME 抵達，極光活動仍然微弱——CME 抵達不等於一定有磁暴或極光。' },
  ];
  const frontRsun = (t: number): number | null => {
    if (t < 1.5) return null;
    if (t < t1) {
      const u = (t - 1.5) / (t1 - 1.5);
      return 1.1 + (R0 - 1.1) * u * u;
    }
    return dbm.dbmDistanceKm(input, (t - t1) * comp) / RSUN_KM;
  };
  return {
    params: p,
    stages,
    transitHours: arrival.transitS / 3600,
    arrivalSpeedKmS: arrival.arrivalSpeedKmS,
    transitCompressionS: comp,
    magneto,
    frontRsun,
    frontSpeedKmS: (t) => (t < t1 ? null : dbm.dbmSpeedKmS(input, (t - t1) * comp)),
    flare: (t) => (t < 0.5 ? 0 : t < 1.2 ? (t - 0.5) / 0.7 : Math.exp(-(t - 1.2) / 1.6)),
    stageAt: (t) => stages.find((s) => t < s.endS) ?? stages[stages.length - 1]!,
  };
}

export const CME_CLOUD_CAPACITY = 3200;
const FLARE = 260;

/**
 * CME 的粒子雲與閃焰亮點（概念示意，自相似膨脹）：方向固定在以 +X 為軸的圓錐內，
 * 徑向位置是前緣距離的固定比例（前緣附近較密）。內部結構不是計算結果。
 */
export class CmeCloud {
  private readonly dir: Float32Array;
  private readonly frac: Float32Array;
  private readonly jitter: Float32Array;
  constructor(halfWidthDeg: number, seed: number) {
    const rand = seededRandom(seed ^ 0x9e3779b9);
    const n = CME_CLOUD_CAPACITY;
    this.dir = new Float32Array(n * 3);
    this.frac = new Float32Array(n);
    this.jitter = new Float32Array(n);
    const cosMax = Math.cos((clamp(halfWidthDeg, 5, 90) * Math.PI) / 180);
    for (let i = 0; i < n; i += 1) {
      const c = 1 - rand() * (1 - cosMax);
      const s = Math.sqrt(1 - c * c);
      const ph = rand() * Math.PI * 2;
      this.dir[i * 3] = c;
      this.dir[i * 3 + 1] = s * Math.cos(ph);
      this.dir[i * 3 + 2] = s * Math.sin(ph);
      const u = rand();
      this.frac[i] = i < FLARE ? 0 : 1 - 0.5 * u * u;
      this.jitter[i] = rand();
    }
  }

  /** frontRsun 為 null（尚未噴發）時只畫閃焰亮點。 */
  write(frontRsun: number | null, flare: number, tS: number, out: ParticleBuffers): number {
    const n = CME_CLOUD_CAPACITY;
    for (let i = 0; i < n; i += 1) {
      const w = i * 3;
      const dx = this.dir[w]!;
      const dy = this.dir[w + 1]!;
      const dz = this.dir[w + 2]!;
      if (i < FLARE) {
        // 閃焰：貼近日面的一小片亮點（方向收攏到軸附近）
        const r = 1.01 + 0.05 * this.jitter[i]! + 0.03 * Math.sin(tS * 6 + i);
        const k = 0.16;
        const nx = Math.sqrt(Math.max(0, 1 - k * k * (dy * dy + dz * dz)));
        out.position[w] = nx * r;
        out.position[w + 1] = dy * k * r;
        out.position[w + 2] = dz * k * r;
        out.tail.set(out.position.subarray(w, w + 3), w);
        out.color[w] = 1.6;
        out.color[w + 1] = 1.5;
        out.color[w + 2] = 1.2;
        out.size[i] = 0.05;
        out.alpha[i] = flare;
        continue;
      }
      if (frontRsun === null) {
        out.position[w] = 1;
        out.position[w + 1] = 0;
        out.position[w + 2] = 0;
        out.tail.set(out.position.subarray(w, w + 3), w);
        out.alpha[i] = 0;
        out.size[i] = 0;
        continue;
      }
      const f = this.frac[i]!;
      const r = Math.max(1.02, frontRsun * f * (1 + 0.02 * Math.sin(tS * 1.3 + this.jitter[i]! * 40)));
      out.position[w] = dx * r;
      out.position[w + 1] = dy * r;
      out.position[w + 2] = dz * r;
      out.tail[w] = dx * r * 0.955;
      out.tail[w + 1] = dy * r * 0.955;
      out.tail[w + 2] = dz * r * 0.955;
      const lead = (f - 0.5) / 0.5;
      out.color[w] = 2.0;
      out.color[w + 1] = 0.45 + 0.75 * lead;
      out.color[w + 2] = 0.2 + 0.5 * lead * lead;
      out.size[i] = 0.034 * frontRsun + 0.07;
      // 膨脹後變稀薄：亮度隨距離下降但保留可見下限
      out.alpha[i] = (0.35 + 0.65 * lead) * clamp(26 / frontRsun, 0.3, 1);
    }
    return n;
  }
}
