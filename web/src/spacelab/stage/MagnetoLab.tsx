import { useEffect, useMemo, useRef } from 'react';
import { useAppStore } from '../../app/store';
import type { AuroraLayer, GlowLineLayer, ParticleLayer, RevolvedSurfaceLayer } from '../../render/visuals/labLayers';
import { magnetopause } from '../../science';
import { buildTrappedParticle } from '../earthField';
import type { LabScene } from '../scene';
import { useLabClock } from '../sim/labClock';
import { AURORA_HEIGHT_EXAGGERATION, DEFAULT_MAGNETO, MAG_CAPACITY, MAG_DURATION_S, MAG_TIME_COMPRESSION, MagnetoSim, PrecipitationSim, auroraGeometry, boundaryTimeline, type MagnetoPhase, type WindState } from '../sim/magnetoSim';
import { Card, LineChart, ModelCard, Notice, Readout, Readouts, Segmented, Slider, Toggle } from '../ui';
import { CameraDirector, sideYaw } from './director';
import { useMagnetoLab, useStageUi, type MagnetoShot } from './stageStore';
import { useStage, type Controller } from './useStage';

const PHASE: Readonly<Record<MagnetoPhase, string>> = { quiet: '平靜', approaching: '增壓段接近中（地球附近尚無變化）', compressed: '增壓中：磁層被壓縮', recovering: '恢復中' };
const SHOTS: readonly { id: MagnetoShot; label: string }[] = [{ id: 'overview', label: '全景' }, { id: 'dayside', label: '日側邊界' }, { id: 'inner', label: '輻射帶粒子' }, { id: 'aurora', label: '極區極光' }];
const SHOT_DEF: Readonly<Record<MagnetoShot, { distanceRadii: number; towardDeg: number; pitchRad: number }>> = {
  overview: { distanceRadii: 86, towardDeg: 12, pitchRad: 0.34 },
  dayside: { distanceRadii: 40, towardDeg: 38, pitchRad: 0.22 },
  inner: { distanceRadii: 15, towardDeg: 20, pitchRad: 0.5 },
  aurora: { distanceRadii: 4.4, towardDeg: -150, pitchRad: 0.95 },
};
const PRESETS: readonly { label: string; storm: WindState }[] = [
  { label: '強烈增壓＋南向 IMF', storm: DEFAULT_MAGNETO.storm },
  { label: '溫和增壓', storm: { densityCm3: 10, speedKmS: 480, bzNt: -3 } },
  { label: '強烈增壓但北向 IMF', storm: { densityCm3: 20, speedKmS: 650, bzNt: 8 } },
];
const TRAIL = 90;
/** 捕獲粒子播放：一圈漂移約對應的動畫秒數（與太陽風的時間壓縮不同，介面上分開標示）。 */
const DRIFT_PLAY_S = 26;

interface Track {
  readonly points: Float32Array;
  readonly count: number;
  readonly color: readonly [number, number, number];
  readonly loops: boolean;
}

function track(species: 'proton' | 'electron', energyEv: number, l: number, pitchDeg: number, color: readonly [number, number, number]): Track {
  const d = buildTrappedParticle({ species, energyEv, l, pitchDeg });
  const segs = d.stats.segments;
  const points = new Float32Array((segs + 1) * 3);
  for (let i = 0; i < segs; i += 1) points.set(d.positions.subarray(i * 6, i * 6 + 3), i * 3);
  if (segs > 0) points.set(d.positions.subarray((segs - 1) * 6 + 3, segs * 6), segs * 3);
  return { points, count: segs + 1, color, loops: d.stats.end !== 'stopped' };
}

interface Layers {
  wind: ParticleLayer;
  field: GlowLineLayer;
  orbit: GlowLineLayer;
  mp: RevolvedSurfaceLayer;
  bs: RevolvedSurfaceLayer;
  trapped: ParticleLayer;
  rain: ParticleLayer;
  aurora: AuroraLayer;
  air: RevolvedSurfaceLayer;
  director: CameraDirector;
}

function go(c: Controller, director: CameraDirector, shot: MagnetoShot): void {
  const d = SHOT_DEF[shot];
  director.go({ bodyId: 'earth', distanceRadii: d.distanceRadii, yawRad: sideYaw(c, 'earth', 'sun', d.towardDeg), pitchRad: d.pitchRad });
}

