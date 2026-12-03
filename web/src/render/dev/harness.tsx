import { StrictMode, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { ScaleMode } from '../../contracts/commands';
import { dateToJulianDateTdb } from '../../core/time';
import { createEphemerisProvider } from '../../ephemeris';
import { KeplerReferenceProvider } from '../ephemerisReference/keplerProvider';
import { SceneCanvas } from '../SceneCanvas';
import type { RenderSceneController } from '../sceneController';
import type { RenderSceneEvent, SceneCommand } from '../sceneLogic';

/**
 * B 的獨立 3D 測試畫面（開發用；以 `/src/render/dev/harness.html` 開啟，不在 production build 內）。
 * 用途：驗證 SceneController 的延伸 API（選取高亮、飛行事件、相機模式、速度、軌道／標籤、減少動態），
 * 因為 A 的 App 與 D 的 UI 目前沒有這些 props。`?provider=official` 使用 C 的正式 Provider（若分支已合併），預設為 Kepler 參考 Provider（九天體）。
 * 狀態放在本檔的 React state，並暴露 window.__HARNESS__ 供自動化驗證。
 */
function Harness() {
  const useOfficial = new URLSearchParams(location.search).get('provider') === 'official';
  const provider = useMemo(() => (useOfficial ? createEphemerisProvider() : new KeplerReferenceProvider()), [useOfficial]);
  const [jdTdb, setJdTdb] = useState(() => dateToJulianDateTdb(new Date()));
  const [rate, setRate] = useState(1); // 天／秒
  const [focusId, setFocusId] = useState('earth');
  const [scaleMode, setScaleMode] = useState<ScaleMode>('display');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reducedMotion, setReducedMotion] = useState(false);
  const events = useRef<RenderSceneEvent[]>([]);
  const controller = useRef<RenderSceneController | null>(null);

  useEffect(() => {
    let last = performance.now();
    let id = requestAnimationFrame(function loop(now) {
      const dt = Math.min((now - last) / 1000, 0.25);
      last = now;
      setJdTdb((j) => j + dt * rate);
      id = requestAnimationFrame(loop);
    });
    return () => cancelAnimationFrame(id);
  }, [rate]);

  useEffect(() => {
    window.__HARNESS__ = {
      setFocusId,
      setScaleMode,
      setRate,
      setJdTdb,
      setSelectedId,
      setReducedMotion,
      command: (c) => controller.current?.command(c),
      events: () => events.current,
      clearEvents: () => {
        events.current = [];
      },
      bodyIds: () => provider.listBodies().map((b) => b.id),
      providerId: provider.id,
    };
  });

  return (
    <div className="app">
      <SceneCanvas
        provider={provider}
        jdTdb={jdTdb}
        focusId={focusId}
        scaleMode={scaleMode}
        selectedId={selectedId}
        reducedMotion={reducedMotion}
        onSelectBody={(id) => setSelectedId(id)}
        onSceneEvent={(e) => {
          events.current.push(e);
        }}
        onController={(c) => {
          controller.current = c;
        }}
      />
      <div id="hud">{`harness | provider ${provider.id} | focus ${focusId} | selected ${selectedId ?? '-'} | scale ${scaleMode} | rate ${rate} d/s`}</div>
    </div>
  );
}

declare global {
  interface Window {
    __HARNESS__?: {
      setFocusId: (id: string) => void;
      setScaleMode: (m: ScaleMode) => void;
      setRate: (r: number) => void;
      setJdTdb: (jd: number) => void;
      setSelectedId: (id: string | null) => void;
      setReducedMotion: (v: boolean) => void;
      command: (c: SceneCommand) => void;
      events: () => RenderSceneEvent[];
      clearEvents: () => void;
      bodyIds: () => string[];
      providerId: string;
    };
  }
}

const root = document.getElementById('root');
if (root) createRoot(root).render(<StrictMode><Harness /></StrictMode>);
