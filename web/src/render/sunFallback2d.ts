/**
 * 獨立 2D 降級（TECHNICAL_DESIGN §7.1）：WebGL 無法建立時，以 Canvas2D 畫出太陽示意圖，
 * 完全不依賴 WebGL。**示意圖（concept）**，不是即時場景；其餘探索功能請見錯誤訊息。
 * 回傳是否成功繪製（canvas 已被 WebGL 佔用或無 2D context 時為 false）。
 */
export function drawSunFallback2d(canvas: HTMLCanvasElement, label = '示意圖（2D 降級，非即時渲染）'): boolean {
  let g: CanvasRenderingContext2D | null = null;
  try {
    g = canvas.getContext('2d');
  } catch {
    return false;
  }
  if (!g) return false;
  const w = canvas.width || canvas.clientWidth || 640;
  const h = canvas.height || canvas.clientHeight || 360;
  canvas.width = w;
  canvas.height = h;
  g.fillStyle = '#05070d';
  g.fillRect(0, 0, w, h);
  const cx = w / 2;
  const cy = h / 2;
  const r = Math.min(w, h) * 0.28;
  const halo = g.createRadialGradient(cx, cy, r * 0.9, cx, cy, r * 2.2);
  halo.addColorStop(0, 'rgba(255,170,60,0.45)');
  halo.addColorStop(1, 'rgba(255,120,20,0)');
  g.fillStyle = halo;
  g.fillRect(0, 0, w, h);
  const disc = g.createRadialGradient(cx, cy, 0, cx, cy, r);
  disc.addColorStop(0, '#fff1c2');
  disc.addColorStop(0.6, '#ffb23a');
  disc.addColorStop(1, '#c4540b'); // 肢體昏暗（示意）
  g.fillStyle = disc;
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#cfd8e8';
  g.font = '14px system-ui, "Microsoft JhengHei", sans-serif';
  g.textAlign = 'center';
  g.fillText(label, cx, h - 24);
  return true;
}