/**
 * 地球磁層動態實驗（D5／D6）：太陽風由左側（太陽方向）吹來，在弓形震波減速加熱（變暖色）、沿磁層頂繞流；
 * 高速高密度的增壓段抵達後磁層頂才內縮，之後恢復。內部是 Boris 積分的捕獲粒子與極區沉降、極光。
 */
export function MagnetoLab({ scene }: { scene: LabScene }) {
  const c = scene.controller;
  const dispatch = useAppStore((s) => s.dispatch);
  const { storm, showWind, showField, showBoundaries, showTrapped, showAurora, shot, live, set } = useMagnetoLab();
  const seed = useLabClock((s) => s.seed);
  const tUi = useLabClock((s) => s.tUi);
  const { handle, failed } = useStage(c, true);
  const layers = useRef<Layers | null>(null);
  const params = useMemo(() => ({ ...DEFAULT_MAGNETO, storm }), [storm]);
  const sim = useMemo(() => new MagnetoSim(params, seed), [params, seed]);
  const rain = useMemo(() => new PrecipitationSim(900, seed), [seed]);
  const timeline = useMemo(() => boundaryTimeline(params), [params]);
  const tracks = useMemo<Track[]>(() => [track('proton', 1e7, 3, 60, [0.3, 1.25, 0.55]), track('proton', 1e7, 4, 32, [1.2, 1.1, 0.3]), track('proton', 1e7, 3, 4, [1.3, 0.5, 0.9])], []);
  const liveRef = useRef({ sim, rain, tracks, showWind, showField, showBoundaries, showTrapped, showAurora });
  liveRef.current = { sim, rain, tracks, showWind, showField, showBoundaries, showTrapped, showAurora };

  useEffect(() => {
    useLabClock.getState().configure({ duration: MAG_DURATION_S, loop: false });
    useStageUi.getState().setTimeNote(`教學時間壓縮：1 動畫秒 ＝ ${MAG_TIME_COMPRESSION} 秒（捕獲粒子另以慢動作播放）`);
    return () => {
      useStageUi.getState().setTimeNote('');
      useMagnetoLab.getState().set({ live: null });
    };
  }, []);

  // 參數改變：情境從頭播放
  useEffect(() => {
    useLabClock.getState().replay();
  }, [params]);

  useEffect(() => {
    if (!handle) return undefined;
    const a = handle.anchor('earth', 'sun');
    if (!a) return undefined;
    const L = handle.layers;
    const made: Layers = {
      wind: handle.stage.add(new L.ParticleLayer(a, MAG_CAPACITY, 'mag-wind', { trails: true, minPx: 1.4, maxPx: 9 })),
      field: handle.stage.add(new L.GlowLineLayer(a, 'mag-field')),
      orbit: handle.stage.add(new L.GlowLineLayer(a, 'mag-geo-orbit', { flowSpeed: 0.05, flowScale: 40 })),
      mp: handle.stage.add(new L.RevolvedSurfaceLayer(a, 'mag-magnetopause', 72, 64, [1.0, 0.72, 0.18], { opacity: 0.02, rim: 0.3, flow: 2.2, order: 4 })),
      bs: handle.stage.add(new L.RevolvedSurfaceLayer(a, 'mag-bowshock', 64, 64, [1.0, 0.38, 0.3], { opacity: 0.012, rim: 0.2, flow: 3.0, order: 4 })),
      trapped: handle.stage.add(new L.ParticleLayer(a, TRAIL * 3, 'mag-trapped', { trails: true, minPx: 1.8, maxPx: 30 })),
      rain: handle.stage.add(new L.ParticleLayer(a, 900, 'mag-precipitation', { trails: true, minPx: 1.2, maxPx: 14 })),
      aurora: handle.stage.add(new L.AuroraLayer(a, 'mag-aurora')),
      air: handle.stage.add(new L.RevolvedSurfaceLayer(a, 'mag-atmosphere', 40, 56, [0.35, 0.62, 1.0], { opacity: 0.0, rim: 0.55, order: 2 })),
      director: new CameraDirector(handle.controller),
    };
    layers.current = made;
    made.air.setProfile(() => 1.02, Math.PI);
    // 同步軌道（6.6 R_E）參考圈
    const ring = new Float32Array(180 * 6);
    const ringC = new Float32Array(180 * 8);
    const ringF = new Float32Array(180 * 2);
    for (let i = 0; i < 180; i += 1) {
      const p0 = (i / 180) * Math.PI * 2;
      const p1 = ((i + 1) / 180) * Math.PI * 2;
      ring.set([6.6 * Math.cos(p0), 6.6 * Math.sin(p0), 0, 6.6 * Math.cos(p1), 6.6 * Math.sin(p1), 0], i * 6);
      ringC.set([0.6, 1.0, 0.6, 0.5, 0.6, 1.0, 0.6, 0.5], i * 8);
      ringF.set([i / 180, (i + 1) / 180], i * 2);
    }
    made.orbit.setSegments({ positions: ring, rgba: ringC, flow: ringF });

    let shape = -1;
    let shapeWait = 0;
    let auroraAct = -1;
    let uiClock = 0;
    let simRef: MagnetoSim | null = null;
    handle.stage.onFrame = (dt) => {
      useLabClock.getState().tick(dt);
      const t = useLabClock.getState().t;
      const s = liveRef.current;
      if (simRef !== s.sim) {
        simRef = s.sim;
        shape = -1;
        auroraAct = -1;
      }
      s.sim.advanceTo(t);
      made.wind.commit(s.showWind ? s.sim.write(made.wind) : 0, 0.5);

      shapeWait -= dt;
      if (shape !== s.sim.shapeVersion && shapeWait <= 0) {
        shape = s.sim.shapeVersion;
        shapeWait = 0.1;
        const mp = s.sim.magnetopause;
        const bow = s.sim.bowShockStandoffRe;
        made.mp.setProfile((th) => magnetopause.magnetopauseRadiusRe(mp, th), (150 * Math.PI) / 180);
        made.bs.setProfile((th) => magnetopause.bowShockRadiusRe(bow, th), (128 * Math.PI) / 180);
        made.field.setSegments(s.sim.fieldLineSegments());
      }
      made.mp.object.visible = s.showBoundaries;
      made.bs.object.visible = s.showBoundaries;
      made.mp.time = t;
      made.bs.time = t;
      const arrival = s.sim.arrivalS;
      const pulse = arrival !== null ? Math.max(0, 1 - (t - arrival) / 2.5) * (t >= arrival ? 1 : 0) : 0;
      made.mp.pulse = pulse * 2.2;
      made.bs.pulse = pulse * 3;
      made.field.object.visible = s.showField && made.field.segmentCount > 0;
      made.orbit.object.visible = s.showField;
      made.orbit.time = t;

      // 捕獲粒子：沿 Boris 積分結果播放（頭亮尾暗）
      let k = 0;
      if (s.showTrapped) {
        for (const tr of s.tracks) {
          if (tr.count < 4) continue;
          const span = tr.loops ? tr.count : tr.count + 240;
          const head = Math.floor(((t / DRIFT_PLAY_S) * s.tracks[0]!.count) % span);
          for (let j = 0; j < TRAIL; j += 1) {
            let idx = head - j * 2;
            if (tr.loops) idx = ((idx % tr.count) + tr.count) % tr.count;
            const gone = idx < 0 || idx >= tr.count - 1;
            const ii = gone ? 0 : idx;
            const w = k * 3;
            made.trapped.position.set(tr.points.subarray(ii * 3, ii * 3 + 3), w);
            made.trapped.tail.set(tr.points.subarray(Math.max(0, ii - 2) * 3, Math.max(0, ii - 2) * 3 + 3), w);
            made.trapped.color.set(tr.color, w);
            const f = 1 - j / TRAIL;
            made.trapped.size[k] = j === 0 ? 0.3 : 0.06 + 0.1 * f;
            made.trapped.alpha[k] = gone ? 0 : j === 0 ? 1 : 0.75 * f * f;
            k += 1;
          }
        }
      }
      made.trapped.commit(k, 0.9);

      const act = s.sim.activity;
      if (Math.abs(act - auroraAct) > 0.03) {
        auroraAct = act;
        made.aurora.setGeometry(auroraGeometry(act));
      }
      made.aurora.object.visible = s.showAurora;
      made.aurora.time = t;
      made.aurora.setState(0.55 + 2.4 * act, act);
      made.rain.commit(s.showAurora ? s.rain.write(t, act, made.rain) : 0, 0.8);

      made.director.update(dt);
      uiClock += dt;
      if (uiClock > 0.2) {
        uiClock = 0;
        useMagnetoLab.getState().set({ live: { phase: s.sim.phase, standoffRe: s.sim.magnetopause.standoffRe, bowShockRe: s.sim.bowShockStandoffRe, pressureNPa: s.sim.dynamicPressureNPa, bzNt: s.sim.bzNt, activity: act, arrivalS: arrival, particles: s.sim.particleCount } });
      }
    };
    return () => {
      handle.stage.onFrame = null;
      layers.current = null;
    };
  }, [handle]);

  // 進入實驗：真實尺度、聚焦地球、隱藏軌道線；切換鏡位時取景
  useEffect(() => {
    if (!handle) return undefined;
    dispatch({ type: 'setScale', mode: 'real' });
    dispatch({ type: 'focus', bodyId: 'earth' });
    handle.controller.command({ type: 'showOrbits', visible: false });
    return () => handle.controller.command({ type: 'showOrbits', visible: true });
  }, [handle, dispatch]);
  useEffect(() => {
    if (handle && layers.current) go(handle.controller, layers.current.director, shot);
  }, [handle, shot]);

  const setStorm = (p: Partial<WindState>): void => set({ storm: { ...storm, ...p } });
  const geoExposed = live !== null && live.standoffRe < 6.6;
  return (
    <Card title="地球磁層動態實驗（3D）">
      <div id="lab-magneto" data-testid="lab-magneto" data-ready={handle ? 'true' : 'false'} data-phase={live?.phase ?? ''}>
        {failed && <Notice kind="warn">3D 舞台無法建立，請使用下方的圖表（2D）。</Notice>}
        <Segmented label="鏡位" value={shot} options={SHOTS} onChange={(v) => set({ shot: v })} />
        <div className="sl-btnrow">
          <button type="button" onClick={() => handle && layers.current && go(handle.controller, layers.current.director, shot)} data-testid="lab-mag-reframe">重新取景</button>
          <button type="button" className="sl-primary" onClick={() => useLabClock.getState().replay()} data-testid="lab-mag-replay">重播「平靜→增壓→恢復」</button>
        </div>
        <p className="sl-phase" role="status" data-testid="lab-mag-phase">目前階段：<strong>{live ? PHASE[live.phase] : '—'}</strong>{live?.arrivalS != null && `（前緣於 ${live.arrivalS.toFixed(1)} s 抵達弓形震波）`}</p>
        <div className="sl-btnrow" role="group" aria-label="增壓段預設">
          {PRESETS.map((p) => <button key={p.label} type="button" aria-pressed={p.storm.densityCm3 === storm.densityCm3 && p.storm.speedKmS === storm.speedKmS && p.storm.bzNt === storm.bzNt} onClick={() => set({ storm: p.storm })}>{p.label}</button>)}
        </div>
        <Slider label="增壓段數密度" unit="cm⁻³" value={storm.densityCm3} min={5} max={40} step={1} onChange={(v) => setStorm({ densityCm3: v })} testId="lab-mag-density" />
        <Slider label="增壓段速率" unit="km/s" value={storm.speedKmS} min={400} max={1000} step={10} onChange={(v) => setStorm({ speedKmS: v })} testId="lab-mag-speed" />
        <Slider label="增壓段 IMF B_z" unit="nT" value={storm.bzNt} min={-25} max={15} step={1} onChange={(v) => setStorm({ bzNt: v })} testId="lab-mag-bz" />
        <Toggle label="太陽風粒子與繞流" checked={showWind} onChange={(v) => set({ showWind: v })} testId="lab-mag-wind" />
        <Toggle label="磁層頂與弓形震波" checked={showBoundaries} onChange={(v) => set({ showBoundaries: v })} testId="lab-mag-boundaries" />
        <Toggle label="磁力線與同步軌道" hint="日側壓縮為鏡像偶極示意、夜側拉伸為概念示意" checked={showField} onChange={(v) => set({ showField: v })} testId="lab-mag-field" />
        <Toggle label="捕獲粒子（Boris 積分）" hint="在純偶極場中積分：迴旋、彈跳、漂移、沉降" checked={showTrapped} onChange={(v) => set({ showTrapped: v })} testId="lab-mag-trapped" />
        <Toggle label="極區沉降與極光" checked={showAurora} onChange={(v) => set({ showAurora: v })} testId="lab-mag-aurora" />
        <p className="sl-legendrow" aria-label="圖例">
          <span className="sl-legend"><i style={{ background: '#9fd4ff' }} />太陽風（上游）</span>
          <span className="sl-legend"><i style={{ background: '#ffb060' }} />震波後受壓縮加熱的磁鞘</span>
          <span className="sl-legend"><i style={{ background: '#ffb703' }} />磁層頂（Shue 1998）</span>
          <span className="sl-legend"><i style={{ background: '#ff6a55' }} />弓形震波</span>
          <span className="sl-legend"><i style={{ background: '#52ccff' }} />磁力線</span>
          <span className="sl-legend"><i style={{ background: '#99ff99' }} />同步軌道 6.6 R_E</span>
          <span className="sl-legend"><i style={{ background: '#4dff8c' }} />捕獲質子（L=3）</span>
          <span className="sl-legend"><i style={{ background: '#ffe14d' }} />捕獲質子（L=4，彈跳到較高緯）</span>
          <span className="sl-legend"><i style={{ background: '#ff80e5' }} />損失錐內的質子（沉降）</span>
        </p>
        <Readouts>
          <Readout label="鼻尖動壓" value={live ? live.pressureNPa.toFixed(2) : '—'} unit="nPa" />
          <Readout label="磁層頂日下點" value={live ? live.standoffRe.toFixed(2) : '—'} unit="R_E" note={geoExposed ? '同步軌道已在磁層頂外' : undefined} />
          <Readout label="弓形震波日下點" value={live ? live.bowShockRe.toFixed(2) : '—'} unit="R_E" />
          <Readout label="鼻尖 IMF B_z" value={live ? live.bzNt.toFixed(1) : '—'} unit="nT" />
          <Readout label="概念活動度" value={live ? live.activity.toFixed(2) : '—'} note="教學示意，不是 Kp" />
          <Readout label="太陽風示蹤粒子" value={live ? String(live.particles) : '—'} />
        </Readouts>
        <LineChart
          title="磁層頂日下點距離隨情境時間"
          xLabel="動畫時間（s）"
          yLabel="r₀（R_E）"
          height={190}
          yDomain={[4, 13]}
          series={[{ label: 'r₀(t)（Shue 1998＋一階鬆弛）', color: '#ffb703', points: timeline.map((r) => [r.t, r.standoffRe] as const) }]}
          markers={[{ y: 6.6, label: '同步軌道', color: '#4ade80' }, { x: params.onsetS, label: '增壓段出發', color: '#9aa8c4' }, { x: Math.min(tUi, MAG_DURATION_S), label: '現在', color: '#ffffff' }]}
        />
        <Notice kind="info">增壓段從上游出發後要飛一段時間才到地球：在它抵達弓形震波之前，磁層完全不變。南向 B_z 讓邊界再內縮、極光更亮更往低緯；改成北向再重播比較。</Notice>
        <Notice kind="warn">這是設定條件下的教學情境，不是預報。粒子軌跡（綠／黃／粉）是在<strong>純偶極場</strong>中積分的，和畫面上「被壓縮的磁力線」不是同一個場模型；它們的播放速度也與太陽風不同（一圈漂移約 {DRIFT_PLAY_S} 動畫秒，真實約 94 秒）。</Notice>
        <ModelCard level="concept" title="磁層動態情境" sourceIds={['shue1998', 'farrisRussell1994', 'chapmanFerraro1931', 'boris1970']} limits={['磁層頂位置用 Shue 1998 經驗模型（穩態）；邊界跟上新太陽風的過程以一階鬆弛表示，時間常數是教學設定，不是模擬結果。', '磁鞘中的減速、加熱顏色與繞流流線是運動學示意，不是 MHD 或氣體動力解；沒有磁重聯、沒有磁尾電流片、沒有次暴。', '磁力線：日側為平面鏡像偶極（概念），夜側拉伸為示意；偶極軸取黃道北，沒有傾角與日變化。', '捕獲粒子是 10 MeV 質子在靜態純偶極場的 Boris 積分（simulated）；沉降粒子與極光幕為程序化教學示意（不是觀測影像），極光粒子實際上主要是 keV 級電子；光幕高度誇大 ' + AURORA_HEIGHT_EXAGGERATION + ' 倍，地球外圍的藍色光暈只是大氣示意。', '概念活動度只用來驅動極光亮度，不是 Kp／Dst，也不代表增壓必然引發磁暴或極光。']} />
      </div>
    </Card>
  );
}
