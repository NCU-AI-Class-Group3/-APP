/**
 * 太陽表面動畫的「視覺時鐘」（純函式／小類別，可測試）。
 * 由虛擬時鐘（jdTdb）導出，不讀牆鐘；僅用於**視覺**（`concept`），與科學層的自轉相位無關。
 * - 視覺流速超過 `MAX_VISUAL_RATE` 時鉗制，避免高倍速造成頻閃（混疊）。
 * - 時間暫停時以 1× 緩慢「沸騰」，讓表面仍是活的；減少動態時完全凍結。
 */
/** 視覺加速（concept）：真實米粒演化約數分鐘，1× 時間下人眼幾乎看不出動態，因此視覺時間以此倍率流逝。 */
export const VISUAL_RATE = 6;
/** 視覺時間流速上限（視覺秒／幀秒），避免高倍速時頻閑。 */
export const MAX_VISUAL_RATE = 12;
/** 三個週期（視覺秒）：各自獨立 fract，皆為整數週期，無接縫、無數值精度流失。 */
export const PHASE_PERIODS_S = [61, 149, 311] as const;

export class VisualClock {
  seconds = 0;
  private lastJd: number | null = null;

  advance(jdTdb: number, dtS: number, reducedMotion: boolean): number {
    const dt = Math.max(0, Math.min(dtS, 0.1));
    const dSim = this.lastJd === null ? 0 : (jdTdb - this.lastJd) * 86400;
    this.lastJd = jdTdb;
    if (reducedMotion) return this.seconds;
    let dv: number;
    if (Math.abs(dSim) < 1e-6) dv = dt * VISUAL_RATE; // 暫停：緩慢環境沸騰
    else {
      const cap = MAX_VISUAL_RATE * dt;
      dv = Math.max(-cap, Math.min(cap, dSim * VISUAL_RATE));
    }
    this.seconds += dv;
    return this.seconds;
  }
  /** 測試／截圖：固定視覺時間（重現）。 */
  set(seconds: number): void {
    this.seconds = seconds;
  }
}

export function sunPhases(visualSeconds: number): readonly [number, number, number] {
  const f = (p: number): number => {
    const x = (visualSeconds / p) % 1;
    return x < 0 ? x + 1 : x;
  };
  return [f(PHASE_PERIODS_S[0]), f(PHASE_PERIODS_S[1]), f(PHASE_PERIODS_S[2])];
}
