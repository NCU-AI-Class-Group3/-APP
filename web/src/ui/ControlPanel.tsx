import { useEffect, useMemo, useRef, useState } from 'react';
import { useAppStore } from '../app/store';
import type { EphemerisProvider } from '../contracts/ephemeris';
import type { WebGLSupport } from '../render/webgl';
import { postChat } from '../services/api';
import { AiPanel, type ChatFn } from './AiPanel';
import type { BackendStatus } from './backendStatus';
import { BodyList } from './BodyList';
import { createCommandExecutor, createFocusOnlyAdapter, type FlightAdapter, type FlightStatus } from './flightAdapter';
import { InfoPanel } from './InfoPanel';
import { SettingsDialog } from './SettingsDialog';
import { TimeBar } from './TimeBar';
import { TopBar } from './TopBar';
import { useUiStore } from './uiStore';

export type { BackendStatus } from './backendStatus';

/**
 * 控制面板（負責人：D）— Phase 0 Integration：由獨立原型移植的正式 UI。
 * 只讀取 app/store，所有狀態變更都以 Command dispatch；覆蓋層容器 pointer-events: none，
 * 只有面板本身可互動，3D 場景保持可操作。
 *
 * 可選 props（flight、chat）供測試與日後接上真實 Scene API／AI 使用；App（A）目前只傳前三個。
 */
interface Props {
  provider: EphemerisProvider;
  webgl: WebGLSupport;
  backend: BackendStatus;
  flight?: FlightAdapter;
  chat?: ChatFn;
}

type Drawer = 'none' | 'bodies' | 'info';

export function ControlPanel({ provider, webgl, backend, flight, chat = postChat }: Props) {
  const dispatch = useAppStore((s) => s.dispatch);
  const reduceMotion = useUiStore((s) => s.reduceMotion);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [drawer, setDrawer] = useState<Drawer>('none');
  const [flightStatus, setFlightStatus] = useState<FlightStatus>('idle');
  const [hintVisible, setHintVisible] = useState(true);
  const settingsBtn = useRef<HTMLButtonElement>(null);
  const bodies = useMemo(() => provider.listBodies(), [provider]);

  const adapter = useMemo(() => flight ?? createFocusOnlyAdapter(provider, dispatch), [flight, provider, dispatch]);
  const executor = useMemo(() => createCommandExecutor(provider, dispatch, adapter), [provider, dispatch, adapter]);

  useEffect(() => {
    document.documentElement.toggleAttribute('data-reduce-motion', reduceMotion);
  }, [reduceMotion]);

  const selectedId = useAppStore((s) => s.selectedId);
  useEffect(() => {
    if (selectedId !== null) setHintVisible(false);
  }, [selectedId]);

  const fly = async (bodyId: string) => {
    setFlightStatus('running');
    const r = await adapter.fly(bodyId);
    setFlightStatus(r.status);
  };

  return (
    <div className="ui-root">
      <TopBar bodies={bodies} onOpenSettings={() => setSettingsOpen(true)} settingsButtonRef={settingsBtn} />

      <div className="ui-drawer-toggles" role="group" aria-label="面板切換">
        <button type="button" aria-pressed={drawer === 'bodies'} onClick={() => setDrawer(drawer === 'bodies' ? 'none' : 'bodies')}>
          天體
        </button>
        <button type="button" aria-pressed={drawer === 'info'} onClick={() => setDrawer(drawer === 'info' ? 'none' : 'info')}>
          資訊 / AI
        </button>
      </div>

      <aside className="ui-left" data-open={drawer === 'bodies'} aria-label="天體列表與探索模式">
        <BodyList bodies={bodies} />
      </aside>

      <aside className="ui-right" data-open={drawer === 'info'} aria-label="天體資訊與 AI 助手">
        <InfoPanel provider={provider} flightStatus={flightStatus} onFly={(id) => void fly(id)} />
        <AiPanel chat={chat} executor={executor} />
      </aside>

      {hintVisible && <div className="ui-hint">拖曳旋轉 · 滾輪縮放 · 點選天體</div>}
      <TimeBar />
      <SettingsDialog
        open={settingsOpen}
        onClose={() => {
          setSettingsOpen(false);
          settingsBtn.current?.focus();
        }}
        provider={provider}
        webgl={webgl}
        backend={backend}
      />
    </div>
  );
}
