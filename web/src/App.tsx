import { useEffect, useMemo, useState } from 'react';
import { createCommandRunner, type CommandRunner, type FlyResult } from './app/commandRunner';
import { createSceneHub, type SceneHub } from './app/sceneHub';
import { useAppStore, type AppState } from './app/store';
import { useSimulationClock } from './app/useSimulationClock';
import type { EphemerisProvider, JdTdbRange } from './contracts/ephemeris';
import type { SceneCommand, SceneEvent } from './contracts/scene';
import { createEphemerisProvider } from './ephemeris';
import { SceneCanvas } from './render/SceneCanvas';
import { toContractEvent } from './render/sceneLogic';
import { detectWebGL } from './render/webgl';
import { fetchHealth } from './services/api';
import { ControlPanel, type BackendStatus } from './ui/ControlPanel';
import type { FlightAdapter, FlightResult } from './ui/flightAdapter';
import { useUiStore } from './ui/uiStore';

/**
 * 組裝根元件（負責人：A）。只負責接線，不放業務邏輯：
 *   星曆（C）→ store 的時間範圍；store → 正式 SceneController（B）；
 *   場景事件 → SceneHub → 指令執行器／UI（D）／測試介面；UI 與 AI 的指令都走同一個 CommandRunner。
 */

/** 所有天體 coverage 的交集；提供者沒有 coverage() 時不限制。 */
export function timeRangeOf(provider: EphemerisProvider): JdTdbRange | null {
  if (!provider.coverage) return null;
  let from = Number.NEGATIVE_INFINITY;
  let to = Number.POSITIVE_INFINITY;
  for (const b of provider.listBodies()) {
    const c = provider.coverage(b.id);
    if (!c) continue;
    from = Math.max(from, c.fromJdTdb);
    to = Math.min(to, c.toJdTdb);
  }
  return Number.isFinite(from) && Number.isFinite(to) && from <= to ? { fromJdTdb: from, toJdTdb: to } : null;
}

const REASON_TEXT: Record<string, string> = {
  superseded: '被新的目的地取代',
  'user-input': '使用者操作相機',
  'scale-changed': '切換尺度',
  reset: '重設相機',
  disposed: '場景已關閉',
  'unknown-body': '找不到天體',
  'out-of-range': '超出星曆有效範圍',
  timeout: '場景沒有回應',
  aborted: '已中止',
};

/** 把 CommandRunner 的真實飛行結果轉成 D 的 FlightAdapter 介面（只有真實 arrived 才是「已抵達」）。 */
export function toFlightResult(r: FlyResult): FlightResult {
  const why = r.reason ? `（${REASON_TEXT[r.reason] ?? r.reason}）` : '';
  switch (r.status) {
    case 'arrived':
      return { status: 'arrived', message: '已抵達' };
    case 'cancelled':
      return { status: 'cancelled', message: `飛行已取消${why}` };
    case 'failed':
      return { status: 'failed', message: `飛行失敗${why}` };
    case 'unverified':
      return { status: 'mock-applied', message: '場景尚未就緒：只切換焦點，未確認飛行完成' };
  }
}

export function App() {
  const [provider] = useState(createEphemerisProvider);
  const [webgl] = useState(() => detectWebGL());
  const [hub] = useState(createSceneHub);
  const [backend, setBackend] = useState<BackendStatus>({ state: 'checking' });
  const jdTdb = useAppStore((s) => s.simTimeJdTdb);
  const focusId = useAppStore((s) => s.focusId);
  const focusRequestId = useAppStore((s) => s.focusRequestId);
  const selectedId = useAppStore((s) => s.selectedId);
  const scaleMode = useAppStore((s) => s.scaleMode);
  const dispatch = useAppStore((s) => s.dispatch);
  const setTimeRange = useAppStore((s) => s.setTimeRange);
  const reduceMotion = useUiStore((s) => s.reduceMotion);
  useSimulationClock();

  const runner = useMemo(() => createCommandRunner({ provider, dispatch, scene: hub }), [provider, dispatch, hub]);
  const flight = useMemo<FlightAdapter>(
    () => ({ kind: 'scene', fly: async (bodyId, signal) => toFlightResult(await runner.fly(bodyId, signal)) }),
    [runner],
  );

  useEffect(() => setTimeRange(timeRangeOf(provider)), [provider, setTimeRange]);
  useEffect(() => installTestInterface(hub, runner), [hub, runner]);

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
        focusRequestId={focusRequestId}
        selectedId={selectedId}
        scaleMode={scaleMode}
        reducedMotion={reduceMotion}
        onSelectBody={(bodyId) => dispatch({ type: 'select', bodyId })}
        onSceneEvent={(e) => {
          const event = toContractEvent(e);
          if (event) hub.emit(event);
        }}
        onController={(c) => hub.attach(c)}
      />
      <ControlPanel provider={provider} webgl={webgl} backend={backend} flight={flight} />
    </div>
  );
}

/**
 * 開發／自動化測試介面（只在 dev server，正式建置不存在）：
 * 讓 D 的正式 UI 完成前，也能以真實場景驗證 FlyTo、取消、失敗、相機事件與時間範圍。
 */
export interface AstroTestInterface {
  run: CommandRunner['run'];
  fly: CommandRunner['fly'];
  sceneCommand(command: SceneCommand): void;
  events(): readonly SceneEvent[];
  state(): AppState;
  isSceneLive(): boolean;
}

declare global {
  interface Window {
    __ASTRO_TEST__?: AstroTestInterface;
  }
}

function installTestInterface(hub: SceneHub, runner: CommandRunner): (() => void) | undefined {
  if (!import.meta.env.DEV) return undefined;
  const log: SceneEvent[] = [];
  const unsubscribe = hub.subscribe((e) => {
    if (e.type === 'camera') return; // 4 Hz，太多；需要時用 hub.lastCamera
    log.push(e);
    if (log.length > 200) log.shift();
  });
  window.__ASTRO_TEST__ = {
    run: runner.run,
    fly: runner.fly,
    sceneCommand: (c) => hub.command(c),
    events: () => [...log, ...(hub.lastCamera() ? [hub.lastCamera()!] : [])],
    state: () => {
      const { dispatch: _d, tick: _t, setTimeRange: _s, ...state } = useAppStore.getState();
      return state;
    },
    isSceneLive: () => hub.isLive(),
  };
  return () => {
    unsubscribe();
    delete window.__ASTRO_TEST__;
  };
}
