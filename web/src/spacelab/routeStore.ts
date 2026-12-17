import { create } from 'zustand';
import { isPageId, type PageId } from './pageIds';

/** SpaceLab 路由狀態（首屏 chunk 只含這個小 store）：`#/lab/<page>`，不引入第二套 Router。 */
export function pageFromHash(hash: string): PageId | null {
  const m = /^#\/lab(?:\/([a-z-]+))?/.exec(hash);
  if (!m) return null;
  const id = m[1] ?? 'home';
  return isPageId(id) ? id : 'home';
}

const setHash = (hash: string): void => {
  if (typeof window !== 'undefined' && window.location.hash !== hash) window.history.replaceState(null, '', hash || window.location.pathname + window.location.search);
};

interface RouteState {
  readonly page: PageId | null;
  open: (page: PageId) => void;
  close: () => void;
  syncFromHash: (hash: string) => void;
}

export const useRouteStore = create<RouteState>()((set) => ({
  page: typeof window === 'undefined' ? null : pageFromHash(window.location.hash),
  open: (page) => {
    setHash(`#/lab/${page}`);
    set({ page });
  },
  close: () => {
    setHash('');
    set({ page: null });
  },
  syncFromHash: (hash) => set({ page: pageFromHash(hash) }),
}));
