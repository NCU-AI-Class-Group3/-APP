import { useAppStore } from '../app/store';
import { RATE_LADDER, rateIndex } from './timeRates';

/** 下方控制列：時間（減速／暫停／加速）與尺度模式。 */
export function TimeBar() {
  const paused = useAppStore((s) => s.paused);
  const rate = useAppStore((s) => s.timeRateDaysPerSecond);
  const scaleMode = useAppStore((s) => s.scaleMode);
  const dispatch = useAppStore((s) => s.dispatch);

  const i = rateIndex(rate);
  const label = RATE_LADDER[i]?.label ?? '';
  const step = (delta: number) => {
    const next = RATE_LADDER[Math.min(RATE_LADDER.length - 1, Math.max(0, i + delta))];
    if (next) dispatch({ type: 'setTimeRate', daysPerSecond: next.daysPerSecond });
  };

  return (
    <footer className="ui-bottom" role="toolbar" aria-label="時間與尺度控制">
      <div className="ui-grp" role="group" aria-label="時間">
        <button type="button" onClick={() => step(-1)} disabled={i === 0} aria-label="減速">
          ⏪
        </button>
        <button type="button" onClick={() => dispatch({ type: 'setPaused', paused: !paused })} aria-label={paused ? '播放' : '暫停'} data-testid="pause-button">
          {paused ? '▶' : '⏸'}
        </button>
        <button type="button" onClick={() => step(1)} disabled={i === RATE_LADDER.length - 1} aria-label="加速">
          ⏩
        </button>
        <output className="ui-mono" aria-live="polite" data-testid="rate-label">
          {paused ? `已暫停（${label}）` : label}
        </output>
      </div>
      <div className="ui-grp" role="group" aria-label="尺度">
        <button
          type="button"
          aria-pressed={scaleMode === 'real'}
          onClick={() => dispatch({ type: 'setScale', mode: scaleMode === 'real' ? 'display' : 'real' })}
          data-testid="scale-button"
        >
          切換尺度模式
        </button>
        <output className="ui-mono ui-state" data-testid="scale-label">
          {scaleMode === 'real' ? '真實尺度' : '展示尺度'}
        </output>
      </div>
    </footer>
  );
}
