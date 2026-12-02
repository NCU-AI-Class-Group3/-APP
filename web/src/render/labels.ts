/**
 * 星體名稱標籤的版面（B；純函式）：依優先順序放置，與已放置標籤重疊者隱藏，避免擠成一團。
 * 座標單位：CSS 像素，原點為畫布左上。
 */
export interface LabelCandidate {
  readonly id: string;
  readonly text: string;
  /** 天體中心的螢幕座標。 */
  readonly xPx: number;
  readonly yPx: number;
  /** 天體投影半徑（像素）；標籤放在其右上方。 */
  readonly radiusPx: number;
  /** 愈大愈先放置（選取 > 焦點 > 其他）。 */
  readonly priority: number;
  readonly behind: boolean;
}

export interface PlacedLabel {
  readonly id: string;
  readonly text: string;
  readonly leftPx: number;
  readonly topPx: number;
  readonly widthPx: number;
  readonly heightPx: number;
}

export const LABEL_HEIGHT_PX = 18;
const PAD_PX = 8;

/** 粗估文字寬度（CJK 全形約 13 px，其餘約 7 px）。 */
export function estimateLabelWidthPx(text: string): number {
  let w = PAD_PX;
  for (const ch of text) w += (ch.codePointAt(0) ?? 0) > 255 ? 13 : 7;
  return w;
}

const overlaps = (a: PlacedLabel, b: PlacedLabel): boolean =>
  a.leftPx < b.leftPx + b.widthPx && b.leftPx < a.leftPx + a.widthPx && a.topPx < b.topPx + b.heightPx && b.topPx < a.topPx + a.heightPx;

export function layoutLabels(candidates: readonly LabelCandidate[], widthPx: number, heightPx: number): PlacedLabel[] {
  const placed: PlacedLabel[] = [];
  const sorted = [...candidates].sort((a, b) => b.priority - a.priority || b.radiusPx - a.radiusPx);
  for (const c of sorted) {
    if (c.behind || !Number.isFinite(c.xPx) || !Number.isFinite(c.yPx)) continue;
    const w = estimateLabelWidthPx(c.text);
    const offset = Math.min(Math.max(c.radiusPx, 4), 200) * 0.7 + 6;
    const label: PlacedLabel = { id: c.id, text: c.text, leftPx: c.xPx + offset, topPx: c.yPx - offset - LABEL_HEIGHT_PX / 2, widthPx: w, heightPx: LABEL_HEIGHT_PX };
    const onScreen = label.leftPx + w > 0 && label.leftPx < widthPx && label.topPx + LABEL_HEIGHT_PX > 0 && label.topPx < heightPx;
    if (!onScreen) continue;
    if (placed.some((p) => overlaps(p, label))) continue;
    placed.push(label);
  }
  return placed;
}
