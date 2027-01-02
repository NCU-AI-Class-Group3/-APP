import { Component, useEffect, useRef, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { useAppStore } from '../app/store';
import { ExperimentGuide } from './education/ExperimentGuide';
import { PAGES, type PageId } from './education/registry';
import { useRouteStore } from './routeStore';
import { AuroraIonospherePage } from './pages/AuroraIonospherePage';
import { ExplorePage } from './pages/ExplorePage';
import { InteriorPage } from './pages/InteriorPage';
import { AssistantPage, CoursesPage, HomePage, SettingsPage, SourcesPage } from './pages/LearningPages';
import { MagnetospherePage } from './pages/MagnetospherePage';
import { SolarLabPage } from './pages/SolarLabPage';
import { SolarWindPage } from './pages/SolarWindPage';
import { SpaceWeatherPage } from './pages/SpaceWeatherPage';
import { SunspotsPage } from './pages/SunspotsPage';
import type { LabScene } from './scene';
import { useStageUi } from './stage/stageStore';
import { Transport } from './stage/Transport';
import { AuroraLab } from './stage/AuroraLab';
import { EventLab } from './stage/EventLab';
import { InteriorLab } from './stage/InteriorLab';
import { MagnetoLab } from './stage/MagnetoLab';
import { SunLab } from './stage/SunLab';
import { WindLab } from './stage/WindLab';
import './spacelab.css';

/** 單頁錯誤邊界：某個實驗出錯（例如參數超出模型範圍）不影響導覽與其他頁。 */
class PageBoundary extends Component<{ page: PageId; children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  override componentDidUpdate(prev: { page: PageId }) {
    if (prev.page !== this.props.page && this.state.error) this.setState({ error: null });
  }
  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="sl-page">
        <p className="sl-notice sl-notice-warn" role="alert" data-testid="sl-page-error">
          此頁發生錯誤，已隔離：{this.state.error.message}
          <button type="button" onClick={() => this.setState({ error: null })}>重試</button>
        </p>
      </div>
    );
  }
}

/** 具有 3D 動態舞台的實驗頁。 */
const STAGED: ReadonlySet<PageId> = new Set<PageId>(['solar-lab', 'interior', 'solar-wind', 'magnetosphere', 'aurora-ionosphere', 'space-weather']);

/** Esc 關閉 SpaceLab；對話框與下拉選單內的 Esc 留給元件本身。 */
function isCloseKey(e: KeyboardEvent): boolean {
  if (e.key !== 'Escape' || e.defaultPrevented) return false;
  return !(e.target instanceof Element && e.target.closest('dialog[open], select'));
}

