import { useEffect, useMemo, useRef, useState } from 'react';
import { useAppStore } from '../../app/store';
import { cycleState, shearLagDeg, siderealPeriodDays } from '../../science';
import type { LabScene } from '../scene';
import { useLabClock } from '../sim/labClock';
import { EMERGE_END_DAY, EMERGE_START_DAY, LoopFlow, SUN_DAYS_PER_S, SUN_DURATION_S, emergence, windingSegments } from '../sim/sunSim';
import { Card, ModelCard, Notice, Readout, Readouts, Slider, Toggle } from '../ui';
import { CameraDirector, sideYaw } from './director';
import { useStageUi } from './stageStore';
import { useStage } from './useStage';

/**
 * 太陽磁場動態實驗（D3）：較差自轉把沿經線的磁力線纏繞成螺旋（深藍→深紅），纏緊後磁束浮出表面成為活動區雙極，
 * 電漿沿磁環流動。座標隨赤道一起轉，所以看到的是「高緯相對赤道落後」。
 */
export function SunLab({ scene }: { scene: LabScene }) {
  const c = scene.controller;
  const dispatch = useAppStore((s) => s.dispatch);
  const jd = useAppStore((s) => Math.floor(s.simTimeJdTdb));
  const seed = useLabClock((s) => s.seed);
  const tUi = useLabClock((s) => s.tUi);
  const { handle, failed } = useStage(c, true);
  const [latitude, setLatitude] = useState(18);
  const [showWinding, setShowWinding] = useState(true);
  const [showLoops, setShowLoops] = useState(true);
  const cycle = useMemo(() => cycleState(jd).cycleNumber, [jd]);
  const flow = useMemo(() => new LoopFlow(latitude, cycle, seed), [latitude, cycle, seed]);
  const ref = useRef({ flow, showWinding, showLoops });
  ref.current = { flow, showWinding, showLoops };
  const director = useRef<CameraDirector | null>(null);
  const days = Math.min(tUi, SUN_DURATION_S) * SUN_DAYS_PER_S;
  const e = emergence(days);

  useEffect(() => {
    useLabClock.getState().configure({ duration: SUN_DURATION_S, loop: false });
    useStageUi.getState().setTimeNote(`教學時間壓縮：1 動畫秒 ＝ ${SUN_DAYS_PER_S} 天（座標隨赤道一起轉）`);
    return () => useStageUi.getState().setTimeNote('');
  }, []);
  useEffect(() => {
    useLabClock.getState().replay();
  }, [latitude]);

  useEffect(() => {
    if (!handle) return undefined;
    const a = handle.anchor('sun', 'earth');
    if (!a) return undefined;
    const L = handle.layers;
    const winding = handle.stage.add(new L.GlowLineLayer(a, 'sun-winding', { solid: true }));
    const loops = handle.stage.add(new L.GlowLineLayer(a, 'sun-loops', { solid: true, order: 4 }));
    const plasma = handle.stage.add(new L.ParticleLayer(a, 600, 'sun-loop-plasma', { trails: true, minPx: 1.8, maxPx: 10 }));
    const dir = new CameraDirector(handle.controller);
    director.current = dir;
    let lastDays = -1;
    let lastFlow: LoopFlow | null = null;
    handle.stage.onFrame = (dt) => {
      useLabClock.getState().tick(dt);
      const t = useLabClock.getState().t;
      const s = ref.current;
      const d = Math.min(t, SUN_DURATION_S) * SUN_DAYS_PER_S;
      if (d !== lastDays || s.flow !== lastFlow) {
        lastDays = d;
        lastFlow = s.flow;
        winding.setSegments(windingSegments(d, 16, 96, 1.012, 3));
        loops.setSegments(s.flow.segments(d));
      }
      winding.object.visible = s.showWinding;
      loops.object.visible = s.showLoops && loops.segmentCount > 0;
      winding.time = t;
      loops.time = t;
      plasma.commit(s.showLoops && s.flow.capacity <= plasma.capacity ? s.flow.write(t, d, plasma) : 0, 0.7);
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
    dispatch({ type: 'focus', bodyId: 'sun' });
    handle.controller.command({ type: 'showOrbits', visible: false });
    director.current?.go({ bodyId: 'sun', distanceRadii: 4.6, yawRad: sideYaw(handle.controller, 'sun', 'earth', 82), pitchRad: 0.22 });
    return () => handle.controller.command({ type: 'showOrbits', visible: true });
  }, [handle, dispatch]);

  const stage = days < EMERGE_START_DAY ? '較差自轉正在把磁力線纏繞起來' : days < EMERGE_END_DAY ? '纏緊的磁束浮出表面，形成活動區雙極' : '活動區磁環成形，電漿沿磁環流動';
  return (
    <Card title="太陽磁場動態實驗（3D）">
      <div id="lab-sun" data-testid="lab-sun" data-ready={handle ? 'true' : 'false'}>
        {failed && <Notice kind="warn">3D 舞台無法建立，請使用下方的圖表（2D）。</Notice>}
        <div className="sl-btnrow">
          <button type="button" className="sl-primary" onClick={() => useLabClock.getState().replay()} data-testid="lab-sun-replay">從第 0 天重播</button>
          <button type="button" onClick={() => handle && director.current?.go({ bodyId: 'sun', distanceRadii: 4.6, yawRad: sideYaw(handle.controller, 'sun', 'earth', 82), pitchRad: 0.22 })} data-testid="lab-sun-reframe">重新取景</button>
        </div>
        <p className="sl-phase" role="status" data-testid="lab-sun-phase">第 {days.toFixed(0)} 天：<strong>{stage}</strong></p>
        <Slider label="活動區緯度" unit="°" value={latitude} min={8} max={35} step={1} onChange={setLatitude} testId="lab-sun-lat" />
        <Toggle label="被纏繞的磁力線" hint="深藍＝仍沿經線；深紅＝已被拉向東西方向" checked={showWinding} onChange={setShowWinding} testId="lab-sun-winding" />
        <Toggle label="活動區磁環與電漿流動" checked={showLoops} onChange={setShowLoops} testId="lab-sun-loops" />
        <Readouts>
          <Readout label="經過時間" value={days.toFixed(0)} unit="天" />
          <Readout label="赤道自轉週期" value={siderealPeriodDays(0).toFixed(2)} unit="天" />
          <Readout label="緯度 60° 自轉週期" value={siderealPeriodDays(60).toFixed(2)} unit="天" />
          <Readout label="緯度 30° 落後赤道" value={shearLagDeg(30, days).toFixed(0)} unit="°" />
          <Readout label="緯度 60° 落後赤道" value={(shearLagDeg(60, days) / 360).toFixed(2)} unit="圈" />
          <Readout label="磁環浮現程度" value={(e * 100).toFixed(0)} unit="%" note="概念敘事，非模型輸出" />
        </Readouts>
        <Notice kind="info">赤道轉得比高緯快，所以同一條經線上的點會被拉開。把活動區緯度調高再重播：磁環的傾角（Joy 定律）變大；南北半球的領先極性相反（Hale 定律）。</Notice>
        <ModelCard level="concept" title="較差自轉纏繞與活動區浮現" sourceIds={['snodgrassUlrich1990', 'chenHale2025']} limits={['各緯度的轉速取自 Snodgrass & Ulrich (1990) 表面自轉剖面（verified）；「磁力線凍結在電漿上被剪切」是概念圖像，只呈現剪切這一項——真實太陽有擴散、對流、子午環流與磁浮現，纏繞不會無限累積。', '表面剖面被直接套用到畫在表面的磁力線；真正的剪切發生在對流層內部（差旋層），本實驗沒有內部自轉模型。', '「第 ' + EMERGE_START_DAY + '–' + EMERGE_END_DAY + ' 天浮現」是教學敘事的時間設定，不是模型算出的浮現時間。', '磁環由既有勢場模型（埋藏偶極，approx）追蹤；沿磁環流動的電漿是示意，流速、方向與亮度未建模。場強為無因次值，不換算特斯拉。', '座標隨赤道一起轉、自轉軸取黃道北（與真實太陽自轉軸相差約 7°）；與日面貼圖上的黑子位置無對應關係。', '日珥、閃焰與 Hα／EUV 合成外觀本實驗未製作。']} />
      </div>
    </Card>
  );
}
