import { EVENT_DURATION_S, EVENT_LAUNCH_S, EVENT_TRANSIT_S, type EventPlan } from '../spacelab/sim/eventSim';
import { MAG_TIME_COMPRESSION } from '../spacelab/sim/magnetoSim';

/**
 * 日地事件的「事件時間軸（動畫秒）↔ 物理經過時間（小時）」對應（Batch E1；純函式、不依賴 three）。
 *
 * 實驗頁的事件時間軸分三段、每段的時間壓縮不同（見 eventSim.ts 的 timeNote）。主世界用世界時間（JD TDB）推進事件，
 * 因此需要把時間軸換成物理時間：
 * - 起始段（0–6 s，閃焰與 CME 起始）：示意動畫；對應前緣以初速走到 DBM 起點 20 R☉ 所需的時間（等速近似，僅供時間對應）。
 * - 傳播段（6–28 s）：DBM，1 動畫秒＝`plan.transitCompressionS` 秒。
 * - 抵達後（28–70 s）：磁層響應，1 動畫秒＝`MAG_TIME_COMPRESSION` 秒。
 * 兩個函式互為反函數（單調、連續）。
 */
/** 太陽半徑（km）；IAU 2015 Resolution B3 標稱值 695,700 km。 */
const RSUN_KM = 695_700;
const T1 = EVENT_LAUNCH_S;
const T2 = EVENT_LAUNCH_S + EVENT_TRANSIT_S;

/** 起始段對應的物理時間（小時）：1.1 → 20 R☉ 以初速等速通過。 */
export function launchHours(plan: EventPlan): number {
  return ((20 - 1.1) * RSUN_KM) / plan.params.v0KmS / 3600;
}

/** 抵達地球的物理時間（自事件起點起算，小時）。 */
export function arrivalHours(plan: EventPlan): number {
  return launchHours(plan) + plan.transitHours;
}

export function eventHours(tS: number, plan: EventPlan): number {
  const t = Math.min(EVENT_DURATION_S, Math.max(0, Number.isFinite(tS) ? tS : 0));
  const h0 = launchHours(plan);
  if (t <= T1) return (h0 * t) / T1;
  if (t <= T2) return h0 + ((t - T1) * plan.transitCompressionS) / 3600;
  return h0 + plan.transitHours + ((t - T2) * MAG_TIME_COMPRESSION) / 3600;
}

export function eventTs(hours: number, plan: EventPlan): number {
  if (!Number.isFinite(hours) || hours <= 0) return 0;
  const h0 = launchHours(plan);
  if (hours <= h0) return (hours / h0) * T1;
  const h1 = h0 + plan.transitHours;
  if (hours <= h1) return T1 + ((hours - h0) * 3600) / plan.transitCompressionS;
  return Math.min(EVENT_DURATION_S, T2 + ((hours - h1) * 3600) / MAG_TIME_COMPRESSION);
}
