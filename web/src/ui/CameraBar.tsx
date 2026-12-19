import { useEffect, useState } from 'react';
import type { CameraMode } from '../contracts/scene';
import type { SceneBridge } from './sceneBridge';
import { clampFlySpeed, FLY_SPEED_MAX, FLY_SPEED_MIN, useUiStore } from './uiStore';

interface Props {
  bridge: SceneBridge;
  live: boolean;
  cameraMode: CameraMode;
  altitudeKm: number | null;
}

/** 速度滑桿以對數刻度：-1 ↔ 0.1×，0 ↔ 1×，+1 ↔ 10×。 */
const toSlider = (scale: number): number => Math.log10(clampFlySpeed(scale));
const fromSlider = (v: number): number => Math.round(10 ** v * 100) / 100;

/** 相機控制：模式、飛行速度、重設、軌道線、名稱標籤。場景未接線時全部停用並說明。 */
export function CameraBar({ bridge, live, cameraMode, altitudeKm }: Props) {
  const showOrbits = useUiStore((s) => s.showOrbits);
  const showLabels = useUiStore((s) => s.showLabels);
  const speed = useUiStore((s) => s.flySpeedScale);
  const { setShowOrbits, setShowLabels, setFlySpeedScale } = useUiStore.getState();

  // 場景（重新）接上時，把目前的 UI 設定同步過去（例如 React Strict Mode 重新建立 controller）。
  useEffect(() => {
    if (!live) return;
    bridge.command({ type: 'showOrbits', visible: showOrbits });
    bridge.command({ type: 'showLabels', visible: showLabels });
    bridge.command({ type: 'setFlySpeedScale', scale: speed });
    // 只在 live 改變時同步；之後的變更由各控制項直接送出。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, bridge]);

  const [quality, setQualityState] = useState<'low' | 'medium' | 'high' | 'ultra'>('high');
  const dis = !live;
  return (
    <div className="ui-grp" role="group" aria-label="相機" data-testid="camera-bar" data-live={live}>
      <div className="ui-seg-inline" role="group" aria-label="相機模式">
        {(['orbit', 'free'] as const).map((m) => (
          <button
            key={m}
            type="button"
            disabled={dis}
            aria-pressed={cameraMode === m}
            data-testid={`camera-mode-${m}`}
            onClick={() => bridge.command({ type: 'setCameraMode', mode: m })}
          >
            {m === 'orbit' ? '環繞' : '自由飛行'}
          </button>
        ))}
      </div>
      <label className="ui-speed">
        飛行速度 <output data-testid="fly-speed-label">×{speed.toFixed(speed < 1 ? 2 : 1)}</output>
        <input
          type="range"
          min={toSlider(FLY_SPEED_MIN)}
          max={toSlider(FLY_SPEED_MAX)}
          step={0.05}
          value={toSlider(speed)}
          disabled={dis}
          aria-valuetext={`${speed} 倍`}
          data-testid="fly-speed"
          onChange={(e) => {
            const v = clampFlySpeed(fromSlider(Number(e.target.value)));
            setFlySpeedScale(v);
            bridge.command({ type: 'setFlySpeedScale', scale: v });
          }}
        />
      </label>
      <label>
        畫質{' '}
        <select
          data-testid="quality-select"
          disabled={dis}
          value={quality}
          onChange={(e) => {
            const q = e.target.value as typeof quality;
            setQualityState(q);
            bridge.command({ type: 'setQuality', quality: q });
          }}
        >
          <option value="low">低</option>
          <option value="medium">中</option>
          <option value="high">高</option>
          <option value="ultra">極致</option>
        </select>
      </label>
      <button type="button" disabled={dis} data-testid="camera-reset" onClick={() => bridge.command({ type: 'resetCamera' })}>
        重設相機
      </button>
      <button
        type="button"
        disabled={dis}
        aria-pressed={showOrbits}
        data-testid="toggle-orbits"
        onClick={() => {
          setShowOrbits(!showOrbits);
          bridge.command({ type: 'showOrbits', visible: !showOrbits });
        }}
      >
        軌道線
      </button>
      <button
        type="button"
        disabled={dis}
        aria-pressed={showLabels}
        data-testid="toggle-labels"
        onClick={() => {
          setShowLabels(!showLabels);
          bridge.command({ type: 'showLabels', visible: !showLabels });
        }}
      >
        名稱標籤
      </button>
      {dis && (
        <output className="ui-state ui-small" data-testid="camera-offline">
          場景未接線：相機控制停用
        </output>
      )}
      {live && altitudeKm !== null && (
        <output className="ui-state ui-mono ui-small" data-testid="camera-altitude">
          距表面 {altitudeKm.toLocaleString('en-US', { maximumFractionDigits: 0 })} km
        </output>
      )}
    </div>
  );
}
