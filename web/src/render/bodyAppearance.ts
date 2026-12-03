/**
 * 天體外觀暫代資料（B，Phase 0）。
 * ⚠️ 自轉週期為展示用約略值（NASA 行星概況表量級，PoC 輸入，**未逐項核對**），契約的 `CelestialBody` 沒有自轉欄位；
 * 待 C 的天體目錄提供 rotation 後移除（見 docs/INTERFACE_PROPOSALS.md）。負值＝逆行；月球為同步自轉（27.32 d）。
 */
export const ROTATION_PERIOD_HOURS: Readonly<Record<string, number>> = {
  sun: 609.12,
  mercury: 1407.6,
  venus: -5832.5,
  earth: 23.9345,
  moon: 655.72,
  mars: 24.6229,
  jupiter: 9.925,
  saturn: 10.656,
  uranus: -17.24,
  neptune: 16.11,
};

/** 繞自轉軸（場景 Y 軸）的旋轉角（rad）。無資料的天體回傳 0。 */
export function rotationAngleRad(bodyId: string, jdTdb: number): number {
  const hours = ROTATION_PERIOD_HOURS[bodyId];
  if (hours === undefined) return 0;
  const turns = (jdTdb * 24) / hours;
  return (turns - Math.floor(turns)) * 2 * Math.PI;
}