export default function SpaceLabShell({ scene }: { scene: LabScene }) {
  const page = useRouteStore((s) => s.page);
  const open = useRouteStore((s) => s.open);
  const close = useRouteStore((s) => s.close);
  const mainRef = useRef<HTMLElement>(null);
  const meta = PAGES.find((p) => p.id === page);
  const flat = useStageUi((s) => s.flat);
  const setFlat = useStageUi((s) => s.setFlat);
  const hidden = useStageUi((s) => s.panelHidden);
  // 沉浸式舞台：有 3D 場景時，實驗頁改為「中央場景＋右側面板＋下方播放列」；沒有 WebGL 或使用者選 2D 時維持原本的整頁版面
  const stageable = page !== null && STAGED.has(page) && scene.controller !== null;
  const staged = stageable && !flat;
  const docked = (meta?.docked ?? false) || staged;

  // 實驗會把主畫面切到真實尺度；離開舞台（關閉、改 2D 或換到非實驗頁）時還原成進入前的尺度模式
  useEffect(() => {
    if (!staged) return undefined;
    const before = useAppStore.getState().scaleMode;
    return () => {
      const app = useAppStore.getState();
      if (app.scaleMode !== before) app.dispatch({ type: 'setScale', mode: before });
    };
  }, [staged]);

  // 整頁版面不透明：蓋住場景期間停止繪製看不見的 3D
  const { controller } = scene;
  useEffect(() => {
    if (!page || docked) return undefined;
    controller?.setCovered(true);
    return () => controller?.setCovered(false);
  }, [page, docked, controller]);

  useEffect(() => {
    if (!page) return undefined;
    document.documentElement.setAttribute('data-spacelab', docked ? 'docked' : 'full');
    if (staged) document.documentElement.setAttribute('data-sl-stage', hidden ? 'wide' : 'panel');
    return () => {
      document.documentElement.removeAttribute('data-spacelab');
      document.documentElement.removeAttribute('data-sl-stage');
    };
  }, [page, docked, staged, hidden]);

  useEffect(() => {
    if (!page) return undefined;
    // 焦點在殼層外（例如 3D 畫布）時的 Esc；殼層內的按鍵不會冒泡到 window，由下方 onShellKeyDown 處理
    const onKey = (e: KeyboardEvent): void => {
      if (isCloseKey(e)) close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [page, close]);

  // 換頁時把捲動位置與焦點移到內容開頭（鍵盤與螢幕報讀器）
  useEffect(() => {
    if (!page) return;
    if (mainRef.current) mainRef.current.scrollTop = 0;
    mainRef.current?.focus({ preventScroll: true });
  }, [page]);

  if (!page || !meta) return null;
  const groups = [...new Set(PAGES.map((p) => p.group))];
  // 場景鍵盤操作（WASD 等）不應在面板內觸發
  const stop = (e: { stopPropagation: () => void }): void => e.stopPropagation();
  const onShellKeyDown = (e: ReactKeyboardEvent): void => {
    e.stopPropagation();
    if (isCloseKey(e.nativeEvent)) close();
  };

  const fold = (children: ReactNode): ReactNode => (staged ? <details className="sl-fold" open data-testid="sl-fold"><summary>圖表、公式、讀數與來源</summary>{children}</details> : children);

  return (
    <>
    <div className={`sl-shell ${docked ? 'sl-docked' : 'sl-full'}${staged && hidden ? ' sl-collapsed' : ''}`} data-testid="spacelab-shell" data-page={page} onKeyDown={onShellKeyDown} onKeyUp={stop} onWheel={stop} onPointerDown={stop}>
      <header className="sl-top">
        <strong className="sl-brand">SpaceLab</strong>
        <label className="sl-pagepick">
          <span className="sr">切換頁面</span>
          <select value={page} onChange={(e) => open(e.target.value as PageId)} data-testid="sl-page-select">
            {groups.map((g) => (
              <optgroup key={g} label={g}>
                {PAGES.filter((p) => p.group === g).map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
              </optgroup>
            ))}
          </select>
        </label>
        <h1>{meta.title}</h1>
        <span className="sl-candidate" title="尚未通過正式驗收">候選版本</span>
        {stageable && <button type="button" onClick={() => setFlat(!flat)} data-testid="sl-flat-toggle" aria-pressed={flat}>{flat ? '3D 舞台' : '2D 版面'}</button>}
        <button type="button" className="sl-close" onClick={close} data-testid="sl-close">回到場景</button>
      </header>
      <nav className="sl-nav" aria-label="SpaceLab 頁面">
        {groups.map((g) => (
          <div key={g}>
            <h2>{g}</h2>
            <ul>
              {PAGES.filter((p) => p.group === g).map((p) => (
                <li key={p.id}>
                  <button type="button" aria-current={p.id === page ? 'page' : undefined} onClick={() => open(p.id)} data-testid={`sl-nav-${p.id}`}>{p.title}</button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <main className="sl-main" ref={mainRef} tabIndex={-1} aria-label={meta.title}>
        <ExperimentGuide page={page} />
        <PageBoundary page={page}>
          {page === 'home' && <HomePage />}
          {page === 'solar-system' && <ExplorePage scene={scene} />}
          {page === 'solar-lab' && <>{staged && <SunLab scene={scene} />}{fold(<SolarLabPage scene={scene} />)}</>}
          {page === 'interior' && <>{staged && <InteriorLab scene={scene} />}{fold(<InteriorPage />)}</>}
          {page === 'sunspots' && <SunspotsPage scene={scene} />}
          {page === 'solar-wind' && <>{staged && <WindLab scene={scene} />}{fold(<SolarWindPage />)}</>}
          {page === 'magnetosphere' && <>{staged && <MagnetoLab scene={scene} />}{fold(<MagnetospherePage />)}</>}
          {page === 'aurora-ionosphere' && <>{staged && <AuroraLab scene={scene} />}{fold(<AuroraIonospherePage />)}</>}
          {page === 'space-weather' && <>{staged && <EventLab scene={scene} />}{fold(<SpaceWeatherPage />)}</>}
          {page === 'courses' && <CoursesPage />}
          {page === 'sources' && <SourcesPage />}
          {page === 'assistant' && <AssistantPage />}
          {page === 'settings' && <SettingsPage onQuality={(q) => scene.controller?.command({ type: 'setQuality', quality: q })} />}
        </PageBoundary>
      </main>
    </div>
    {staged && <Transport />}
    </>
  );
}
