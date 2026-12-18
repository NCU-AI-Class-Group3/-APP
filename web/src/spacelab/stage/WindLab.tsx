import { useEffect, useMemo, useRef } from 'react';
import { useAppStore } from '../../app/store';
import type { GlowLineLayer, ParticleLayer, RevolvedSurfaceLayer } from '../../render/visuals/labLayers';
import type { LabScene } from '../scene';
import { useLabClock } from '../sim/labClock';
import { WIND_CAPACITY, WIND_TIME_COMPRESSION, WindSim, type WindView } from '../sim/windSim';
import { Card, ModelCard, Notice, Readout, Readouts, Segmented, Slider, Toggle } from '../ui';
import { CameraDirector, type Shot } from './director';
import { useStageUi, useWindLab } from './stageStore';
import { useStage } from './useStage';

const SHOTS: Readonly<Record<WindView, Shot>> = {
  near: { bodyId: 'sun', distanceRadii: 46, yawRad: 0.6, pitchRad: 0.32 },
  helio: { bodyId: 'sun', distanceRadii: 640, yawRad: 0.35, pitchRad: 1.02 },
};
const VIEWS = [{ id: 'near', label: '近日：加速與音速點' }, { id: 'helio', label: '日球層：Parker 螺旋' }] as const;

interface Layers {
  particles: ParticleLayer;
  spiral: GlowLineLayer;
  critical: RevolvedSurfaceLayer;
  director: CameraDirector;
}

/**
 * 太陽風動態實驗（D4）：示蹤電漿團依 Parker v(r) 由日冕向外流動；顏色由橙（次音速）轉藍白（超音速），
 * 拖尾長度代表速度；金色電漿團來自同一個旋轉足點，連成 Parker 螺旋。參數與下方圖表共用。
 */
