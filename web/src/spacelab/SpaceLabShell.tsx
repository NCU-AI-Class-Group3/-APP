import { Component, useEffect, useRef, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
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
  const docked = meta?.docked ?? false;

  useEffect(() => {
    if (!page) return undefined;
    document.documentElement.setAttribute('data-spacelab', docked ? 'docked' : 'full');
    return () => document.documentElement.removeAttribute('data-spacelab');
  }, [page, docked]);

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

  return (
    <div className={`sl-shell ${docked ? 'sl-docked' : 'sl-full'}`} data-testid="spacelab-shell" data-page={page} onKeyDown={onShellKeyDown} onKeyUp={stop} onWheel={stop} onPointerDown={stop}>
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
        <PageBoundary page={page}>
          {page === 'home' && <HomePage />}
          {page === 'solar-system' && <ExplorePage scene={scene} />}
          {page === 'solar-lab' && <SolarLabPage scene={scene} />}
          {page === 'interior' && <InteriorPage />}
          {page === 'sunspots' && <SunspotsPage scene={scene} />}
          {page === 'solar-wind' && <SolarWindPage />}
          {page === 'magnetosphere' && <MagnetospherePage />}
          {page === 'aurora-ionosphere' && <AuroraIonospherePage />}
          {page === 'space-weather' && <SpaceWeatherPage />}
          {page === 'courses' && <CoursesPage />}
          {page === 'sources' && <SourcesPage />}
          {page === 'assistant' && <AssistantPage />}
          {page === 'settings' && <SettingsPage onQuality={(q) => scene.controller?.command({ type: 'setQuality', quality: q })} />}
        </PageBoundary>
      </main>
    </div>
  );
}
