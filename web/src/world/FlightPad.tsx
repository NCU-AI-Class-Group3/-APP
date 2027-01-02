import { useEffect, useState, useSyncExternalStore } from 'react';
import { useAppStore } from '../app/store';
import type { WorldApi } from './install';
import { formatDistanceKm, nearestBody } from './worldState';

/**
 * 自由飛行面板（Batch E2）：六自由度的螢幕控制（觸控／滑鼠可用）、最近目標與距離、滾轉角、速度倍率與操作說明。
 * 按住方向鈕移動，放開即停；與鍵盤共用同一組按鍵狀態。輸入框、聊天與作答時鍵盤快捷鍵自動停用（既有輸入防護）。
 */
const HOLD: ReadonlyArray<{ key: string; label: string; aria: string; area: string }> = [
  { key: 'w', label: '▲', aria: '前進（W）', area: 'f' },
  { key: 's', label: '▼', aria: '後退（S）', area: 'b' },
  { key: 'a', label: '◀', aria: '左移（A）', area: 'l' },
  { key: 'd', label: '▶', aria: '右移（D）', area: 'r' },
  { key: 'e', label: '⤒', aria: '上升（E）', area: 'u' },
  { key: 'q', label: '⤓', aria: '下降（Q）', area: 'd' },
  { key: 'z', label: '↺', aria: '向左滾轉（Z）', area: 'rl' },
  { key: 'c', label: '↻', aria: '向右滾轉（C）', area: 'rr' },
];

/**
 * 收合狀態（L：面板不遮擋場景）。由程式帶著飛（跟隨 CME、飛到活動區／極區）時自動收成一列，讓出畫面中央；
 * 使用者自己進入自由飛行時展開。退出自由飛行後重設為展開。
 */
let collapsed = false;
const subs = new Set<() => void>();
export function setFlightPadCollapsed(v: boolean): void {
  if (collapsed === v) return;
  collapsed = v;
  subs.forEach((f) => f());
}
const subscribe = (f: () => void): (() => void) => {
  subs.add(f);
  return () => subs.delete(f);
};

export const FLIGHT_CSS = `
.wf-mini{position:fixed;z-index:30;left:50%;bottom:128px;transform:translateX(-50%);display:flex;align-items:center;gap:8px;max-width:calc(100vw - 24px);background:rgba(11,16,27,.88);border:1px solid #4cc9f0;border-radius:999px;padding:4px 6px 4px 12px;color:#d5deee;font-size:12px}
.wf-mini button{min-height:32px;padding:4px 10px;border-radius:999px;border:1px solid #2a3550;background:#141c2e;color:#e8eef8;font:inherit;cursor:pointer}
.wf-mini button:focus-visible{outline:2px solid #ffb703;outline-offset:2px}
@media (max-height:520px){.wf-mini{bottom:8px}}
/* 固定在場景下緣中央：探索面板展開時也不會被擠出視窗（N：1280×720 時原本會超出上緣） */
.wf-pad{position:fixed;z-index:30;left:50%;bottom:128px;transform:translateX(-50%);width:min(340px,calc(100vw - 24px));max-height:calc(100vh - 200px);overflow-y:auto;background:rgba(11,16,27,.9);border:1px solid #4cc9f0;border-radius:12px;padding:10px 12px}
@media (max-height:520px){.wf-pad{bottom:8px;max-height:calc(100vh - 16px)}}
/* 較矮的桌機視窗：改成寬而矮的兩欄，畫面中央的目標不被面板蓋住 */
@media (max-height:1000px) and (min-width:760px){
.wf-pad{width:min(700px,calc(100vw - 24px));bottom:92px;display:grid;grid-template-columns:230px 1fr;column-gap:14px;align-items:start;padding:8px 12px}
.wf-pad h2,.wf-pad .wf-help{grid-column:1/-1}
.wf-pad .wf-grid{grid-row:2/4;grid-column:1}
.wf-pad .wf-row{grid-column:2;margin-top:0}
.wf-pad .wf-read{grid-column:2;margin-top:4px;line-height:1.45}
.wf-pad .wf-row button{min-height:36px;padding:4px 8px}
}
.wf-pad h2{font-size:13px;letter-spacing:.06em;color:#aebbd0;margin:0 0 6px}
.wf-grid{display:grid;grid-template-columns:repeat(5,1fr);grid-template-areas:"rl f rr u ." "l b r d .";gap:6px}
.wf-grid button,.wf-row button{min-height:40px;border-radius:8px;border:1px solid #2a3550;background:#141c2e;color:#e8eef8;font:inherit;cursor:pointer;touch-action:none;user-select:none}
.wf-grid button:active,.wf-grid button[data-down="true"]{background:#4cc9f0;color:#04121a}
.wf-row{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}
.wf-row button{padding:6px 10px}
.wf-pad button:focus-visible{outline:2px solid #ffb703;outline-offset:2px}
.wf-read{margin:8px 0 0;color:#d5deee;font-size:12px;line-height:1.6;font-variant-numeric:tabular-nums}
.wf-help{color:#aebbd0;font-size:12px;line-height:1.55;margin:6px 0 0}
.wf-help kbd{display:inline-block;min-width:16px;padding:0 4px;border:1px solid #3b4a6b;border-radius:4px;background:#0b101b;color:#e8eef8;font:11px ui-monospace,monospace;text-align:center}
`;

