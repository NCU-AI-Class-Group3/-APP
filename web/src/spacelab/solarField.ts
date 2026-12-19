/**
 * 太陽磁場圖層的科學→渲染轉接（P1D-3）。
 * 由科學層建立「全域偶極＋活動區雙極」勢場模型並追蹤磁力線，再轉成渲染端的 Float32 批次。
 * 本檔不 import three；渲染型別只以 `import type` 引用。
 *
 * 科學層級：`approx`（理想化勢場）。不是觀測磁圖、不是 PFSS、不是全球 MHD。
 */
import type { FieldLineBatch } from '../render/visuals/sunFieldLines';
import {
  createMagneticModel,
  cycleState,
  joyTiltDeg,
  leadingPolarity,
  sunBodyToRenderYUp,
  traceFromFootpoint,
  type BipoleSpec,
  type CycleState,
  type FootpointLine,
  type MagneticModel,
  type Polarity,
} from '../science';

export interface RegionSeed {
  readonly id: number;
  readonly latitudeDeg: number;
  readonly longitudeDeg: number;
}

export interface SolarFieldParams {
  readonly jdTdb: number;
  /** 顯示全域偶極。 */
  readonly globalDipole: boolean;
  /** 顯示活動區雙極。 */
  readonly activeRegions: boolean;
  /** 偶極軸相對自轉軸傾角（度）。 */
  readonly dipoleTiltDeg: number;
  /** 活動區表面徑向場峰值（相對全域偶極赤道場 B0＝1 的倍數；無因次）。 */
  readonly regionStrength: number;
  /** Joy 係數 k（傾角 = k·|緯度|）。 */
  readonly joyCoefficient: number;
  /** 全域偶極每半球的足點緯度圈數（0–6）。 */
  readonly dipoleRings: number;
  /** 計算域外邊界（R☉）。 */
  readonly outerRadiusRsun: number;
}

export const DEFAULT_SOLAR_FIELD_PARAMS: Omit<SolarFieldParams, 'jdTdb'> = {
  globalDipole: true,
  activeRegions: true,
  dipoleTiltDeg: 0,
  regionStrength: 40,
  joyCoefficient: 0.5,
  dipoleRings: 4,
  outerRadiusRsun: 3,
};

export interface RegionPolarity {
  readonly id: number;
  readonly latitudeDeg: number;
  readonly longitudeDeg: number;
  readonly leading: Polarity;
  readonly following: Polarity;
  readonly tiltDeg: number;
}

export interface SolarFieldModel {
  readonly model: MagneticModel;
  readonly cycle: CycleState;
  readonly regions: readonly RegionPolarity[];
  /** 全域偶極極性（+1：偶極矩沿 +自轉軸）。奇偶週期反轉為教學簡化（實際反轉發生在極大期附近且兩極不同步）。 */
  readonly dipolePolarity: Polarity;
}

/** 活動區足點間距（度）：教學固定值（示意佈局為 5–9°）。 */
export const REGION_SEPARATION_DEG = 7;

export function buildSolarFieldModel(params: SolarFieldParams, seeds: readonly RegionSeed[]): SolarFieldModel {
  const cycle = cycleState(params.jdTdb);
  const dipolePolarity: Polarity = cycle.parity === 'even' ? 1 : -1;
  const regions: RegionPolarity[] = [];
  const bipoles: BipoleSpec[] = [];
  if (params.activeRegions) {
    for (const s of seeds) {
      // Hale 定律在赤道不定義；極區也不放活動區
      if (!Number.isFinite(s.latitudeDeg) || !Number.isFinite(s.longitudeDeg) || s.latitudeDeg === 0 || Math.abs(s.latitudeDeg) >= 80) continue;
      const leading = leadingPolarity(s.latitudeDeg, cycle.cycleNumber);
      const tiltDeg = joyTiltDeg(s.latitudeDeg, params.joyCoefficient);
      regions.push({ id: s.id, latitudeDeg: s.latitudeDeg, longitudeDeg: s.longitudeDeg, leading, following: (-leading) as Polarity, tiltDeg });
      bipoles.push({ latDeg: s.latitudeDeg, lonDeg: s.longitudeDeg, separationDeg: REGION_SEPARATION_DEG, tiltDeg, leadingPolarity: leading, peakRadialField: params.regionStrength });
    }
  }
  const model = createMagneticModel(
    params.globalDipole ? { axisTiltDeg: params.dipoleTiltDeg, axisAzimuthDeg: 0, equatorialField: 1, polarity: dipolePolarity } : null,
    bipoles,
  );
  return { model, cycle, regions, dipolePolarity };
}

