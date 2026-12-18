import { useEffect, useMemo, useRef } from 'react';
import { useAppStore } from '../../app/store';
import type { GlowLineLayer, ParticleLayer, RevolvedSurfaceLayer } from '../../render/visuals/labLayers';
import type { LabScene } from '../scene';
import { useLabClock } from '../sim/labClock';
import { PULSE_R0_RSUN, WIND_CAPACITY, WIND_R_HELIO_RSUN, WIND_R_NEAR_RSUN, WIND_TIME_COMPRESSION, WindSim, pulseArrival, pulseFront, type WindPulse, type WindView } from '../sim/windSim';
import { Card, ModelCard, Notice, Readout, Readouts, Segmented, Slider, Toggle } from '../ui';
import { CameraDirector, type Shot } from './director';
import { useStageUi, useWindLab } from './stageStore';
import { useStage } from './useStage';

const SHOTS: Readonly<Record<WindView, Shot>> = {
  near: { bodyId: 'sun', distanceRadii: 46, yawRad: 0.6, pitchRad: 0.32 },
  helio: { bodyId: 'sun', distanceRadii: 640, yawRad: 0.35, pitchRad: 1.02 },
};
const CME_HALF_WIDTH_DEG = 40;
const VIEWS = [{ id: 'near', label: '近日：加速與音速點' }, { id: 'helio', label: '日球層：Parker 螺旋' }] as const;

interface Layers {
  particles: ParticleLayer;
  spiral: GlowLineLayer;
  critical: RevolvedSurfaceLayer;
  cme: RevolvedSurfaceLayer;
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
  const { temperatureMK, densityCm3, view, showParticles, showSpiral, showCritical, tracked, cmeV0KmS, cmeLaunchT, cmeFront, set } = useWindLab();
  const seed = useLabClock((s) => s.seed);
  const { handle, failed } = useStage(c, true);
  const layers = useRef<Layers | null>(null);
  const sim = useMemo(() => new WindSim({ temperatureMK, densityCm3, view }, seed), [temperatureMK, densityCm3, view, seed]);
  const live = useRef({ sim, base: null as Float32Array | null, real, showParticles, showSpiral, showCritical, view, cmeV0KmS, cmeLaunchT });
  live.current = { ...live.current, sim, real, showParticles, showSpiral, showCritical, view, cmeV0KmS, cmeLaunchT };

  useEffect(() => {
    useLabClock.getState().configure({ duration: null, loop: true });
    return () => {
      useStageUi.getState().setTimeNote('');
      useWindLab.getState().set({ tracked: null, cmeLaunchT: null, cmeFront: null });
    };
  }, []);

