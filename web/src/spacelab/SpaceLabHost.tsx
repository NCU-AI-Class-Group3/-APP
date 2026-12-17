import { Suspense, lazy, useEffect } from 'react';
import { useRouteStore } from './routeStore';
import type { LabScene } from './scene';

/**
 * SpaceLab 入口（首屏只含本檔與 routeStore；殼層、頁面、教材與科學模組皆為動態載入的獨立 chunk）。
 * 路由：`#/lab/<page>`（不引入第二套 Router）。
 */
const Shell = lazy(() => import('./SpaceLabShell'));

export function SpaceLabHost({ scene }: { scene: LabScene }) {
  const page = useRouteStore((s) => s.page);
  const open = useRouteStore((s) => s.open);
  const sync = useRouteStore((s) => s.syncFromHash);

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
      {page !== null && (
        <Suspense fallback={<div className="sl-loading" role="status">載入 SpaceLab…</div>}>
          <Shell scene={scene} />
        </Suspense>
      )}
    </>
  );
}
