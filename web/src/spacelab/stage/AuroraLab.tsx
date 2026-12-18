import { useEffect, useMemo, useRef, useState } from 'react';
import { useAppStore } from '../../app/store';
import type { LabScene } from '../scene';
import { useLabClock } from '../sim/labClock';
import { AURORA_HEIGHT_EXAGGERATION, DEFAULT_MAGNETO, MagnetoSim, PrecipitationSim } from '../sim/magnetoSim';
import { Card, ModelCard, Notice, Segmented, Slider, Toggle } from '../ui';
import { CameraDirector, sideYaw } from './director';
import { MagnetoView, defaultTracks } from './magnetoView';
import { useStageUi } from './stageStore';
import { useStage } from './useStage';

type View = 'north' | 'side';
const VIEWS = [{ id: 'north', label: '北極上空' }, { id: 'side', label: '側面：沿磁力線沉降' }] as const;

/**
 * 極光動態實驗（D6）：帶電粒子沿高緯磁力線沉降到極區高層大氣，形成環繞磁極的極光橢圓。
 * 活動度滑桿直接控制沉降量、亮度與橢圓往低緯擴張的程度（概念示意）。
 */
export function AuroraLab({ scene }: { scene: LabScene }) {
  const c = scene.controller;
  const dispatch = useAppStore((s) => s.dispatch);
  const seed = useLabClock((s) => s.seed);
  const { handle, failed } = useStage(c, true);
  const [activity, setActivity] = useState(0.5);
  const [view, setView] = useState<View>('north');
  const [showField, setShowField] = useState(true);
  const sim = useMemo(() => new MagnetoSim({ ...DEFAULT_MAGNETO, storm: DEFAULT_MAGNETO.quiet }, seed, false), [seed]);
  const rain = useMemo(() => new PrecipitationSim(900, seed), [seed]);
  const tracks = useMemo(defaultTracks, []);
  const ref = useRef({ sim, rain, tracks, activity, showField });
  ref.current = { sim, rain, tracks, activity, showField };
  const director = useRef<CameraDirector | null>(null);

  useEffect(() => {
    useLabClock.getState().configure({ duration: null, loop: true });
    useStageUi.getState().setTimeNote('示意動畫：光幕流動與沉降速度未按真實時間比例');
    return () => useStageUi.getState().setTimeNote('');
  }, []);

  useEffect(() => {
    if (!handle) return undefined;
    const a = handle.anchor('earth', 'sun');
    if (!a) return undefined;
    const mv = new MagnetoView(handle, a);
    const dir = new CameraDirector(handle.controller);
    director.current = dir;
    handle.stage.onFrame = (dt) => {
      useLabClock.getState().tick(dt);
      const s = ref.current;
      mv.update(useLabClock.getState().t, dt, { sim: s.sim, rain: s.rain, tracks: s.tracks, showWind: false, showBoundaries: false, showField: s.showField, showTrapped: false, showAurora: true }, s.activity);
      dir.update(dt);
    };
    return () => {
      handle.stage.onFrame = null;
      director.current = null;
    };
  }, [handle]);

  useEffect(() => {
    if (!handle) return undefined;
    dispatch({ type: 'setScale', mode: 'real' });
    dispatch({ type: 'focus', bodyId: 'earth' });
    handle.controller.command({ type: 'showOrbits', visible: false });
    return () => handle.controller.command({ type: 'showOrbits', visible: true });
  }, [handle, dispatch]);
  useEffect(() => {
    if (!handle || !director.current) return;
    director.current.go(view === 'north' ? { bodyId: 'earth', distanceRadii: 4.4, yawRad: sideYaw(handle.controller, 'earth', 'sun', -150), pitchRad: 1.05 } : { bodyId: 'earth', distanceRadii: 7.5, yawRad: sideYaw(handle.controller, 'earth', 'sun', -20), pitchRad: 0.35 });
  }, [handle, view]);

  return (
    <Card title="極光動態實驗（3D）">
      <div id="lab-aurora" data-testid="lab-aurora" data-ready={handle ? 'true' : 'false'}>
        {failed && <Notice kind="warn">3D 舞台無法建立，請使用下方的圖表（2D）。</Notice>}
        <Segmented label="鏡位" value={view} options={VIEWS} onChange={setView} />
        <Slider label="概念活動度" value={activity} min={0} max={1} step={0.05} onChange={setActivity} testId="lab-aurora-activity" />
        <Toggle label="磁力線" checked={showField} onChange={setShowField} testId="lab-aurora-field" />
        <Notice kind="info">調高活動度：沉降粒子變多、光幕變亮，極光橢圓往低緯擴張。粒子是沿高緯磁力線落進極區的，所以極光是繞著磁極的一圈，而不是蓋住整個極區。</Notice>
        <ModelCard level="concept" title="極光動態示意" sourceIds={['shue1998']} limits={['光幕、沉降粒子與橢圓位置都是程序化教學示意，不是觀測影像，也不是由粒子通量計算的發光。', '活動度是 0–1 的教學參數，不是 Kp；橢圓緯度隨活動度的變化只呈現趨勢。', '光幕高度誇大 ' + AURORA_HEIGHT_EXAGGERATION + ' 倍；偶極軸取黃道北，沒有地磁傾角與日變化。', '電離層電子密度、赤道噴泉與電波折射請看下方圖表（本輪未製作 3D 動畫）。']} />
      </div>
    </Card>
  );
}
