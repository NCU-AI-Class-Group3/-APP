import type { AuroraLayer, GlowLineLayer, LabAnchor, ParticleLayer, RevolvedSurfaceLayer } from '../../render/visuals/labLayers';
import { magnetopause } from '../../science';
import { buildTrappedParticle } from '../earthField';
import { MAG_CAPACITY, auroraGeometry, type MagnetoSim, type PrecipitationSim } from '../sim/magnetoSim';
import type { StageHandle } from './useStage';

export const TRAIL = 90;
/** 捕獲粒子播放：一圈漂移約對應的動畫秒數（與太陽風的時間壓縮不同，介面上分開標示）。 */
export const DRIFT_PLAY_S = 26;

export interface Track {
  readonly points: Float32Array;
  readonly count: number;
  readonly color: readonly [number, number, number];
  readonly loops: boolean;
}

/** 把 Boris 積分結果（線段）還原成依時間排列的取樣點，供逐點播放。 */
export function track(species: 'proton' | 'electron', energyEv: number, l: number, pitchDeg: number, color: readonly [number, number, number]): Track {
  const d = buildTrappedParticle({ species, energyEv, l, pitchDeg });
  const segs = d.stats.segments;
  const points = new Float32Array((segs + 1) * 3);
  for (let i = 0; i < segs; i += 1) points.set(d.positions.subarray(i * 6, i * 6 + 3), i * 3);
  if (segs > 0) points.set(d.positions.subarray((segs - 1) * 6 + 3, segs * 6), segs * 3);
  return { points, count: segs + 1, color, loops: d.stats.end !== 'stopped' };
}

export function defaultTracks(): Track[] {
  return [track('proton', 1e7, 3, 60, [0.3, 1.25, 0.55]), track('proton', 1e7, 4, 32, [1.2, 1.1, 0.3]), track('proton', 1e7, 3, 4, [1.3, 0.5, 0.9])];
}

export interface MagnetoViewState {
  readonly sim: MagnetoSim;
  readonly rain: PrecipitationSim;
  readonly tracks: readonly Track[];
  readonly showWind: boolean;
  readonly showField: boolean;
  readonly showBoundaries: boolean;
  readonly showTrapped: boolean;
  readonly showAurora: boolean;
}

/**
 * 磁層實驗的全部圖層與逐幀更新（非 React）：供「地球磁層」「極光」「日地事件」三個實驗共用。
 * 圖層由舞台持有並在舞台釋放時一併釋放。
 */
export class MagnetoView {
  private readonly wind: ParticleLayer;
  private readonly field: GlowLineLayer;
  private readonly orbit: GlowLineLayer;
  private readonly mp: RevolvedSurfaceLayer;
  private readonly bs: RevolvedSurfaceLayer;
  private readonly trapped: ParticleLayer;
  private readonly rain: ParticleLayer;
  private readonly aurora: AuroraLayer;
  private readonly air: RevolvedSurfaceLayer;
  private shape = -1;
  private shapeWait = 0;
  private auroraAct = -1;
  private simRef: MagnetoSim | null = null;
  private job: ReturnType<MagnetoSim['fieldLineJob']> | null = null;

  constructor(handle: StageHandle, a: LabAnchor) {
    const L = handle.layers;
    this.wind = handle.stage.add(new L.ParticleLayer(a, MAG_CAPACITY, 'mag-wind', { trails: true, minPx: 1.4, maxPx: 9 }));
    this.field = handle.stage.add(new L.GlowLineLayer(a, 'mag-field'));
    this.orbit = handle.stage.add(new L.GlowLineLayer(a, 'mag-geo-orbit', { flowSpeed: 0.05, flowScale: 40 }));
    this.mp = handle.stage.add(new L.RevolvedSurfaceLayer(a, 'mag-magnetopause', 72, 64, [1.0, 0.72, 0.18], { opacity: 0.02, rim: 0.3, flow: 2.2, order: 4 }));
    this.bs = handle.stage.add(new L.RevolvedSurfaceLayer(a, 'mag-bowshock', 64, 64, [1.0, 0.38, 0.3], { opacity: 0.012, rim: 0.2, flow: 3.0, order: 4 }));
    this.trapped = handle.stage.add(new L.ParticleLayer(a, TRAIL * 3, 'mag-trapped', { trails: true, minPx: 1.8, maxPx: 30 }));
    this.rain = handle.stage.add(new L.ParticleLayer(a, 900, 'mag-precipitation', { trails: true, minPx: 1.2, maxPx: 14 }));
    this.aurora = handle.stage.add(new L.AuroraLayer(a, 'mag-aurora'));
    this.air = handle.stage.add(new L.RevolvedSurfaceLayer(a, 'mag-atmosphere', 40, 56, [0.35, 0.62, 1.0], { opacity: 0.0, rim: 0.55, order: 2 }));
    this.air.setProfile(() => 1.02, Math.PI);
    // 同步軌道（6.6 R_E）參考圈
    const ring = new Float32Array(180 * 6);
    const ringC = new Float32Array(180 * 8);
    const ringF = new Float32Array(180 * 2);
    for (let i = 0; i < 180; i += 1) {
      const p0 = (i / 180) * Math.PI * 2;
      const p1 = ((i + 1) / 180) * Math.PI * 2;
      ring.set([6.6 * Math.cos(p0), 6.6 * Math.sin(p0), 0, 6.6 * Math.cos(p1), 6.6 * Math.sin(p1), 0], i * 6);
      ringC.set([0.6, 1.0, 0.6, 0.5, 0.6, 1.0, 0.6, 0.5], i * 8);
      ringF.set([i / 180, (i + 1) / 180], i * 2);
    }
    this.orbit.setSegments({ positions: ring, rgba: ringC, flow: ringF });
  }

