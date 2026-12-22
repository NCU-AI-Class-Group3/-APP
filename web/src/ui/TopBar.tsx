import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { useAppStore } from '../app/store';
import type { EphemerisProvider } from '../contracts/ephemeris';
import { dateToJulianDateTdb } from '../core/time';
import type { CelestialBody } from '../core/types';
import { profileOf, safeIsoDate } from './ephemerisProfile';
import { searchBodies } from './search';
import { stopSceneKeys } from './keys';

interface Props {
  provider: EphemerisProvider;
  bodies: readonly CelestialBody[];
  catalogNote: string;
  onOpenSettings: () => void;
  onOpenReferences: () => void;
  settingsButtonRef: React.RefObject<HTMLButtonElement | null>;
  referencesButtonRef: React.RefObject<HTMLButtonElement | null>;
}

/** 上方列：品牌、搜尋（combobox）、模擬日期、設定。 */
export function TopBar({ provider, bodies, catalogNote, onOpenSettings, onOpenReferences, settingsButtonRef, referencesButtonRef }: Props) {
  const dispatch = useAppStore((s) => s.dispatch);
  // 以「模擬小時」為單位訂閱以限制重繪頻率；顯示的日期則以當下精確的 UTC 時間換算（TDB→UTC 有約 69 秒差，不可先取整再換算）。
  useAppStore((s) => Math.floor(s.simTimeJdTdb * 24));
  const [query, setQuery] = useState('');
  const [activeId, setActiveId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const hits = searchBodies(bodies, query);
  // 以 id 記住高亮項：目錄載入後結果會重排，用索引會指到別的天體
  const active = hits.findIndex((b) => b.id === activeId);
  const profile = profileOf(provider);
  const listRef = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (active >= 0) listRef.current?.children[active]?.scrollIntoView?.({ block: 'nearest' });
  }, [active]);
  const open = query.trim() !== '';

  // 「/」聚焦搜尋；在輸入元件、對話框內或帶修飾鍵時不觸發。
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      const t = e.target;
      if (t instanceof Element && t.closest('input, textarea, select, [contenteditable], dialog[open]')) return;
      e.preventDefault();
      inputRef.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const pick = (b: CelestialBody) => {
    dispatch({ type: 'select', bodyId: b.id });
    setQuery('');
    setActiveId(null);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    stopSceneKeys(e);
    if (e.nativeEvent.isComposing) return; // 中文輸入法選字中：Enter／方向鍵屬於輸入法
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (hits.length === 0) return;
      const next = e.key === 'ArrowDown' ? active + 1 : Math.max(active, 0) - 1;
      setActiveId(hits[(next + hits.length) % hits.length]?.id ?? null);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const hit = hits[Math.max(active, 0)];
      if (hit) pick(hit);
    } else if (e.key === 'Escape') {
      setQuery('');
      setActiveId(null);
    }
  };

  const dateValue = safeIsoDate(useAppStore.getState().simTimeJdTdb);
  const onDate = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return; // 清空或無效輸入：保持目前時間
    const d = new Date(`${value}T00:00:00Z`);
    if (!Number.isNaN(d.getTime())) dispatch({ type: 'setTime', jdTdb: dateToJulianDateTdb(d) });
  };

  return (
    <header className="ui-top" role="banner">
      <h1 className="ui-brand">
        ◉ 天文地圖{' '}
        <span className={`badge badge-${profile.tone}`} title={profile.detail} data-testid="provider-badge">
          {profile.badge}
        </span>
      </h1>
      <div className="ui-search" role="search">
        <label className="sr" htmlFor="ui-q">
          搜尋天體
        </label>
        <input
          id="ui-q"
          ref={inputRef}
          type="search"
          placeholder="搜尋天體（例：火星、Mars）  /"
          autoComplete="off"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && active >= 0 && hits[active] ? `${listId}-${hits[active].id}` : undefined}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActiveId(null);
          }}
          onKeyDown={onKeyDown}
        />
        <ul ref={listRef} id={listId} role="listbox" aria-label="搜尋結果" hidden={!open} className="ui-results">
          {open && hits.length === 0 && (
            <li role="option" aria-disabled="true" aria-selected="false">
              {`找不到「${query.trim()}」${catalogNote}`}
            </li>
          )}
          {hits.map((b, i) => (
            <li key={b.id} id={`${listId}-${b.id}`} role="option" aria-selected={i === active} onClick={() => pick(b)} onMouseDown={(e) => e.preventDefault()}>
              {b.name.zhTW} {b.name.en}
            </li>
          ))}
        </ul>
      </div>
      <label className="ui-date">
        模擬日期（UTC）
        <input type="date" value={dateValue} onChange={(e) => onDate(e.target.value)} onKeyDown={stopSceneKeys} />
      </label>
      <button type="button" ref={referencesButtonRef} onClick={onOpenReferences} aria-haspopup="dialog" id="ui-reference-btn">
        參考資料來源
      </button>
      <button type="button" ref={settingsButtonRef} onClick={onOpenSettings} aria-haspopup="dialog" id="ui-settings-btn">
        設定
      </button>
    </header>
  );
}
