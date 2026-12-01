import { StrictMode, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { ScaleMode } from '../../contracts/commands';
import { dateToJulianDateTdb } from '../../core/time';
import { KeplerReferenceProvider } from '../ephemerisReference/keplerProvider';
import { SceneCanvas } from '../SceneCanvas';

/**
 * B 的獨立 3D 測試畫面（開發用；以 `/src/render/dev/harness.html` 開啟，不在 production build 內）。
 * 目的：在 C 的正式星曆（astronomy-engine）完成前，用八大行星的 Kepler 參考 Provider 驗證場景；
 * 不改動 A 的 App、C 的 ephemeris、D 的 UI。狀態放在本檔的 React state，並暴露 window.__HARNESS__ 供自動化驗證。
 */
function Harness() {
  const provider = useMemo(() => new KeplerReferenceProvider(), []);
  const [jdTdb, setJdTdb] = useState(() => dateToJulianDateTdb(new Date()));
  const [rate, setRate] = useState(1); // 天／秒
  const [focusId, setFocusId] = useState('earth');
  const [scaleMode, setScaleMode] = useState<ScaleMode>('display');
  const [picked, setPicked] = useState<string | null>(null);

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
    window.__HARNESS__ = { setFocusId, setScaleMode, setRate, setJdTdb, getPicked: () => picked };
  });

  return (
    <div className="app">
      <SceneCanvas provider={provider} jdTdb={jdTdb} focusId={focusId} scaleMode={scaleMode} onSelectBody={(id) => { setPicked(id); }} />
      <div id="hud">{`harness | provider ${provider.id} | focus ${focusId} | scale ${scaleMode} | rate ${rate} d/s | picked ${picked ?? '-'}`}</div>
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
      getPicked: () => string | null;
    };
  }
}

const root = document.getElementById('root');
if (root) createRoot(root).render(<StrictMode><Harness /></StrictMode>);
