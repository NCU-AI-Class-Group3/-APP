import { useEffect, useState } from 'react';
import { useAppStore } from '../app/store';
import type { ScaleMode } from '../contracts/commands';
import type { EphemerisProvider } from '../contracts/ephemeris';
import type { HealthResponse } from '../contracts/api';
import { julianDateTdbToDate, SECONDS_PER_DAY } from '../core/time';
import type { WebGLSupport } from '../render/webgl';

/**
 * 控制面板（負責人：D）。只讀取 store，所有變更都以 Command dispatch。
 * Phase 0 為工程測試用面板；正式 UI/UX 由 D 在 Phase 1 起重新設計。
 */
export type BackendStatus = { state: 'checking' } | { state: 'offline' } | { state: 'online'; health: HealthResponse };

interface Props {
  provider: EphemerisProvider;
  webgl: WebGLSupport;
  backend: BackendStatus;
}

const RATES: { label: string; daysPerSecond: number }[] = [
  { label: '即時', daysPerSecond: 1 / SECONDS_PER_DAY },
  { label: '1 小時/秒', daysPerSecond: 1 / 24 },
  { label: '1 天/秒', daysPerSecond: 1 },
  { label: '30 天/秒', daysPerSecond: 30 },
];

export function ControlPanel({ provider, webgl, backend }: Props) {
  const focusId = useAppStore((s) => s.focusId);
  const scaleMode = useAppStore((s) => s.scaleMode);
  const paused = useAppStore((s) => s.paused);
  const rate = useAppStore((s) => s.timeRateDaysPerSecond);
  const jdTdb = useAppStore((s) => s.simTimeJdTdb);
  const dispatch = useAppStore((s) => s.dispatch);
  const frames = useDebugFrames();

  const utc = julianDateTdbToDate(jdTdb);

  return (
    <aside className="panel" aria-label="控制面板">
      <h1>天文地圖 · Phase 0</h1>
      <label>
        焦點天體
        <select value={focusId} onChange={(e) => dispatch({ type: 'focus', bodyId: e.target.value })} data-testid="focus-select">
          {provider.listBodies().map((b) => (
            <option key={b.id} value={b.id}>
              {b.name.zhTW}
            </option>
          ))}
        </select>
      </label>
      <label>
        尺度
        <select
          value={scaleMode}
          onChange={(e) => dispatch({ type: 'setScale', mode: e.target.value as ScaleMode })}
          data-testid="scale-select"
        >
          <option value="display">展示尺度</option>
          <option value="real">真實尺度</option>
        </select>
      </label>
      <label>
        時間流速
        <select
          value={rate}
          onChange={(e) => dispatch({ type: 'setTimeRate', daysPerSecond: Number(e.target.value) })}
          data-testid="rate-select"
        >
          {RATES.map((r) => (
            <option key={r.label} value={r.daysPerSecond}>
              {r.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span data-testid="sim-time">{utc.toISOString().slice(0, 19).replace('T', ' ')} UTC</span>
        <button type="button" onClick={() => dispatch({ type: 'setPaused', paused: !paused })} data-testid="pause-button">
          {paused ? '播放' : '暫停'}
        </button>
      </label>
      <dl>
        <dt>WebGL</dt>
        <dd data-testid="webgl-status">{webgl.webgl2 ? 'WebGL 2' : 'WebGL 1'}</dd>
        <dt>GPU</dt>
        <dd>{webgl.renderer ?? '—'}</dd>
        <dt>已繪製幀數</dt>
        <dd data-testid="frame-count">{frames}</dd>
        <dt>星曆</dt>
        <dd data-testid="provider-id">{provider.id}</dd>
        <dt>後端</dt>
        <dd data-testid="backend-status">
          {backend.state === 'checking' && '檢查中…'}
          {backend.state === 'online' && `連線（${backend.health.service} v${backend.health.version}）`}
          {backend.state === 'offline' && '離線（前端仍可運作）'}
        </dd>
      </dl>
      <p className="note">星曆為 Mock 圓軌道，非真實位置。</p>
    </aside>
  );
}

function useDebugFrames(): number {
  const [frames, setFrames] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setFrames(window.__ASTRO_DEBUG__?.frames ?? 0), 1000);
    return () => window.clearInterval(id);
  }, []);
  return frames;
}
