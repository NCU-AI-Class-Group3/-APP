import { useEffect, useState } from 'react';
import type { WorldApi } from './install';
import { tripText, useNavigation, type Trip } from './navigation';

/**
 * 主畫面的導航列（E）：目前唯一一段航程的狀態（飛行中／已抵達／已取消／失敗）與「返回上一個位置」。
 * 內容直接讀 `useNavigation`（場景 flight 事件推進），和助教看到的是同一份狀態。結束的狀態 6 秒後收起。
 */
export const NAV_CSS = `
.wn-bar{position:fixed;z-index:8;left:50%;top:calc(var(--topbar-h,56px) + 112px);transform:translateX(-50%);display:flex;align-items:center;gap:8px;max-width:calc(100vw - 24px);box-sizing:border-box;padding:4px 6px 4px 14px;border-radius:99px;border:1px solid #2a3550;background:rgba(11,16,27,.92);color:#e8eef8;font-size:13px}
.wn-bar[data-status="running"]{border-color:#4cc9f0}
.wn-bar[data-status="cancelled"],.wn-bar[data-status="failed"]{border-color:#ffb703}
.wn-bar button{min-height:32px;padding:4px 10px;border-radius:99px;border:1px solid #2a3550;background:#141c2e;color:#e8eef8;font:inherit;cursor:pointer;white-space:nowrap}
.wn-bar button:focus-visible{outline:2px solid #ffb703;outline-offset:2px}
.wn-bar output{padding:6px 8px 6px 0}
`;

const SHOW_MS = 6000;

export function NavStatus({ api }: { api: WorldApi }) {
  const trip = useNavigation((s) => s.trip);
  const canBack = useNavigation((s) => s.history.length > 0);
  const [hidden, setHidden] = useState<Trip['id'] | null>(null);
  const key = trip && trip.status !== 'running' ? trip.id : null;
  useEffect(() => {
    if (key === null) return undefined;
    const t = window.setTimeout(() => setHidden(key), SHOW_MS);
    return () => window.clearTimeout(t);
  }, [key]);
  if (!trip || (trip.status !== 'running' && hidden === trip.id)) return null;
  return (
    <div className="wn-bar" data-testid="nav-status" data-status={trip.status} data-body={trip.bodyId}>
      <output aria-live="polite">{tripText(trip)}</output>
      {trip.status === 'running' ? (
        <button type="button" onClick={() => api.cancelFlight()} data-testid="nav-cancel">停在這裡</button>
      ) : (
        canBack && <button type="button" onClick={() => api.goBack()} data-testid="nav-back">↩ 返回上一個位置</button>
      )}
    </div>
  );
}
