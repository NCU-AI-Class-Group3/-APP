import { CLOCK_RATES, useLabClock } from '../sim/labClock';
import { useStageUi } from './stageStore';

const stop = (e: { stopPropagation: () => void }): void => e.stopPropagation();

/** 播放列（D1／D2）：播放、暫停、重播、慢動作／加速、拖曳時間、固定種子；面板收合時仍留在畫面下方。 */
export function Transport() {
  const playing = useLabClock((s) => s.playing);
  const rate = useLabClock((s) => s.rate);
  const t = useLabClock((s) => s.tUi);
  const duration = useLabClock((s) => s.duration);
  const seed = useLabClock((s) => s.seed);
  const clock = useLabClock.getState();
  const hidden = useStageUi((s) => s.panelHidden);
  const setHidden = useStageUi((s) => s.setPanelHidden);
  const note = useStageUi((s) => s.timeNote);
  const caption = useStageUi((s) => s.caption);
  return (
    <div className={`sl-stagebar${hidden ? ' sl-stagebar-wide' : ''}`} role="group" aria-label="實驗播放控制" data-testid="sl-transport" data-playing={playing} onKeyDown={stop} onKeyUp={stop} onPointerDown={stop} onWheel={stop}>
      {caption && <p className="sl-stagebar-caption" role="status" data-testid="sl-caption">{caption}</p>}
      <button type="button" className="sl-primary" onClick={clock.toggle} data-testid="sl-play" aria-pressed={playing}>{playing ? '暫停' : '播放'}</button>
      <button type="button" onClick={clock.replay} data-testid="sl-replay">重播</button>
      <label className="sl-stagebar-field">
        <span>速度</span>
        <select value={rate} onChange={(e) => clock.setRate(Number(e.target.value))} data-testid="sl-rate" aria-label="動畫速度">
          {CLOCK_RATES.map((r) => <option key={r} value={r}>{r < 1 ? `慢動作 ×${r}` : `×${r}`}</option>)}
        </select>
      </label>
      {duration !== null ? (
        <label className="sl-stagebar-time">
          <span className="sr">時間軸</span>
          <input type="range" min={0} max={duration} step={0.1} value={Math.min(t, duration)} onChange={(e) => { clock.pause(); clock.seek(Number(e.target.value)); }} data-testid="sl-seek" aria-valuetext={`${t.toFixed(1)} 秒，共 ${duration.toFixed(0)} 秒`} />
          <output data-testid="sl-time">{t.toFixed(1)} / {duration.toFixed(0)} s</output>
        </label>
      ) : (
        <output className="sl-stagebar-time" data-testid="sl-time">動畫時間 {t.toFixed(1)} s</output>
      )}
      <label className="sl-stagebar-field" title="同一個種子會得到完全相同的粒子配置">
        <span>種子</span>
        <input type="number" min={0} max={999999999} step={1} value={seed} onChange={(e) => clock.setSeed(Math.floor(Number(e.target.value)))} data-testid="sl-seed" aria-label="隨機種子" />
      </label>
      {note && <span className="sl-stagebar-note" data-testid="sl-timenote">{note}</span>}
      <button type="button" onClick={() => setHidden(!hidden)} data-testid="sl-panel-toggle" aria-pressed={hidden}>{hidden ? '展開面板' : '收合面板'}</button>
    </div>
  );
}
