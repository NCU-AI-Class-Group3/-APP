import { memo, useEffect, useState, type ComponentType } from 'react';
import { useAppStore } from '../app/store';
import { useRouteStore } from './routeStore';
import type { LabScene } from './scene';

/**
 * SpaceLab 入口（首屏只含本檔與 routeStore；殼層、頁面、教材與科學模組皆為動態載入的獨立 chunk）。
 * 路由：`#/lab/<page>`（不引入第二套 Router）。
 */
/**
 * 殼層以一般 state 載入，不用 `lazy`＋`Suspense`：主畫面每幀重繪時（例如選取地球後），Suspense 的重試優先權最低、
 * 在畫面一幀接一幀的機器上會一直排不到，殼層就永遠停在「載入中」。state 更新沒有這個問題。
 */
type ShellType = ComponentType<{ scene: LabScene }>;

/** 以 memo 包住：父層（App）每幀重繪，這裡只在路由或控制器改變時才重繪。 */
export const SpaceLabHost = memo(function SpaceLabHost({ scene }: { scene: LabScene }) {
  const page = useRouteStore((s) => s.page);
  const open = useRouteStore((s) => s.open);
  const sync = useRouteStore((s) => s.syncFromHash);
  const sel = useAppStore((s) => s.selectedId);
  const [Shell, setShell] = useState<ShellType | null>(null);
  const [failed, setFailed] = useState(false);
  // 學習助教（Batch K）：整個面板是獨立 chunk，按下才載入；之後保持掛載以保留對話
  const [Dock, setDock] = useState<ComponentType<{ open: boolean; onClose: () => void }> | null>(null);
  const [dockOpen, setDockOpen] = useState(false);
  const wanted = page !== null;

  useEffect(() => {
    if (!wanted || Shell) return undefined;
    let on = true;
    import('./SpaceLabShell').then((m) => on && setShell(() => m.default), () => on && setFailed(true));
    return () => {
      on = false;
    };
  }, [wanted, Shell]);

  useEffect(() => {
    const onHash = (): void => sync(window.location.hash);
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [sync]);

  return (
    <>
      {page === null && (
        <button type="button" className="sl-launcher" onClick={() => open('home')} data-testid="spacelab-launcher">
          SpaceLab 實驗室
        </button>
      )}
      {page === null && (sel === 'earth' || sel === 'sun') && (
        <button type="button" className="sl-launcher sl-enter" onClick={() => open(sel === 'earth' ? 'magnetosphere' : 'solar-wind')} data-testid="spacelab-enter">
          {sel === 'earth' ? '觀察磁層' : '太陽風實驗'}
        </button>
      )}
      <button
        type="button"
        className="as-launch"
        aria-expanded={dockOpen}
        onClick={() => {
          setDockOpen(!dockOpen);
          if (!Dock) import('../assistant/AssistantDock').then((m) => setDock(() => m.default), () => setDockOpen(false));
        }}
        data-testid="assistant-launcher"
      >
        助教
      </button>
      {Dock && <Dock open={dockOpen} onClose={() => setDockOpen(false)} />}
      {page !== null && (Shell ? <Shell scene={scene} /> : <div className="sl-loading" role="status">{failed ? 'SpaceLab 載入失敗，請重新整理' : '載入 SpaceLab…'}</div>)}
    </>
  );
});
