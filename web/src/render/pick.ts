/** 螢幕空間選取（B，Phase 0 移植）。座標單位：CSS 像素。 */
export interface PickItem {
  readonly id: string;
  readonly xPx: number;
  readonly yPx: number;
  /** 投影後的半徑（像素）。 */
  readonly radiusPx: number;
  /** 在相機後方。 */
  readonly behind?: boolean;
}

/**
 * 點是否在相機後方（相機位於渲染原點，forward 為單位視線向量）。
 * 不可用 Vector3.project() 的 z 判斷：後方的點 z 不可靠（曾造成真實尺度下誤選到相機背後的水星）。
 */
export function isBehindCamera(
  positionUnits: { readonly x: number; readonly y: number; readonly z: number },
  forward: { readonly x: number; readonly y: number; readonly z: number },
): boolean {
  return positionUnits.x * forward.x + positionUnits.y * forward.y + positionUnits.z * forward.z <= 0;
}

/** 極小天體使用最小命中半徑（minHitPx）仍可點選；取距離游標最近者。 */
export function pickScreen(items: readonly PickItem[], mxPx: number, myPx: number, minHitPx = 12): string | null {
  let best: string | null = null;
  let bestD = Infinity;
  for (const it of items) {
    if (it.behind) continue;
    const d = Math.hypot(it.xPx - mxPx, it.yPx - myPx);
    if (d <= Math.max(it.radiusPx, minHitPx) && d < bestD) {
      best = it.id;
      bestD = d;
    }
  }
  return best;
}
