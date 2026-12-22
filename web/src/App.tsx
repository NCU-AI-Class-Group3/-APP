import { useEffect, useMemo, useState } from 'react';
import { createCommandRunner, type CommandRunner } from './app/commandRunner';
import { createSceneHub, type SceneHub } from './app/sceneHub';
import { useAppStore, type AppState } from './app/store';
import { useSimulationClock } from './app/useSimulationClock';
import type { EphemerisProvider, JdTdbRange } from './contracts/ephemeris';
import type { SceneCommand, SceneEvent } from './contracts/scene';
import { createEphemerisProvider } from './ephemeris';
import { ExtensibleProvider } from './ephemeris/extensible';
import { SceneCanvas } from './render/SceneCanvas';
import type { RenderSceneController } from './render/sceneController';
import { toContractEvent } from './render/sceneLogic';
import { detectWebGL } from './render/webgl';
import { fetchHealth } from './services/api';
import { ControlPanel, type BackendStatus } from './ui/ControlPanel';
import { useUiStore } from './ui/uiStore';
import { SpaceLabHost } from './spacelab/SpaceLabHost';

/**
 * 組裝根元件（負責人：A）。只負責接線，不放業務邏輯：
 *   星曆（C）→ store 的時間範圍；store → 正式 SceneController（B）；
 *   場景事件 → SceneHub → D 的 ControlPanel（`scene` prop：FlightTracker、相機狀態與指令）／測試介面。
 *   UI 與 AI 的指令都經 D 的 command executor → dispatch(Command) → 場景 → 同一 requestId 的 flight 事件；
 *   CommandRunner 是同一流程的程式介面（測試介面與非 UI 呼叫端使用）。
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

export function App() {
  const [provider] = useState(() => new ExtensibleProvider(createEphemerisProvider()));
  const [webgl] = useState(() => detectWebGL());
  const [hub] = useState(createSceneHub);
  const [backend, setBackend] = useState<BackendStatus>({ state: 'checking' });
  // SpaceLab 的場景圖層（磁力線等）直接使用同一個正式控制器；不建立第二套
  const [catalogNote, setCatalogNote] = useState('（擴充天體目錄載入中，完成後會自動更新）');
  const [controller, setController] = useState<RenderSceneController | null>(null);
  // App 每幀都會重繪（訂閱模擬時間）：scene 物件必須是穩定參考，否則開啟中的 SpaceLab 頁面會每幀重新渲染
  const labScene = useMemo(() => ({ controller }), [controller]);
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

  useEffect(() => setTimeRange(timeRangeOf(provider)), [provider, setTimeRange]);
  // Batch E–G：統一世界（擴充目錄、行星外觀、探索介面）動態載入，不進首屏 chunk。
  // 載入失敗時維持原本的 10 個天體並自動重試（間隔 2→30 秒）；成功後 provider 通知 UI 更新清單
  useEffect(() => {
    if (!controller) return;
    let off: (() => void) | undefined;
    let dead = false;
    let timer = 0;
    let delayMs = 2000;
    const load = (): void => {
      import('./world/install').then(
        (m) => {
          if (dead) return;
          setCatalogNote('');
          off = m.installWorld(provider, controller);
        },
        () => {
          if (dead) return;
          setCatalogNote('（擴充天體目錄載入失敗，正在重試）');
          timer = window.setTimeout(load, delayMs);
          delayMs = Math.min(30000, delayMs * 2);
        },
      );
    };
    load();
    return () => {
      dead = true;
      clearTimeout(timer);
      off?.();
    };
  }, [provider, controller]);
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
        onController={(c) => {
          hub.attach(c);
          setController(c);
        }}
      />
      <ControlPanel provider={provider} webgl={webgl} backend={backend} scene={hub} catalogNote={catalogNote} />
      <SpaceLabHost scene={labScene} />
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
