/**
 * 場景解說（Batch K1 的離線部分）：依「目前焦點天體、模擬時間、尺度模式、時間倍率」計算可驗證的事實並產生說明。
 * 完全由星曆與目錄計算，不呼叫任何模型或後端；不生成推測內容。不依賴 three。
 */
import type { EphemerisProvider } from '../contracts/ephemeris';
import type { CelestialBody } from '../core/types';
import { AU_KM } from '../core/units';
import { length, sub, type Vec3 } from '../core/vector';

const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;

/** 光速（km/s）：SI 定義值；與 core/units 相同。此處另行宣告是為了不讓主 chunk 多輸出一個匯出（首屏體積餘裕 < 0.1 kB）。 */
const SPEED_OF_LIGHT_KM_S = 299_792.458;

/** 太陽平均半徑（km）：IAU 2015 Resolution B3 標稱值。 */
const SUN_RADIUS_KM = 695_700;

export interface SceneFacts {
  readonly sunDistanceAu: number | null;
  readonly sunLightTimeMin: number | null;
  readonly parentDistanceKm: number | null;
  readonly parentDistanceRadii: number | null;
  readonly earthDistanceAu: number | null;
  /** 太陽–天體–地球的相位角（度）；0＝滿相 */
  readonly phaseAngleDeg: number | null;
  /** 從地球看被照亮的圓面比例 0…1 */
  readonly illuminatedFraction: number | null;
  /** 天體中心是否落在母天體的本影內（圓錐本影、球形母天體近似） */
  readonly inParentUmbra: boolean;
}

/** 點 p 是否在「太陽照射球體 occluder」形成的本影圓錐內（日心座標，km）。 */
export function inUmbra(pKm: Vec3, occluderKm: Vec3, occluderRadiusKm: number): boolean {
  const dOcc = length(occluderKm);
  if (dOcc <= 0) return false;
  const axis = { x: occluderKm.x / dOcc, y: occluderKm.y / dOcc, z: occluderKm.z / dOcc };
  const rel = sub(pKm, occluderKm);
  const along = dot(rel, axis); // 沿背日方向的距離
  if (along <= 0) return false;
  const umbraLengthKm = (dOcc * occluderRadiusKm) / (SUN_RADIUS_KM - occluderRadiusKm);
  if (along >= umbraLengthKm) return false;
  const perp = Math.sqrt(Math.max(0, dot(rel, rel) - along * along));
  return perp < occluderRadiusKm * (1 - along / umbraLengthKm);
}

export function sceneFacts(provider: EphemerisProvider, body: CelestialBody, jdTdb: number): SceneFacts {
  const pos = (id: string): Vec3 | null => {
    try {
      return provider.getState(id, jdTdb).positionKm;
    } catch {
      return null;
    }
  };
  const p = pos(body.id);
  const none: SceneFacts = { sunDistanceAu: null, sunLightTimeMin: null, parentDistanceKm: null, parentDistanceRadii: null, earthDistanceAu: null, phaseAngleDeg: null, illuminatedFraction: null, inParentUmbra: false };
  if (!p) return none;
  const rSunKm = length(p);
  const isSun = body.id === 'sun';
  const parent = body.parentId && body.parentId !== 'sun' ? provider.getBody(body.parentId) : undefined;
  const pp = parent ? pos(parent.id) : null;
  const e = body.id === 'earth' ? null : pos('earth');
  let phaseAngleDeg: number | null = null;
  if (e && !isSun) {
    const toSun = sub({ x: 0, y: 0, z: 0 }, p);
    const toEarth = sub(e, p);
    const c = dot(toSun, toEarth) / (length(toSun) * length(toEarth));
    if (Number.isFinite(c)) phaseAngleDeg = (Math.acos(Math.min(1, Math.max(-1, c))) * 180) / Math.PI;
  }
  const dParent = pp ? length(sub(p, pp)) : null;
  return {
    sunDistanceAu: isSun ? null : rSunKm / AU_KM,
    sunLightTimeMin: isSun ? null : rSunKm / SPEED_OF_LIGHT_KM_S / 60,
    parentDistanceKm: dParent,
    parentDistanceRadii: dParent !== null && parent ? dParent / parent.meanRadiusKm : null,
    earthDistanceAu: e ? length(sub(p, e)) / AU_KM : null,
    phaseAngleDeg,
    illuminatedFraction: phaseAngleDeg === null ? null : (1 + Math.cos((phaseAngleDeg * Math.PI) / 180)) / 2,
    inParentUmbra: !!(pp && parent && inUmbra(p, pp, parent.meanRadiusKm)),
  };
}