  useEffect(() => {
    const hours = WIND_TIME_COMPRESSION[view] / 3600;
    useStageUi.getState().setTimeNote(`教學時間壓縮：1 動畫秒 ＝ ${hours} 小時`);
    // 兩個視角的時間壓縮不同：切換視角時取消進行中的 CME，避免前緣位置跳動
    useWindLab.getState().set({ cmeLaunchT: null, cmeFront: null });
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
      cme: handle.stage.add(new L.RevolvedSurfaceLayer(a, 'wind-cme-front', 28, 48, [1.0, 0.42, 0.3], { opacity: 0.05, rim: 0.5, order: 3 })),
      director: new CameraDirector(handle.controller),
    };
    made.cme.object.visible = false;
    layers.current = made;
    let uiClock = 0;
    handle.stage.onFrame = (dt) => {
      const clock = useLabClock.getState();
      clock.tick(dt);
      const s = live.current;
      const comp = WIND_TIME_COMPRESSION[s.view];
      const tS = useLabClock.getState().t * comp;
      // CME（使用者按下噴發後）：前緣位置是 (噴發時刻, 初速, 時間) 的函數，倒回到噴發前就不存在
      const pulse: WindPulse | null = s.cmeLaunchT === null ? null : { launchS: s.cmeLaunchT * comp, v0KmS: s.cmeV0KmS, halfWidthDeg: CME_HALF_WIDTH_DEG };
      const rLimit = (s.view === 'near' ? WIND_R_NEAR_RSUN : WIND_R_HELIO_RSUN) * 1.25;
      const front = pulse ? pulseFront(pulse, s.sim.profile.speedAt1AuKmS, tS) : null;
      const frontShown = front !== null && front.radiusRsun < rLimit;
      made.cme.object.visible = s.real && frontShown;
      if (frontShown) made.cme.setProfile(() => front.radiusRsun, (CME_HALF_WIDTH_DEG * Math.PI) / 180);
      const n = s.real && s.showParticles ? s.sim.evaluate(tS, made.particles, comp * 0.22, frontShown ? pulse : null) : 0;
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
        useWindLab.getState().set({ tracked: { radiusRsun: p.radiusRsun, speedKmS: p.speedKmS, mach: p.mach }, cmeFront: front ? { radiusRsun: front.radiusRsun, speedKmS: front.speedKmS, dbm: front.dbm } : null });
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
  const arrival = useMemo(() => pulseArrival({ launchS: 0, v0KmS: cmeV0KmS, halfWidthDeg: CME_HALF_WIDTH_DEG }, p.speedAt1AuKmS), [cmeV0KmS, p]);
  const rView = view === 'near' ? WIND_R_NEAR_RSUN : WIND_R_HELIO_RSUN;
  const cmeStatus = cmeLaunchT === null ? '尚未噴發' : !cmeFront ? '時間在噴發之前' : cmeFront.radiusRsun > rView * 1.25 ? '已離開這個視角的範圍' : cmeFront.dbm ? '依阻力模型（DBM）減速中' : `${PULSE_R0_RSUN} R☉ 以內：等速示意（DBM 不適用）`;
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
        <fieldset className="sl-fieldset" data-testid="lab-wind-cme" data-launched={cmeLaunchT === null ? 'false' : 'true'}>
          <legend>加入一次 CME（假設的教學情境）</legend>
          <Slider label="CME 初速" unit="km/s" value={cmeV0KmS} min={500} max={2500} step={50} onChange={(v) => set({ cmeV0KmS: v })} testId="lab-wind-cme-v0" />
          <div className="sl-btnrow">
            <button type="button" className="sl-primary" onClick={() => { set({ cmeLaunchT: useLabClock.getState().t }); useLabClock.getState().play(); }} data-testid="lab-wind-cme-launch">朝地球方向噴發</button>
            <button type="button" disabled={cmeLaunchT === null} onClick={() => set({ cmeLaunchT: null, cmeFront: null })} data-testid="lab-wind-cme-clear">清除</button>
          </div>
          <p className="sl-hint" role="status" data-testid="lab-wind-cme-status">{cmeStatus}。紅色前緣掃過時，較慢的背景風被堆在前緣後方（亮橘紅），再後面變稀疏。建議切到「日球層」視角觀察。</p>
        </fieldset>
        <p className="sl-legendrow" aria-label="圖例">
          <span className="sl-legend"><i style={{ background: '#ff9d3c' }} />次音速</span>
          <span className="sl-legend"><i style={{ background: '#9fd4ff' }} />超音速（拖尾越長越快）</span>
          <span className="sl-legend"><i style={{ background: '#ffd24a' }} />同一足點釋放的電漿團</span>
          <span className="sl-legend"><i style={{ background: '#ffffff' }} />被追蹤的一團</span>
          <span className="sl-legend"><i style={{ background: '#ff73d9' }} />磁力線（螺旋）</span>
          <span className="sl-legend"><i style={{ background: '#ffb84a' }} />音速臨界面</span>
          <span className="sl-legend"><i style={{ background: '#ff6a4a' }} />CME 前緣與被掃起的電漿</span>
        </p>
        <Readouts>
          <Readout label="被追蹤電漿團的距離" value={tracked ? tracked.radiusRsun.toFixed(tracked.radiusRsun < 30 ? 2 : 0) : '—'} unit="R☉" />
          <Readout label="它的速度" value={tracked ? tracked.speedKmS.toFixed(0) : '—'} unit="km/s" note={status} />
          <Readout label="馬赫數" value={tracked ? tracked.mach.toFixed(2) : '—'} />
          <Readout label="臨界半徑 r_c" value={p.criticalRadiusRsun.toFixed(2)} unit="R☉" />
          <Readout label="1 AU 風速" value={p.speedAt1AuKmS.toFixed(0)} unit="km/s" />
          <Readout label="顯示的電漿團" value={String(sim.ambientCount)} note={sim.saturated ? '已達顯示上限（實際通量更高）' : '與通量 n·v 成正比'} />
          <Readout label="CME 前緣距離" value={cmeFront ? cmeFront.radiusRsun.toFixed(cmeFront.radiusRsun < 30 ? 1 : 0) : '—'} unit="R☉" />
          <Readout label="CME 前緣速度" value={cmeFront ? cmeFront.speedKmS.toFixed(0) : '—'} unit="km/s" note={cmeFront && !cmeFront.dbm ? '等速示意' : 'DBM（approx）'} />
          <Readout label="到 1 AU 的傳播時間" value={(arrival.transitS / 3600).toFixed(1)} unit="小時" note={`DBM；到達速度 ${arrival.arrivalSpeedKmS.toFixed(0)} km/s`} />
        </Readouts>
        <Notice kind="info">每一團電漿都只沿徑向向外運動；螺旋是「同一個足點先後釋放的電漿團」連成的線，因為太陽在轉。調高溫度：臨界面內縮、風變快、顏色更早轉藍。</Notice>
        <ModelCard level="simulated" title="Parker 風示蹤粒子" sourceIds={['parker1958']} limits={['運動學對 Parker 等溫模型是精確的，但模型本身是近似：等溫、球對稱、穩態、不含磁力與快慢風結構。', '時間經過壓縮（見播放列）；太陽自轉取相對日地連線的會合週期 27.28 天，不含差動自轉。', '粒子是示蹤用的電漿團，數量與通量成比例但不是真實粒子數；大小與亮度為顯示用。', '日球層視角只在黃道面附近 ±10° 釋放粒子，方便看清螺旋。']} />
        <ModelCard level="approx" title="CME 前緣（阻力模型 DBM）與被掃起的背景風" sourceIds={['vrsnak2013']} limits={['這是使用者按下才發生的假設情境，不是預報；方向固定朝地球、半角固定 ' + CME_HALF_WIDTH_DEG + '°、γ 固定 0.5×10⁻⁷ km⁻¹。', 'DBM 只在約 20 R☉ 以外適用；20 R☉ 以內以初速等速外推，純屬示意。背景風速取 Parker 解的 1 AU 值（視為常數）。', '「被掃起堆在前緣後方」是運動學示意：堆積厚度與壓縮比是顯示設定，不是激波（Rankine–Hugoniot）或 MHD 計算；沒有磁雲結構。', '前緣是球冠，不含形變、偏轉與 CME 之間的交互作用。不由 CME 速度推論磁暴等級。']} />
      </div>
    </Card>
  );
}
