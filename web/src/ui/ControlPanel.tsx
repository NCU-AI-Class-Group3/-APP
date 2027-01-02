import { Component, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ErrorInfo, type ReactNode } from 'react';
import { useAppStore } from '../app/store';
import type { AiStatusResponse, SourceRef } from '../contracts/api';
import type { EphemerisProvider } from '../contracts/ephemeris';
import type { CameraMode } from '../contracts/scene';
import type { WebGLSupport } from '../render/webgl';
import { postChatResult } from '../services/api';
import { AiPanel, type ChatFn } from './AiPanel';
import type { BackendStatus } from './backendStatus';
import { BodyList } from './BodyList';
import { CameraBar } from './CameraBar';
import { coverageOf, rangeStatus, rangeText, safeIsoDate } from './ephemerisProfile';
import { selectTimeLimit } from './storeCompat';
import { createCommandExecutor, reasonText, startFocus, type ExecutorDeps } from './flightAdapter';
import { FlightTracker, type FlightRequestStatus } from './flightTracker';
import { InfoPanel } from './InfoPanel';
import type { ReferencePanel as ReferencePanelType } from './ReferencePanel';
import { NULL_BRIDGE, type SceneBridge } from './sceneBridge';
import { SettingsDialog } from './SettingsDialog';
import { TimeBar } from './TimeBar';
import { TopBar } from './TopBar';
import { useUiStore } from './uiStore';

export type { BackendStatus } from './backendStatus';

/**
 * 控制面板（負責人：D）。只讀取 app/store，所有狀態變更都以 Command dispatch；
 * 覆蓋層容器 pointer-events: none，只有面板本身可互動，3D 場景保持可操作。
 *
 * 場景整合（A 的 App 接線，見 docs/ui/A_WIRING.md）：傳入 `scene`（createSceneBridge 的結果）後，
 * 相機控制與飛行事件使用真實 SceneController；未傳入時 UI 以 Mock 模式運作並明確標示。
 */
interface Props {
  provider: EphemerisProvider;
  webgl: WebGLSupport;
  backend: BackendStatus;
  scene?: SceneBridge;
  chat?: ChatFn;
  /** 擴充目錄尚未就緒時附在「找不到」後面的說明；空字串＝目錄完整。 */
  catalogNote?: string;
}

type Drawer = 'none' | 'bodies' | 'info' | 'camera';
const fixedCatalog = () => () => {};
const defaultChat: ChatFn = (request, signal) => postChatResult(request, { signal });