export interface ExplainInput {
  readonly body: CelestialBody;
  readonly parentName?: string;
  readonly facts: SceneFacts;
  readonly scaleMode: 'real' | 'display';
  readonly timeRateDaysPerSecond: number;
  readonly paused: boolean;
}

const f = (v: number, d: number): string => v.toFixed(d);

/** 產生解說句子（每句都是可由 facts 驗證的陳述，或明確標示的顯示限制）。 */
export function explainScene(i: ExplainInput): string[] {
  const { facts: s, body } = i;
  const out: string[] = [];
  if (s.sunDistanceAu !== null && s.sunLightTimeMin !== null) {
    const lt = s.sunLightTimeMin < 90 ? `${f(s.sunLightTimeMin, 1)} 分鐘` : `${f(s.sunLightTimeMin / 60, 2)} 小時`;
    out.push(`此刻距太陽 ${f(s.sunDistanceAu, 3)} AU，陽光需 ${lt} 才抵達；日照強度約為地球軌道處的 ${f(100 / (s.sunDistanceAu * s.sunDistanceAu), s.sunDistanceAu > 3 ? 2 : 0)}%（平方反比）。`);
  }
  if (s.parentDistanceKm !== null && s.parentDistanceRadii !== null && i.parentName) {
    out.push(`距${i.parentName}中心 ${Math.round(s.parentDistanceKm).toLocaleString('en-US')} km（${f(s.parentDistanceRadii, 1)} 個${i.parentName}半徑）。`);
  }
  if (s.inParentUmbra && i.parentName) out.push(`目前位於${i.parentName}的本影中（食）：表面沒有直射陽光，所以畫面上幾乎全黑——這不是顯示錯誤。`);
  if (s.earthDistanceAu !== null && s.phaseAngleDeg !== null && s.illuminatedFraction !== null && body.id !== 'sun') {
    out.push(`距地球 ${f(s.earthDistanceAu, 3)} AU；從地球看相位角 ${f(s.phaseAngleDeg, 0)}°，被照亮的圓面約 ${f(s.illuminatedFraction * 100, 0)}%。`);
  }
  out.push(
    i.scaleMode === 'display'
      ? '顯示限制：現在是「展示尺度」——天體半徑經對數放大、衛星距離被放大，大小與間距都不是真實比例；切到「真實尺度」才是 1:1。'
      : '現在是「真實尺度」：天體大小與距離為 1:1（1 場景單位 = 1000 km），所以遠處的天體只是一個光點。',
  );
  if (i.paused) out.push('時間已暫停。');
  else {
    const r = i.timeRateDaysPerSecond;
    const x = Math.abs(r) * 86400;
    out.push(x < 1.5 ? '時間以即時速度流動。' : `時間${r < 0 ? '倒轉' : '加速'}：每秒相當於 ${Math.abs(r) >= 1 ? `${f(Math.abs(r), Math.abs(r) < 10 ? 1 : 0)} 天` : `${f(Math.abs(r) * 24, 1)} 小時`}（約 ${Math.round(x).toLocaleString('en-US')} 倍），自轉與雲帶流動看起來比實際快。`);
  }
  return out;
}