export function FlightPad({ api }: { api: WorldApi }) {
  const [, tick] = useState(0);
  const [help, setHelp] = useState(false);
  const mini = useSyncExternalStore(subscribe, () => collapsed, () => false);
  const c = api.controller;
  // 讀值每 250 ms 更新（不訂閱每幀）
  useEffect(() => {
    const t = window.setInterval(() => tick((n) => n + 1), 250);
    return () => {
      window.clearInterval(t);
      c.stopFlight();
      setFlightPadCollapsed(false);
    };
  }, [c]);
  const f = c.getFlightState();
  const display = useAppStore((st) => st.scaleMode) === 'display';
  const near = nearestBody();
  const hold = (key: string) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.currentTarget.setPointerCapture?.(e.pointerId);
      e.currentTarget.dataset['down'] = 'true';
      c.setFlyKey(key, true);
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.currentTarget.dataset['down'] = 'false';
      c.setFlyKey(key, false);
    },
    onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.currentTarget.dataset['down'] = 'false';
      c.setFlyKey(key, false);
    },
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'Enter') c.setFlyKey(key, true);
    },
    onKeyUp: () => c.setFlyKey(key, false),
    onBlur: () => c.setFlyKey(key, false),
  });
  const rig = c.getCameraRig();
  const speed = (factor: number) => c.command({ type: 'setFlySpeedScale', scale: Math.min(10, Math.max(0.1, (f?.speedScale ?? 1) * factor)) });
  if (mini) {
    return (
      <section className="wf-mini" aria-label="自由飛行控制（已收合）" data-testid="flight-pad-mini">
        <span role="status" data-testid="flight-readout">自由飛行中{near ? `・最近：${near.name}` : ''}（鍵盤 WASD／EQ 仍可用）</span>
        <button type="button" aria-expanded={false} onClick={() => setFlightPadCollapsed(false)} data-testid="flight-expand">展開控制</button>
        <button type="button" onClick={() => api.setCameraMode('orbit')} data-testid="flight-exit" title="退出並回到進入前的視角（Esc）">退出飛行</button>
      </section>
    );
  }
  return (
    <section className="wf-pad" aria-label="自由飛行控制" data-testid="flight-pad" data-roll={f ? f.rollDeg.toFixed(1) : ''} data-leveled={f?.leveled ? 'true' : 'false'}>
      <h2>自由飛行（六自由度）</h2>
      <div className="wf-grid" role="group" aria-label="按住移動">
        {HOLD.map((h) => (
          <button key={h.key} type="button" style={{ gridArea: h.area }} aria-label={h.aria} title={h.aria} data-testid={`flight-key-${h.key}`} {...hold(h.key)}>{h.label}</button>
        ))}
      </div>
      <div className="wf-row">
        <button type="button" data-testid="flight-level" onClick={() => rig.level()} title="水平復位（R）">水平復位</button>
        <button type="button" data-testid="flight-aim" onClick={() => rig.aimAtFocus()} title="對準目標（T）">對準目標</button>
        <button type="button" data-testid="flight-stop" onClick={() => c.stopFlight()} title="煞停（X）">煞停</button>
        <button type="button" data-testid="flight-slower" onClick={() => speed(1 / 1.5)} aria-label="減速（-）">慢</button>
        <button type="button" data-testid="flight-faster" onClick={() => speed(1.5)} aria-label="加速（=）">快</button>
        <button type="button" data-testid="flight-exit" onClick={() => api.setCameraMode('orbit')} title="退出並回到進入前的視角（Esc）">退出飛行</button>
        <button type="button" aria-expanded={help} onClick={() => setHelp((v) => !v)} data-testid="flight-help-toggle">操作說明</button>
        <button type="button" aria-expanded onClick={() => setFlightPadCollapsed(true)} data-testid="flight-collapse" title="收成一列，不擋畫面">收合</button>
      </div>
      <p className="wf-read" role="status" data-testid="flight-readout">
        最近目標：{near ? <><strong>{near.name}</strong>，距表面 {formatDistanceKm(near.surfaceKm)}{display ? '（展示尺度：畫面換算值，非真實高度）' : ''}</> : '—'}
        <br />
        滾轉 {f ? `${f.rollDeg.toFixed(0)}°` : '—'}{f?.leveled ? '（水平鎖定）' : '（全自由）'}・速度倍率 ×{(f?.speedScale ?? 1).toFixed(2)}・速度隨離表面距離自動調整
      </p>
      {help && (
        <p className="wf-help" data-testid="flight-help">
          <kbd>W</kbd><kbd>S</kbd> 前後・<kbd>A</kbd><kbd>D</kbd> 左右・<kbd>E</kbd><kbd>Q</kbd> 升降・<kbd>Z</kbd><kbd>C</kbd> 滾轉・拖曳畫面轉視角（俯仰／偏航）
          <br />
          <kbd>Shift</kbd> 加速 5 倍・<kbd>-</kbd><kbd>=</kbd> 調速・<kbd>R</kbd> 水平復位・<kbd>T</kbd> 對準目標・<kbd>X</kbd> 煞停・<kbd>Esc</kbd> 或 <kbd>F</kbd> 退出並回到進入前的視角
          <br />
          所有移動都沿相機自己的軸。沒有滾轉時地平線保持水平；滾轉後偏航與俯仰改繞相機軸，可越過頭頂不翻轉。相機不會飛進天體內部；輸入文字時快捷鍵自動停用。
        </p>
      )}
    </section>
  );
}