/** 足點種子（緯度、經度）：全域偶極的緯度圈＋每個活動區周圍的小圓。 */
export function fieldLineSeeds(params: SolarFieldParams, regions: readonly RegionPolarity[]): { latDeg: number; lonDeg: number }[] {
  const seeds: { latDeg: number; lonDeg: number }[] = [];
  if (params.globalDipole) {
    const rings = Math.max(0, Math.min(6, Math.floor(params.dipoleRings)));
    for (let i = 0; i < rings; i += 1) {
      const lat = 38 + (i * 44) / Math.max(1, rings - 1 || 1);
      for (let k = 0; k < 8; k += 1) seeds.push({ latDeg: Math.min(lat, 84), lonDeg: -180 + k * 45 + (i % 2) * 22.5 });
    }
  }
  for (const r of regions) {
    const half = REGION_SEPARATION_DEG / 2;
    const cosLat = Math.max(0.2, Math.cos((r.latitudeDeg * Math.PI) / 180));
    // 以領先足點附近為起點（領先者在自轉方向前方＝經度較大）
    for (const scale of [0.55, 0.85, 1.15, 1.5]) {
      for (const dLat of [-1.2, 0, 1.2]) seeds.push({ latDeg: r.latitudeDeg + dLat, lonDeg: r.longitudeDeg + (half * scale) / cosLat });
    }
  }
  return seeds;
}

export interface FieldLineSummary {
  readonly total: number;
  readonly closed: number;
  /** 抵達計算域外界（數值截斷；不是真實開放磁力線）。 */
  readonly truncated: number;
  readonly incomplete: number;
  /** 足點極性未定義（null）。 */
  readonly nullPolarity: number;
  /** 頂點少於 2（不繪製）。 */
  readonly degenerate: number;
}

export interface TracedField {
  readonly batch: FieldLineBatch;
  readonly summary: FieldLineSummary;
}

/** 把科學層折線轉成渲染批次（純函式）。少於兩點或含非有限值的線仍列入統計，但不輸出頂點。 */
export function linesToBatch(lines: readonly FootpointLine[]): TracedField {
  let verts = 0;
  const usable: FootpointLine[] = [];
  let degenerate = 0;
  for (const l of lines) {
    const finite = l.points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z));
    if (l.points.length < 2 || !finite) {
      degenerate += 1;
      continue;
    }
    usable.push(l);
    verts += l.points.length;
  }
  const positions = new Float32Array(verts * 3);
  const lineStarts = new Uint32Array(usable.length);
  const lineCounts = new Uint32Array(usable.length);
  const polarity = new Int8Array(usable.length);
  const truncated = new Uint8Array(usable.length);
  let v = 0;
  usable.forEach((l, i) => {
    lineStarts[i] = v;
    lineCounts[i] = l.points.length;
    polarity[i] = l.footPolarity ?? 0;
    truncated[i] = l.classification === 'open' ? 1 : 0;
    for (const p of l.points) {
      const r = sunBodyToRenderYUp(p);
      positions[v * 3] = r.x;
      positions[v * 3 + 1] = r.y;
      positions[v * 3 + 2] = r.z;
      v += 1;
    }
  });
  return {
    batch: { positions, lineStarts, lineCounts, polarity, truncated },
    summary: {
      total: lines.length,
      closed: lines.filter((l) => l.classification === 'closed').length,
      truncated: lines.filter((l) => l.classification === 'open').length,
      incomplete: lines.filter((l) => l.classification === 'incomplete').length,
      nullPolarity: lines.filter((l) => l.footPolarity === null).length,
      degenerate,
    },
  };
}

export interface TraceJobOptions {
  /** 回傳 true 表示此工作已過時，應立即停止（回傳 null）。 */
  readonly isCancelled?: () => boolean;
  /** 每追蹤幾條線讓出一次主執行緒（預設 6）。 */
  readonly yieldEvery?: number;
  /** 讓出主執行緒的方式（測試可注入）。 */
  readonly yieldFn?: () => Promise<void>;
}

const defaultYield = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/**
 * 追蹤整組磁力線（分批讓出主執行緒；可取消）。北半球種子同時鏡射到南半球（全域偶極）。
 * 步長 0.01 R☉、每條上限 4000 步（有界）。被取消時回傳 null，呼叫端不得使用部分結果。
 */
export async function traceSolarField(field: SolarFieldModel, params: SolarFieldParams, options: TraceJobOptions = {}): Promise<TracedField | null> {
  const seeds = fieldLineSeeds(params, field.regions);
  const all = params.globalDipole ? [...seeds, ...seeds.slice(0, Math.max(0, Math.min(6, Math.floor(params.dipoleRings))) * 8).map((s) => ({ latDeg: -s.latDeg, lonDeg: s.lonDeg }))] : seeds;
  const lines: FootpointLine[] = [];
  const every = options.yieldEvery ?? 6;
  const yieldFn = options.yieldFn ?? defaultYield;
  for (let i = 0; i < all.length; i += 1) {
    if (options.isCancelled?.()) return null;
    const s = all[i]!;
    lines.push(traceFromFootpoint(field.model, s.latDeg, s.lonDeg, { stepRsun: 0.01, maxSteps: 4000, outerRadiusRsun: params.outerRadiusRsun }));
    if ((i + 1) % every === 0) await yieldFn();
  }
  if (options.isCancelled?.()) return null;
  return linesToBatch(lines);
}
