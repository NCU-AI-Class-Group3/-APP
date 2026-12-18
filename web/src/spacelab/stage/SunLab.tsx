import { useEffect, useMemo, useRef, useState } from 'react';
import { useAppStore } from '../../app/store';
import { cycleState, shearLagDeg, siderealPeriodDays } from '../../science';
import type { LabScene } from '../scene';
import { useLabClock } from '../sim/labClock';
import { CME_CLOUD_CAPACITY, CmeCloud } from '../sim/eventSim';
import { EMERGE_END_DAY, EMERGE_START_DAY, LoopFlow, PROMINENCE_CAPACITY, Prominence, SPOT_DECAY_START_DAY, SpotField, SUN_BUILD_S, SUN_DAYS_PER_S, SUN_DURATION_S, SUN_ERUPT_S, emergence, eruptionFlare, eruptionFront, rotateToAxis, windingSegments } from '../sim/sunSim';
import { Card, ModelCard, Notice, Readout, Readouts, Slider, Toggle } from '../ui';
import { CameraDirector, sideYaw } from './director';
import { useStageUi } from './stageStore';
import { useStage } from './useStage';

type Band = 'white' | 'halpha' | 'euv';
/** 波段合成外觀：罩在日面上的顏色與不透明度、邊緣增亮、磁環電漿亮度。全部是教學合成，不是觀測影像。 */
const BANDS: Record<Band, { label: string; veil: readonly [number, number, number]; opacity: number; rim: number; plasma: number; note: string }> = {
  white: { label: '白光', veil: [0, 0, 0], opacity: 0, rim: 0, plasma: 0.7, note: '白光（光球）：看得到黑子與米粒組織；日珥與日冕磁環在白光下幾乎看不到，這裡為了教學仍把它們畫出來。' },
  halpha: { label: 'Hα 示意', veil: [0.42, 0.03, 0.02], opacity: 0.86, rim: 0.25, plasma: 0.5, note: 'Hα（色球，656.3 nm）示意：色球呈深紅色；較冷較密的日珥在日面邊緣外發亮，投影在日面上時是暗條。' },
  euv: { label: 'EUV 示意', veil: [0.03, 0.05, 0.02], opacity: 0.93, rim: 0.9, plasma: 1.6, note: 'EUV（日冕，約百萬 K）示意：日面變暗，沿磁環的高溫電漿與日面邊緣變亮；閃焰時最亮。' },
};
const SHOT_WIDE = 10;
const SHOT_NEAR = 4.6;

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
  const [eruption, setEruption] = useState(true);
  const [band, setBand] = useState<Band>('white');
  const cycle = useMemo(() => cycleState(jd).cycleNumber, [jd]);
  const flow = useMemo(() => new LoopFlow(latitude, cycle, seed), [latitude, cycle, seed]);
  const prom = useMemo(() => ({ sim: new Prominence(flow, seed), axis: new Prominence(flow, seed).axis(SUN_BUILD_S * SUN_DAYS_PER_S) }), [flow, seed]);
  const cloud = useMemo(() => new CmeCloud(32, seed), [seed]);
  const spots = useMemo(() => new SpotField(flow, seed), [flow, seed]);
  const ref = useRef({ flow, showWinding, showLoops, prom, cloud, spots, eruption, band });
  ref.current = { flow, showWinding, showLoops, prom, cloud, spots, eruption, band };
  const director = useRef<CameraDirector | null>(null);
  const days = Math.min(tUi, SUN_BUILD_S) * SUN_DAYS_PER_S;
  const e = emergence(days);
  const erupt = eruption ? Math.min(1, Math.max(0, (tUi - SUN_BUILD_S) / SUN_ERUPT_S)) : 0;

  useEffect(() => {
    useLabClock.getState().configure({ duration: SUN_DURATION_S, loop: false });
    useStageUi.getState().setTimeNote(`教學時間壓縮：1 動畫秒 ＝ ${SUN_DAYS_PER_S} 天（座標隨赤道一起轉）；最後 ${SUN_ERUPT_S} 秒的爆發是慢動作示意，不按比例`);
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
    const promLayer = handle.stage.add(new L.ParticleLayer(a, PROMINENCE_CAPACITY, 'sun-prominence', { trails: true, minPx: 2, maxPx: 12 }));
    const cme = handle.stage.add(new L.ParticleLayer(a, CME_CLOUD_CAPACITY, 'sun-cme', { trails: true, minPx: 1.6, maxPx: 16 }));
    const veil = handle.stage.add(new L.RevolvedSurfaceLayer(a, 'sun-band-veil', 48, 64, [0, 0, 0], { opacity: 0, rim: 0, solid: true, order: 1 }));
    veil.setProfile(() => 1.004, Math.PI);
    veil.object.visible = false;
    const spotLayer = handle.stage.add(new L.ParticleLayer(a, 16 * 2 * 24, 'sun-spots', { solid: true, minPx: 2, maxPx: 60 }));
    let wide = false;
    const dir = new CameraDirector(handle.controller);
    director.current = dir;
    let lastDays = -1;
    let lastFlow: LoopFlow | null = null;
    handle.stage.onFrame = (dt) => {
      useLabClock.getState().tick(dt);
      const t = useLabClock.getState().t;
      const s = ref.current;
      const d = Math.min(t, SUN_BUILD_S) * SUN_DAYS_PER_S;
      const er = s.eruption ? Math.min(1, Math.max(0, (t - SUN_BUILD_S) / SUN_ERUPT_S)) : 0;
      const b = BANDS[s.band];
      if (d !== lastDays || s.flow !== lastFlow) {
        lastDays = d;
        lastFlow = s.flow;
        winding.setSegments(windingSegments(d, 16, 96, 1.012, 3));
        loops.setSegments(s.flow.segments(d));
      }
      winding.object.visible = s.showWinding;
      loops.object.visible = s.showLoops && loops.segmentCount > 0 && s.band !== 'euv';
      veil.object.visible = b.opacity > 0;
      if (b.opacity > 0) veil.setColor(b.veil, b.opacity, b.rim + (s.band === 'euv' ? 1.2 * eruptionFlare(er) : 0));
      winding.time = t;
      loops.time = t;
      plasma.commit(s.showLoops && s.flow.capacity <= plasma.capacity ? s.flow.write(t, d, plasma) : 0, b.plasma);
      // 黑子：磁環足點處的暗斑（EUV 示意下不顯示：那是日冕的樣子）
      spotLayer.commit(s.band !== 'euv' && s.spots.capacity <= spotLayer.capacity ? s.spots.write(d, spotLayer) : 0);
      // 日珥：懸在最高的磁環上；爆發時被拋出。CME 雲沿活動區磁環頂的方向噴出（與日地事件頁共用同一個粒子雲）。
      promLayer.commit(s.showLoops ? s.prom.sim.write(t, d, er, promLayer) : 0, 0.8);
      if (er > 0) {
        const n = s.cloud.write(eruptionFront(er), eruptionFlare(er), t, cme);
        rotateToAxis(cme, n, s.prom.axis);
        for (let i = 0; i < n; i += 1) cme.alpha[i] = cme.alpha[i]! * 0.42; // 近距離取景：調暗，避免整團過曝
        cme.commit(n, 0.5);
      } else cme.commit(0);
      if (er > 0.1 !== wide) {
        wide = er > 0.1;
        dir.go({ bodyId: 'sun', distanceRadii: wide ? SHOT_WIDE : SHOT_NEAR, yawRad: sideYaw(handle.controller, 'sun', 'earth', 82), pitchRad: 0.22 });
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
    dispatch({ type: 'focus', bodyId: 'sun' });
    handle.controller.command({ type: 'showOrbits', visible: false });
    director.current?.go({ bodyId: 'sun', distanceRadii: SHOT_NEAR, yawRad: sideYaw(handle.controller, 'sun', 'earth', 82), pitchRad: 0.22 });
    return () => handle.controller.command({ type: 'showOrbits', visible: true });
  }, [handle, dispatch]);

  const stage = erupt > 0 ? (erupt < 0.12 ? '閃焰：磁場重新連接，能量在幾分鐘內釋放（示意）' : '日珥與日冕物質被拋出——CME 起始（示意）') : days < EMERGE_START_DAY ? '較差自轉正在把磁力線纏繞起來' : days < EMERGE_END_DAY ? '纏緊的磁束浮出表面，形成活動區雙極' : days < SPOT_DECAY_START_DAY ? '活動區磁環成形，電漿沿磁環流動，日珥在環頂累積' : '黑子開始衰減（後隨黑子先碎裂），日珥持續累積';
  return (
    <Card title="太陽磁場動態實驗（3D）">
      <div id="lab-sun" data-testid="lab-sun" data-ready={handle ? 'true' : 'false'} data-erupt={erupt.toFixed(2)} data-band={band}>
        {failed && <Notice kind="warn">3D 舞台無法建立，請使用下方的圖表（2D）。</Notice>}
        <div className="sl-btnrow">
          <button type="button" className="sl-primary" onClick={() => useLabClock.getState().replay()} data-testid="lab-sun-replay">從第 0 天重播</button>
          <button type="button" onClick={() => handle && director.current?.go({ bodyId: 'sun', distanceRadii: SHOT_NEAR, yawRad: sideYaw(handle.controller, 'sun', 'earth', 82), pitchRad: 0.22 })} data-testid="lab-sun-reframe">重新取景</button>
        </div>
        <p className="sl-phase" role="status" data-testid="lab-sun-phase">第 {days.toFixed(0)} 天：<strong>{stage}</strong></p>
        <Slider label="活動區緯度" unit="°" value={latitude} min={8} max={35} step={1} onChange={setLatitude} testId="lab-sun-lat" />
        <Toggle label="被纏繞的磁力線" hint="深藍＝仍沿經線；深紅＝已被拉向東西方向" checked={showWinding} onChange={setShowWinding} testId="lab-sun-winding" />
        <Toggle label="活動區磁環、電漿流動與日珥" checked={showLoops} onChange={setShowLoops} testId="lab-sun-loops" />
        <Toggle label="結尾示意爆發（閃焰＋CME 起始）" hint="假設的教學情境：多數活動區不會這樣爆發" checked={eruption} onChange={setEruption} testId="lab-sun-eruption" />
        <div className="sl-btnrow" role="group" aria-label="觀測波段示意（合成，非觀測影像）">
          {(Object.keys(BANDS) as Band[]).map((k) => (
            <button key={k} type="button" className={band === k ? 'sl-primary' : undefined} aria-pressed={band === k} onClick={() => setBand(k)} data-testid={`lab-sun-band-${k}`}>{BANDS[k].label}</button>
          ))}
        </div>
        <p className="sl-hint" data-testid="lab-sun-band-note">{band === 'white' ? '' : '教學合成外觀，非觀測影像。'}{BANDS[band].note}</p>
        <Readouts>
          <Readout label="經過時間" value={days.toFixed(0)} unit="天" />
          <Readout label="赤道自轉週期" value={siderealPeriodDays(0).toFixed(2)} unit="天" />
          <Readout label="緯度 60° 自轉週期" value={siderealPeriodDays(60).toFixed(2)} unit="天" />
          <Readout label="緯度 30° 落後赤道" value={shearLagDeg(30, days).toFixed(0)} unit="°" />
          <Readout label="緯度 60° 落後赤道" value={(shearLagDeg(60, days) / 360).toFixed(2)} unit="圈" />
          <Readout label="磁環浮現程度" value={(e * 100).toFixed(0)} unit="%" note="概念敘事，非模型輸出" />
          <Readout label="黑子面積（領先／後隨）" value={`${(SpotField.area(days, true) * 100).toFixed(0)}／${(SpotField.area(days, false) * 100).toFixed(0)}`} unit="%" note="概念敘事，非模型輸出" />
          <Readout label="日珥累積" value={(Prominence.mass(days) * 100).toFixed(0)} unit="%" note="概念敘事，非模型輸出" />
        </Readouts>
        <Notice kind="info">赤道轉得比高緯快，所以同一條經線上的點會被拉開。把活動區緯度調高再重播：磁環的傾角（Joy 定律）變大；南北半球的領先極性相反（Hale 定律）。</Notice>
        <ModelCard level="concept" title="較差自轉纏繞與活動區浮現" sourceIds={['snodgrassUlrich1990', 'chenHale2025']} limits={['各緯度的轉速取自 Snodgrass & Ulrich (1990) 表面自轉剖面（verified）；「磁力線凍結在電漿上被剪切」是概念圖像，只呈現剪切這一項——真實太陽有擴散、對流、子午環流與磁浮現，纏繞不會無限累積。', '表面剖面被直接套用到畫在表面的磁力線；真正的剪切發生在對流層內部（差旋層），本實驗沒有內部自轉模型。', '「第 ' + EMERGE_START_DAY + '–' + EMERGE_END_DAY + ' 天浮現」是教學敘事的時間設定，不是模型算出的浮現時間。', '磁環由既有勢場模型（埋藏偶極，approx）追蹤；沿磁環流動的電漿是示意，流速、方向與亮度未建模。場強為無因次值，不換算特斯拉。', '座標隨赤道一起轉、自轉軸取黃道北（與真實太陽自轉軸相差約 7°）；與日面貼圖上的黑子位置無對應關係。', '黑子畫在磁環足點：隨浮現成長、第 ' + SPOT_DECAY_START_DAY + ' 天起後隨黑子先衰減——成長與衰減的時間表是教學設定（真實黑子壽命為數天到數週，與此時間軸不成比例），不是通量傳輸模型。', '日珥（環頂累積、沿磁環滑落的日冕雨）、閃焰光變與 CME 起始都是概念示意：累積速率、爆發時刻、拋出速度與形狀皆為教學設定，不是模型輸出；爆發段為慢動作，時間不按比例。多數活動區不會爆發，本實驗無法預測哪一個會。', 'Hα／EUV 是教學合成外觀（調整日面顏色、邊緣與磁環亮度），不是觀測影像，也不是輻射轉移計算；沒有呈現暗條、色球網絡、冕洞等真實特徵。', 'CME 粒子雲為示意粒子（與日地事件頁共用），不是 MHD 模擬；本頁不計算 CME 是否朝向地球。']} />
      </div>
    </Card>
  );
}
