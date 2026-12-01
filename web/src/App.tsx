import { useEffect, useState } from 'react';
import { useAppStore } from './app/store';
import { useSimulationClock } from './app/useSimulationClock';
import { createEphemerisProvider } from './ephemeris';
import { SceneCanvas } from './render/SceneCanvas';
import { detectWebGL } from './render/webgl';
import { fetchHealth } from './services/api';
import { ControlPanel, type BackendStatus } from './ui/ControlPanel';

/**
 * 組裝根元件（負責人：A）。只負責把各模組接在一起，不放業務邏輯：
 * 星曆（C）→ 場景（B）／面板（D），狀態一律來自 app/store。
 */
export function App() {
  const [provider] = useState(createEphemerisProvider);
  const [webgl] = useState(() => detectWebGL());
  const [backend, setBackend] = useState<BackendStatus>({ state: 'checking' });
  const jdTdb = useAppStore((s) => s.simTimeJdTdb);
  const focusId = useAppStore((s) => s.focusId);
  const scaleMode = useAppStore((s) => s.scaleMode);
  const dispatch = useAppStore((s) => s.dispatch);
  useSimulationClock();

  useEffect(() => {
    const ctrl = new AbortController();
    fetchHealth(ctrl.signal).then((health) => {
      if (!ctrl.signal.aborted) setBackend(health ? { state: 'online', health } : { state: 'offline' });
    });
    return () => ctrl.abort();
  }, []);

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
      <SceneCanvas
        provider={provider}
        jdTdb={jdTdb}
        focusId={focusId}
        scaleMode={scaleMode}
        onSelectBody={(bodyId) => dispatch({ type: 'select', bodyId })}
      />
      <ControlPanel provider={provider} webgl={webgl} backend={backend} />
    </div>
  );
}