export function WindLab({ scene }: { scene: LabScene }) {
  const c = scene.controller;
  const dispatch = useAppStore((s) => s.dispatch);
  const real = useAppStore((s) => s.scaleMode) === 'real';
  const { temperatureMK, densityCm3, view, showParticles, showSpiral, showCritical, tracked, set } = useWindLab();
  const seed = useLabClock((s) => s.seed);
  const { handle, failed } = useStage(c, true);
  const layers = useRef<Layers | null>(null);
  const sim = useMemo(() => new WindSim({ temperatureMK, densityCm3, view }, seed), [temperatureMK, densityCm3, view, seed]);
  const live = useRef({ sim, base: null as Float32Array | null, real, showParticles, showSpiral, showCritical, view });
  live.current = { ...live.current, sim, real, showParticles, showSpiral, showCritical, view };

  useEffect(() => {
    useLabClock.getState().configure({ duration: null, loop: true });
    return () => {
      useStageUi.getState().setTimeNote('');
      useWindLab.getState().set({ tracked: null });
    };
  }, []);

  useEffect(() => {
    const hours = WIND_TIME_COMPRESSION[view] / 3600;
    useStageUi.getState().setTimeNote(`教學時間壓縮：1 動畫秒 ＝ ${hours} 小時`);
  }, [view]);

  // 圖層：舞台就緒後建立一次
  useEffect(() => {
    if (!handle) return undefined;
    const a = handle.anchor('sun', 'earth');
    if (!a) return undefined;
    const L = handle.layers;
    const made: Layers = {
      particles: handle.stage.add(new L.ParticleLayer(a, WIND_CAPACITY, 'wind-particles', { trails: true })),
      spiral: handle.stage.add(new L.GlowLineLayer(a, 'wind-spiral', { flowSpeed: 0.3, flowScale: 5 })),
      critical: handle.stage.add(new L.RevolvedSurfaceLayer(a, 'wind-critical', 40, 56, [1.0, 0.72, 0.25], { opacity: 0.01, rim: 0.11 })),
      director: new CameraDirector(handle.controller),
    };
    layers.current = made;
    let uiClock = 0;
    handle.stage.onFrame = (dt) => {
      const clock = useLabClock.getState();
      clock.tick(dt);
      const s = live.current;
      const comp = WIND_TIME_COMPRESSION[s.view];
      const tS = useLabClock.getState().t * comp;
      const n = s.real && s.showParticles ? s.sim.evaluate(tS, made.particles, comp * 0.22) : 0;
      made.particles.commit(n, 0.5);
      made.spiral.object.visible = s.real && s.showSpiral && made.spiral.segmentCount > 0;
      if (s.base) made.spiral.rotateZFrom(s.base, s.sim.footLongitude(tS));
      made.spiral.time = useLabClock.getState().t;
      made.critical.object.visible = s.real && s.showCritical && s.view === 'near';
      made.director.update(dt);
      uiClock += dt;
      if (uiClock > 0.2) {
        uiClock = 0;
        const p = s.sim.tracked(tS);
        useWindLab.getState().set({ tracked: { radiusRsun: p.radiusRsun, speedKmS: p.speedKmS, mach: p.mach } });
      }
    };
    return () => {
      handle.stage.onFrame = null;
      layers.current = null;
    };
  }, [handle]);

  // 參數或種子改變：重建螺旋線與臨界面（粒子由 sim 逐幀計算，不需重建）
  useEffect(() => {
    const L = layers.current;
    if (!L) return;
    const seg = sim.spiralSegments(0);
    live.current.base = seg.positions.slice();
    L.spiral.setSegments(seg);
    const rc = sim.profile.criticalRadiusRsun;
    L.critical.setProfile(() => rc, Math.PI);
  }, [sim, handle]);

  // 進入實驗與切換視角時自動取景（真實尺度、聚焦太陽）
  useEffect(() => {
    if (!handle) return;
    dispatch({ type: 'setScale', mode: 'real' });
    dispatch({ type: 'focus', bodyId: 'sun' });
    layers.current?.director.go(SHOTS[view]);
    // 近日視角隱藏行星軌道線（會穿過畫面）；日球層視角保留作為尺度參考。離開實驗時恢復
    handle.controller.command({ type: 'showOrbits', visible: view === 'helio' });
    return () => handle.controller.command({ type: 'showOrbits', visible: true });
  }, [handle, view, dispatch]);

  const p = sim.profile;
  const status = !tracked ? '—' : tracked.mach < 1 ? '次音速（仍在加速）' : '已超音速';
  return (
    <Card title="太陽風動態實驗（3D）">
      <div id="lab-wind" data-testid="lab-wind" data-ready={handle ? 'true' : 'false'}>
        {failed && <Notice kind="warn">3D 舞台無法建立，請使用下方的圖表（2D）。</Notice>}
        {!real && (
          <Notice kind="warn">
            這個實驗只在真實尺度下繪製。<button type="button" onClick={() => dispatch({ type: 'setScale', mode: 'real' })}>切到真實尺度</button>
          </Notice>
        )}
        <Segmented label="視角" value={view} options={VIEWS} onChange={(v) => set({ view: v })} />
        <div className="sl-btnrow">
          <button type="button" onClick={() => layers.current?.director.go(SHOTS[view])} data-testid="lab-wind-reframe">重新取景</button>
        </div>
        <Slider label="日冕溫度 T" unit="MK" value={temperatureMK} min={0.5} max={3} step={0.05} onChange={(v) => set({ temperatureMK: v })} format={(v) => v.toFixed(2)} testId="lab-wind-temp" />
        <Slider label="1 AU 質子數密度" unit="cm⁻³" value={densityCm3} min={1} max={30} step={0.5} onChange={(v) => set({ densityCm3: v })} testId="lab-wind-density" />
        <Toggle label="電漿團（示蹤粒子）" checked={showParticles} onChange={(v) => set({ showParticles: v })} testId="lab-wind-particles" />
        <Toggle label="Parker 螺旋磁力線" hint="金色電漿團來自同一個旋轉足點" checked={showSpiral} onChange={(v) => set({ showSpiral: v })} testId="lab-wind-spiral" />
        <Toggle label="音速臨界面" hint="只在近日視角顯示" checked={showCritical} onChange={(v) => set({ showCritical: v })} testId="lab-wind-critical" />
        <p className="sl-legendrow" aria-label="圖例">
          <span className="sl-legend"><i style={{ background: '#ff9d3c' }} />次音速</span>
          <span className="sl-legend"><i style={{ background: '#9fd4ff' }} />超音速（拖尾越長越快）</span>
          <span className="sl-legend"><i style={{ background: '#ffd24a' }} />同一足點釋放的電漿團</span>
          <span className="sl-legend"><i style={{ background: '#ffffff' }} />被追蹤的一團</span>
          <span className="sl-legend"><i style={{ background: '#ff73d9' }} />磁力線（螺旋）</span>
          <span className="sl-legend"><i style={{ background: '#ffb84a' }} />音速臨界面</span>
        </p>
        <Readouts>
          <Readout label="被追蹤電漿團的距離" value={tracked ? tracked.radiusRsun.toFixed(tracked.radiusRsun < 30 ? 2 : 0) : '—'} unit="R☉" />
          <Readout label="它的速度" value={tracked ? tracked.speedKmS.toFixed(0) : '—'} unit="km/s" note={status} />
          <Readout label="馬赫數" value={tracked ? tracked.mach.toFixed(2) : '—'} />
          <Readout label="臨界半徑 r_c" value={p.criticalRadiusRsun.toFixed(2)} unit="R☉" />
          <Readout label="1 AU 風速" value={p.speedAt1AuKmS.toFixed(0)} unit="km/s" />
          <Readout label="顯示的電漿團" value={String(sim.ambientCount)} note={sim.saturated ? '已達顯示上限（實際通量更高）' : '與通量 n·v 成正比'} />
        </Readouts>
        <Notice kind="info">每一團電漿都只沿徑向向外運動；螺旋是「同一個足點先後釋放的電漿團」連成的線，因為太陽在轉。調高溫度：臨界面內縮、風變快、顏色更早轉藍。</Notice>
        <ModelCard level="simulated" title="Parker 風示蹤粒子" sourceIds={['parker1958']} limits={['運動學對 Parker 等溫模型是精確的，但模型本身是近似：等溫、球對稱、穩態、不含磁力與快慢風結構。', '時間經過壓縮（見播放列）；太陽自轉取相對日地連線的會合週期 27.28 天，不含差動自轉。', '粒子是示蹤用的電漿團，數量與通量成比例但不是真實粒子數；大小與亮度為顯示用。', '日球層視角只在黃道面附近 ±10° 釋放粒子，方便看清螺旋。']} />
      </div>
    </Card>
  );
}