/** 區塊層級的錯誤邊界：單一面板出錯時不讓整個頁面失去操作能力。 */
class Boundary extends Component<{ name: string; children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  override componentDidCatch(_e: Error, _i: ErrorInfo) {
    /* 錯誤已顯示於介面；不另行上報 */
  }
  override render() {
    if (this.state.error) {
      return (
        <div className="ui-warn" role="alert" data-testid="boundary-error">
          「{this.props.name}」發生錯誤，已隔離。
          <button type="button" onClick={() => this.setState({ error: null })}>
            重試
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

/**
 * 對話框關閉後把焦點還給開啟它的按鈕——但只在焦點沒有去處時才做（E-05）。
 * dialog 的 close 事件是排入佇列的：事件送達前使用者可能已經把焦點放到別處（例如直接開始打字），
 * 這時再搶回焦點，下一個 Enter 會按到按鈕、把對話框重新打開。
 */
function restoreFocusAfterDialog(opener: HTMLElement | null): void {
  const active = document.activeElement;
  if (active && active !== document.body && !active.closest('dialog')) return;
  opener?.focus();
}

export function ControlPanel({ provider, webgl, backend, scene = NULL_BRIDGE, chat = defaultChat, catalogNote = '' }: Props) {
  const dispatch = useAppStore((s) => s.dispatch);
  const reduceMotion = useUiStore((s) => s.reduceMotion);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [referencesOpen, setReferencesOpen] = useState(false);
  // 參考資料對話框為獨立 chunk（首屏 JS 門檻）：第一次開啟才載入，之後保持掛載；失敗時關閉，再按一次即重試
  const [ReferencePanel, setReferencePanel] = useState<typeof ReferencePanelType | null>(null);
  useEffect(() => {
    if (!referencesOpen || ReferencePanel) return undefined;
    let on = true;
    import('./ReferencePanel').then((m) => on && setReferencePanel(() => m.ReferencePanel), () => on && setReferencesOpen(false));
    return () => {
      on = false;
    };
  }, [referencesOpen, ReferencePanel]);
  const [focusedSource, setFocusedSource] = useState<SourceRef | null>(null);
  const [aiStatus, setAiStatus] = useState<AiStatusResponse | null>(null);
  const [allowCloud, setAllowCloud] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [drawer, setDrawer] = useState<Drawer>('none');
  const [hintVisible, setHintVisible] = useState(true);
  const [cameraMode, setCameraMode] = useState<CameraMode>('orbit');
  const [altitudeKm, setAltitudeKm] = useState<number | null>(null);
  const [flight, setFlight] = useState<{ status: FlightRequestStatus | 'idle'; detail?: string }>({ status: 'idle' });
  const settingsBtn = useRef<HTMLButtonElement>(null);
  const referencesBtn = useRef<HTMLButtonElement>(null);
  // 目錄會在擴充模組載入後增加（provider 參考不變）：必須訂閱，不能以 provider 為相依快取（BUG-01）
  const bodies = useSyncExternalStore(provider.subscribe ?? fixedCatalog, () => provider.listBodies());
  const live = useSyncExternalStore(scene.subscribeLive, scene.isLive, scene.isLive);

  const tracker = useMemo(() => new FlightTracker(), []);
  useEffect(() => () => tracker.dispose(), [tracker]);
  const deps: ExecutorDeps = useMemo(() => ({ provider, dispatch, tracker, bridge: scene }), [provider, dispatch, tracker, scene]);
  const executor = useMemo(() => createCommandExecutor(deps), [deps]);

  // 場景事件 → 飛行追蹤與相機狀態。
  useEffect(() => {
    return scene.subscribe((e) => {
      tracker.handle(e);
      if (e.type === 'cameraMode') setCameraMode(e.mode);
      if (e.type === 'camera') {
        setCameraMode(e.mode);
        setAltitudeKm(e.altitudeKm);
      }
    });
  }, [scene, tracker]);
  useEffect(
    () =>
      tracker.subscribe((r) => {
        setFlight({ status: r.status, ...(r.status === 'cancelled' || r.status === 'failed' ? { detail: reasonText(r.reason) } : {}) });
      }),
    [tracker],
  );

  useEffect(() => {
    document.documentElement.toggleAttribute('data-reduce-motion', reduceMotion);
  }, [reduceMotion]);

  const selectedId = useAppStore((s) => s.selectedId);
  useEffect(() => {
    if (selectedId !== null) setHintVisible(false);
  }, [selectedId]);

  // 模擬時間是否超出星曆驗證範圍（以小時為單位訂閱）。
  useAppStore((s) => Math.floor(s.simTimeJdTdb * 24));
  const jd = useAppStore.getState().simTimeJdTdb;
  const timeLimit = useAppStore(selectTimeLimit);
  const range = rangeStatus(provider, jd);
  const covText = range.coverage ? rangeText(range.coverage) : null;
  const firstCov = coverageOf(provider, bodies[0]?.id ?? '');

  return (
    <div className="ui-root">
      <div className="ui-top-stack">
      <TopBar
        provider={provider}
        bodies={bodies}
        catalogNote={catalogNote}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenReferences={() => {
          setFocusedSource(null);
          setReferencesOpen(true);
        }}
        settingsButtonRef={settingsBtn}
        referencesButtonRef={referencesBtn}
      />

      {timeLimit && (
        <div className="ui-banner" role="status" data-testid="time-limit-banner" data-limit={timeLimit}>
          {`已到達星曆有效範圍的${timeLimit === 'start' ? '起點' : '終點'}${covText ? `（${covText}）` : ''}：模擬時間已停在邊界並自動暫停，不會外推。`}
        </div>
      )}
      {!timeLimit && !range.inRange && (
        <div className="ui-banner" role="status" data-testid="out-of-range-banner">
          {Number.isFinite(jd)
            ? `模擬日期 ${safeIsoDate(jd)} 超出星曆驗證範圍${covText ? `（${covText}）` : ''}：位置為未經驗證的外推結果。`
            : '模擬時間無效，星曆無法計算。請重新選擇日期。'}
        </div>
      )}
      </div>

      <div className="ui-drawer-toggles" role="group" aria-label="面板切換">
        <button type="button" aria-pressed={drawer === 'bodies'} onClick={() => setDrawer(drawer === 'bodies' ? 'none' : 'bodies')}>
          天體
        </button>
        <button type="button" aria-pressed={drawer === 'info'} onClick={() => setDrawer(drawer === 'info' ? 'none' : 'info')}>
          資訊 / AI
        </button>
        <button type="button" aria-pressed={drawer === 'camera'} onClick={() => setDrawer(drawer === 'camera' ? 'none' : 'camera')}>
          相機
        </button>
      </div>

      <aside className="ui-left" data-open={drawer === 'bodies'} aria-label="天體列表與探索模式">
        <Boundary name="天體列表">
          <BodyList bodies={bodies} />
        </Boundary>
      </aside>

      <aside className="ui-right" data-open={drawer === 'info'} aria-label="天體資訊與 AI 助手">
        <Boundary name="天體資訊">
          <InfoPanel
            provider={provider}
            flightStatus={flight.status}
            {...(flight.detail ? { flightDetail: flight.detail } : {})}
            onFly={(id) => void startFocus(deps, id).done}
          />
        </Boundary>
        <Boundary name="AI 助手">
          <AiPanel
            provider={provider}
            chat={chat}
            executor={executor}
            allowCloud={allowCloud}
            onAllowCloudChange={setAllowCloud}
            onAiStatusChange={setAiStatus}
            onBusyChange={setAiBusy}
            onOpenReferences={(source) => {
              setFocusedSource(source ?? null);
              setReferencesOpen(true);
            }}
          />
        </Boundary>
      </aside>

      {hintVisible && <div className="ui-hint">拖曳旋轉 · 滾輪縮放 · 點選天體</div>}
      <div className="ui-bottom-wrap">
        <TimeBar />
        <div className="ui-camera" data-open={drawer === 'camera'}>
          <CameraBar bridge={scene} live={live} cameraMode={cameraMode} altitudeKm={altitudeKm} />
        </div>
      </div>
      <SettingsDialog
        open={settingsOpen}
        onClose={() => {
          setSettingsOpen(false);
          restoreFocusAfterDialog(settingsBtn.current);
        }}
      />
      {ReferencePanel && <ReferencePanel
        open={referencesOpen}
        onClose={() => {
          setReferencesOpen(false);
          setFocusedSource(null);
          restoreFocusAfterDialog(referencesBtn.current);
        }}
        provider={provider}
        webgl={webgl}
        backend={backend}
        validatedRange={firstCov ? rangeText(firstCov) : null}
        sceneLive={live}
        aiStatus={aiStatus}
        allowCloud={allowCloud}
        aiBusy={aiBusy}
        onAllowCloudChange={setAllowCloud}
        focusedSource={focusedSource}
      />}
    </div>
  );
}
