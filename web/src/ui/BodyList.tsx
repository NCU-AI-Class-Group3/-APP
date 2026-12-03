import { useRef, type KeyboardEvent } from 'react';
import { useAppStore } from '../app/store';
import type { CelestialBody } from '../core/types';
import { kindLabel } from './bodyInfo';

interface Props {
  bodies: readonly CelestialBody[];
}

/** 左側：天體列表與探索模式。列表節點穩定（key = body.id），選取只改 aria-selected，焦點不會遺失。 */
export function BodyList({ bodies }: Props) {
  const selectedId = useAppStore((s) => s.selectedId);
  const dispatch = useAppStore((s) => s.dispatch);
  const listRef = useRef<HTMLUListElement>(null);

  const onKeyDown = (e: KeyboardEvent<HTMLLIElement>, id: string) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      dispatch({ type: 'select', bodyId: id });
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const items = Array.from(listRef.current?.querySelectorAll<HTMLElement>('li') ?? []);
      const i = items.indexOf(e.currentTarget);
      items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
    }
  };

  return (
    <>
      <div className="ui-seg" role="tablist" aria-label="探索模式">
        <button type="button" role="tab" aria-selected="true">
          太空
        </button>
        <button type="button" role="tab" aria-selected="false" disabled title="地表模式於 Phase 4 實作">
          地表
        </button>
      </div>
      <h2>天體</h2>
      {bodies.length === 0 ? (
        <p className="ui-state" role="status">
          沒有可用的天體資料。
        </p>
      ) : (
        <ul ref={listRef} className="ui-list" role="listbox" aria-label="天體列表">
          {bodies.map((b) => (
            <li
              key={b.id}
              role="option"
              tabIndex={0}
              data-id={b.id}
              aria-selected={selectedId === b.id}
              onClick={() => dispatch({ type: 'select', bodyId: b.id })}
              onKeyDown={(e) => onKeyDown(e, b.id)}
            >
              <span className="ui-dot" style={{ background: b.color }} aria-hidden="true" />
              <span>
                {b.name.zhTW} <small className="ui-state">{b.name.en} · {kindLabel(b.kind)}</small>
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
