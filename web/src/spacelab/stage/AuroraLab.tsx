import { useEffect, useMemo, useRef, useState } from 'react';
import { useAppStore } from '../../app/store';
import type { LabScene } from '../scene';
import { FOUNTAIN_CAPACITY, FountainFlow, IONO_CAPACITY, IONO_HEIGHT_EXAGGERATION, IonoCloud, radioRays } from '../sim/ionoSim';
import { useLabClock } from '../sim/labClock';
import { AURORA_HEIGHT_EXAGGERATION, DEFAULT_MAGNETO, MagnetoSim, PrecipitationSim } from '../sim/magnetoSim';
import { Card, ModelCard, Notice, Readout, Readouts, Segmented, Slider, Toggle } from '../ui';
import { CameraDirector, sideYaw } from './director';
import { MagnetoView, defaultTracks } from './magnetoView';
import { useStageUi } from './stageStore';
import { useStage } from './useStage';

type Mode = 'aurora' | 'iono';
const MODES = [{ id: 'aurora', label: '極光' }, { id: 'iono', label: '電離層與電波' }] as const;
type View = 'north' | 'side';
const VIEWS = [{ id: 'north', label: '北極上空' }, { id: 'side', label: '側面：沿磁力線沉降' }] as const;

/**
 * 極光與電離層動態實驗（D6）：帶電粒子沿高緯磁力線沉降到極區高層大氣，形成環繞磁極的極光橢圓。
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
  const [mode, setMode] = useState<Mode>('aurora');
  const [freq, setFreq] = useState(7);
  const [fountain, setFountain] = useState(0.6);
  const [showRays, setShowRays] = useState(true);
  const cloud = useMemo(() => new IonoCloud(fountain, seed), [fountain, seed]);
  const flow = useMemo(() => new FountainFlow(seed), [seed]);
  const rays = useMemo(() => radioRays(freq), [freq]);
  const sim = useMemo(() => new MagnetoSim({ ...DEFAULT_MAGNETO, storm: DEFAULT_MAGNETO.quiet }, seed, false), [seed]);
  const rain = useMemo(() => new PrecipitationSim(900, seed), [seed]);
  const tracks = useMemo(defaultTracks, []);
  const ref = useRef({ sim, rain, tracks, activity, showField, mode, cloud, flow, rays, fountain, showRays });
  ref.current = { sim, rain, tracks, activity, showField, mode, cloud, flow, rays, fountain, showRays };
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
    const L = handle.layers;
    const dots = handle.stage.add(new L.ParticleLayer(a, IONO_CAPACITY + FOUNTAIN_CAPACITY, 'iono-cloud', { trails: true, minPx: 1.5, maxPx: 9 }));
    const rayLayer = handle.stage.add(new L.GlowLineLayer(a, 'iono-rays', { flowSpeed: 0.7, flowScale: 1.5, order: 5 }));
    let lastRays: unknown = null;
    const dir = new CameraDirector(handle.controller);
    director.current = dir;
    handle.stage.onFrame = (dt) => {
      useLabClock.getState().tick(dt);
      const s = ref.current;
      const t = useLabClock.getState().t;
      const au = s.mode === 'aurora';
      mv.update(t, dt, { sim: s.sim, rain: s.rain, tracks: s.tracks, showWind: false, showBoundaries: false, showField: au && s.showField, showTrapped: false, showAurora: au }, s.activity);
      if (au) {
        dots.commit(0);
        rayLayer.object.visible = false;
      } else {
        const n = s.cloud.write(t, dots);
        dots.commit(n + s.flow.write(t, s.fountain, dots, n), 0.8);
        if (lastRays !== s.rays) {
          lastRays = s.rays;
          rayLayer.setSegments(s.rays);
        }
        rayLayer.object.visible = s.showRays && rayLayer.segmentCount > 0;
        rayLayer.time = t;
      }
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
    if (mode === 'iono') {
      // 從晨昏線側面看：左右分別是日側與夜側
      director.current.go({ bodyId: 'earth', distanceRadii: 5.6, yawRad: sideYaw(handle.controller, 'earth', 'sun', 8), pitchRad: 0.16 });
      return;
    }
    director.current.go(view === 'north' ? { bodyId: 'earth', distanceRadii: 4.4, yawRad: sideYaw(handle.controller, 'earth', 'sun', -150), pitchRad: 1.05 } : { bodyId: 'earth', distanceRadii: 7.5, yawRad: sideYaw(handle.controller, 'earth', 'sun', -20), pitchRad: 0.35 });
  }, [handle, view, mode]);

  return (
    <Card title="極光與電離層動態實驗（3D）">
      <div id="lab-aurora" data-testid="lab-aurora" data-ready={handle ? 'true' : 'false'}>
        {failed && <Notice kind="warn">3D 舞台無法建立，請使用下方的圖表（2D）。</Notice>}
        <Segmented label="主題" value={mode} options={MODES} onChange={setMode} />
        {mode === 'aurora' ? (
          <>
            <Segmented label="鏡位" value={view} options={VIEWS} onChange={setView} />
            <Slider label="概念活動度" value={activity} min={0} max={1} step={0.05} onChange={setActivity} testId="lab-aurora-activity" />
            <Toggle label="磁力線" checked={showField} onChange={setShowField} testId="lab-aurora-field" />
            <Notice kind="info">調高活動度：沉降粒子變多、光幕變亮，極光橢圓往低緯擴張。粒子是沿高緯磁力線落進極區的，所以極光是繞著磁極的一圈，而不是蓋住整個極區。</Notice>
            <ModelCard level="concept" title="極光動態示意" sourceIds={['shue1998']} limits={['光幕、沉降粒子與橢圓位置都是程序化教學示意，不是觀測影像，也不是由粒子通量計算的發光。', '活動度是 0–1 的教學參數，不是 Kp；橢圓緯度隨活動度的變化只呈現趨勢。', '光幕高度誇大 ' + AURORA_HEIGHT_EXAGGERATION + ' 倍；偶極軸取黃道北，沒有地磁傾角與日變化。']} />
          </>
        ) : (
          <>
            <Slider label="電波頻率" unit="MHz" value={freq} min={2} max={30} step={0.5} onChange={setFreq} testId="lab-iono-freq" />
            <Slider label="赤道噴泉強度（E×B 上抬，相對）" value={fountain} min={0} max={1} step={0.1} onChange={setFountain} testId="lab-iono-fountain" />
            <Toggle label="電波射線" hint="綠＝被電離層折返地面；洋紅＝穿透到太空" checked={showRays} onChange={setShowRays} testId="lab-iono-rays" />
            <Readouts>
              <Readout label="日側臨界頻率 foF2" value={rays.summary.foF2DayMHz.toFixed(1)} unit="MHz" />
              <Readout label="夜側臨界頻率 foF2" value={rays.summary.foF2NightMHz.toFixed(1)} unit="MHz" />
              <Readout label="日側折返的射線" value={`${rays.summary.dayReflected} / ${rays.summary.perSide}`} />
              <Readout label="夜側折返的射線" value={`${rays.summary.nightReflected} / ${rays.summary.perSide}`} />
              <Readout label="電子密度點數（日／夜）" value={`${cloud.split().day} / ${cloud.split().night}`} note="點的疏密隨電子密度增加" />
            </Readouts>
            <Notice kind="info">畫面左右是日側與夜側：日側被陽光游離，點雲濃密；夜側只剩較高的 F2 層。把頻率慢慢調高：夜側的射線先開始穿透，日側晚一點；同一頻率下，仰角低（斜射）的射線最後才穿透。黃色示蹤點是赤道噴泉：在磁赤道被抬高，再滑向南北約 15°。</Notice>
            <ModelCard level="concept" title="電離層日夜、赤道噴泉與電波折返（3D 示意）" sourceIds={['chapman1931', 'codata2018']} limits={['電子密度取自既有的 Chapman 多層教學剖面（approx）；點的疏密經開根號壓縮，不是線性比例。夜間各層以固定比例殘留（概念），不是復合與輸運的計算。', '射線是否折返用「等效垂直頻率 f·cos i」與既有反射高度函式判定（正割定律，平面分層）；射線形狀是示意，不是射線追蹤，沒有吸收、地磁分裂與多跳。', '赤道噴泉是既有的概念剖面與示意軌跡，不是物理模式輸出；上抬高度與速度未按比例。', '高度誇大 ' + IONO_HEIGHT_EXAGGERATION + ' 倍；磁赤道取黃道面、晨昏線為平滑過渡（概念）。']} />
          </>
        )}
      </div>
    </Card>
  );
}
