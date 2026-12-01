import { useCallback, useEffect, useState } from 'react';
import type { BodyId } from './core/types';
import { MOCK_BODIES } from './data/mockBodies';
import { SceneCanvas, type RenderStats } from './render/SceneCanvas';
import type { ScaleMode } from './render/renderSpace';
import { detectWebGL } from './render/webgl';
import { fetchHealth, type HealthResponse } from './services/api';

type BackendState = 'checking' | 'online' | 'offline';

export function App() {
  const [webgl] = useState(() => detectWebGL());
  const [focusId, setFocusId] = useState<BodyId>('earth');
  const [scaleMode, setScaleMode] = useState<ScaleMode>('display');
  const [stats, setStats] = useState<RenderStats | null>(null);
  const [backend, setBackend] = useState<BackendState>('checking');
  const [health, setHealth] = useState<HealthResponse | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    fetchHealth(ctrl.signal).then((h) => {
      if (ctrl.signal.aborted) return;
      setHealth(h);
      setBackend(h ? 'online' : 'offline');
    });
    return () => ctrl.abort();
  }, []);

  const onStats = useCallback((s: RenderStats) => setStats(s), []);

  if (!webgl.webgl1) {
    return (
      <main className="fallback">
        <h1>無法啟用 WebGL</h1>
        <p>請確認瀏覽器已開啟硬體加速，或改用最新版 Chrome / Edge / Firefox。</p>
      </main>
    );
  }

  return (
    <div className="app">
      <SceneCanvas focusId={focusId} scaleMode={scaleMode} onStats={onStats} />
      <aside className="panel" aria-label="狀態面板">
        <h1>天文地圖 · Phase 0</h1>
        <label>
          焦點天體
          <select value={focusId} onChange={(e) => setFocusId(e.target.value)} data-testid="focus-select">
            {MOCK_BODIES.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name.zhTW}
              </option>
            ))}
          </select>
        </label>
        <label>
          尺度
          <select value={scaleMode} onChange={(e) => setScaleMode(e.target.value as ScaleMode)} data-testid="scale-select">
            <option value="display">展示尺度</option>
            <option value="real">真實尺度</option>
          </select>
        </label>
        <dl>
          <dt>WebGL</dt>
          <dd data-testid="webgl-status">{webgl.webgl2 ? 'WebGL 2' : 'WebGL 1'}</dd>
          <dt>GPU</dt>
          <dd>{stats?.renderer ?? webgl.renderer ?? '—'}</dd>
          <dt>已繪製幀數</dt>
          <dd data-testid="frame-count">{stats?.frames ?? 0}</dd>
          <dt>後端</dt>
          <dd data-testid="backend-status">
            {backend === 'checking' && '檢查中…'}
            {backend === 'online' && `連線（${health?.service} v${health?.version}）`}
            {backend === 'offline' && '離線（前端仍可運作）'}
          </dd>
        </dl>
        <p className="note">資料為 J2000.0 靜態 Mock，非即時位置。</p>
      </aside>
    </div>
  );
}