  /** 把模擬推進到動畫時間 t 並更新所有圖層。`activityOverride`：不由情境決定、改由使用者直接設定的概念活動度（極光頁）。 */
  private lastUpdateMs = -1;

  update(t: number, dt: number, s: MagnetoViewState, activityOverride: number | null = null): number {
    if (this.simRef !== s.sim) {
      this.simRef = s.sim;
      this.shape = -1;
      this.auroraAct = -1;
      this.job = null;
    }
    // 正常播放每幀只需 1–8 步。拖曳時間軸或改參數後要快轉：分散到多幀，每幀的預算與上一幀的長度成正比
    // （幀越慢、每幀補越多，否則在慢的機器上永遠追不上）；預算只影響追上的快慢，不影響結果（固定步長）。
    // M-13：舞台傳入的 dt 上限是 0.1 s，慢機器（軟體渲染每幀 1–3 秒）上原本每幀只補 40 ms，快轉 50 動畫秒要數十幀；
    // 改以「上一幀實際的牆鐘長度」計算預算（上限 500 ms），慢的機器幾幀內就能追上。
    const started = performance.now();
    const wallMs = this.lastUpdateMs < 0 ? dt * 1000 : started - this.lastUpdateMs;
    this.lastUpdateMs = started;
    const budgetMs = Math.max(4, Math.min(500, Math.max(dt * 1000, wallMs) * 0.4));
    while (!s.sim.advanceTo(t, 16) && performance.now() - started < budgetMs) {
      // 繼續補步
    }
    this.wind.commit(s.showWind ? s.sim.write(this.wind) : 0, 0.5);

    this.shapeWait -= dt;
    if (!this.job && this.shape !== s.sim.shapeVersion && this.shapeWait <= 0) {
      this.shape = s.sim.shapeVersion;
      this.shapeWait = 0.1;
      const mp = s.sim.magnetopause;
      const bow = s.sim.bowShockStandoffRe;
      this.mp.setProfile((th) => magnetopause.magnetopauseRadiusRe(mp, th), (150 * Math.PI) / 180);
      this.bs.setProfile((th) => magnetopause.bowShockRadiusRe(bow, th), (128 * Math.PI) / 180);
      this.job = s.sim.fieldLineJob();
    }
    // 磁力線分幀追蹤（每幀數條），整批完成才換上；第一次（畫面上還沒有線）一次做完
    if (this.job?.step(this.field.segmentCount === 0 ? 1000 : 6)) {
      this.field.setSegments(this.job.result());
      this.job = null;
    }
    this.mp.object.visible = s.showBoundaries;
    this.bs.object.visible = s.showBoundaries;
    this.mp.time = t;
    this.bs.time = t;
    const arrival = s.sim.arrivalS;
    const pulse = arrival !== null && t >= arrival ? Math.max(0, 1 - (t - arrival) / 2.5) : 0;
    this.mp.pulse = pulse * 2.2;
    this.bs.pulse = pulse * 3;
    this.field.object.visible = s.showField && this.field.segmentCount > 0;
    this.orbit.object.visible = s.showField;
    this.orbit.time = t;

    // 捕獲粒子：沿 Boris 積分結果播放（頭亮尾暗）
    let k = 0;
    if (s.showTrapped && s.tracks.length > 0) {
      const ref = s.tracks[0]!.count;
      for (const tr of s.tracks) {
        if (tr.count < 4 || k + TRAIL > this.trapped.capacity) continue;
        const span = tr.loops ? tr.count : tr.count + 240;
        const head = Math.floor(((t / DRIFT_PLAY_S) * ref) % span);
        for (let j = 0; j < TRAIL; j += 1) {
          let idx = head - j * 2;
          if (tr.loops) idx = ((idx % tr.count) + tr.count) % tr.count;
          const gone = idx < 0 || idx >= tr.count - 1;
          const ii = gone ? 0 : idx;
          const w = k * 3;
          this.trapped.position.set(tr.points.subarray(ii * 3, ii * 3 + 3), w);
          this.trapped.tail.set(tr.points.subarray(Math.max(0, ii - 2) * 3, Math.max(0, ii - 2) * 3 + 3), w);
          this.trapped.color.set(tr.color, w);
          const f = 1 - j / TRAIL;
          this.trapped.size[k] = j === 0 ? 0.3 : 0.06 + 0.1 * f;
          this.trapped.alpha[k] = gone ? 0 : j === 0 ? 1 : 0.75 * f * f;
          k += 1;
        }
      }
    }
    this.trapped.commit(k, 0.9);

    const act = activityOverride ?? s.sim.activity;
    if (Math.abs(act - this.auroraAct) > 0.03) {
      this.auroraAct = act;
      this.aurora.setGeometry(auroraGeometry(act));
    }
    this.aurora.object.visible = s.showAurora;
    this.aurora.time = t;
    this.aurora.setState(0.55 + 2.4 * act, act);
    this.rain.commit(s.showAurora ? s.rain.write(t, act, this.rain) : 0, 0.8);
    return act;
  }
}
