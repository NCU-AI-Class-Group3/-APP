import { useEffect, useMemo, useRef, useState } from 'react';
import { useAppStore } from '../../app/store';
import { interior } from '../../science';
import type { LabScene } from '../scene';
import { INTERIOR_CAPACITY, InteriorSim, R_CORE, R_CZ, ringSegments } from '../sim/interiorSim';
import { useLabClock } from '../sim/labClock';
import { Card, ModelCard, Notice, Readout, Readouts, Slider, Toggle } from '../ui';
import { CameraDirector, sideYaw } from './director';
import { useStageUi } from './stageStore';
import { useStage, type Controller } from './useStage';

const ZONE = { core: '核心：核融合產能', radiative: '輻射層：光子隨機行走', convective: '對流層：熱電漿翻騰' } as const;
const exp = (v: number): string => (v >= 1e4 || v < 1e-2 ? v.toExponential(2) : v.toFixed(2));

function frame(c: Controller, d: CameraDirector): void {
  d.go({ bodyId: 'sun', distanceRadii: 3.5, yawRad: sideYaw(c, 'sun', 'earth', -52), pitchRad: 0.28 });
}

/**
 * 太陽內部剖面（D3）：把太陽切開一半，看能量怎麼從核心走到表面——核心閃爍（產能）、輻射層的光子
 * 曲折地隨機行走、對流層的電漿上升又下沉、離開光球後直線飛走。日面與日冕在這個實驗中暫時隱藏。
 */
export function InteriorLab({ scene }: { scene: LabScene }) {
  const c = scene.controller;
  const dispatch = useAppStore((s) => s.dispatch);
  const seed = useLabClock((s) => s.seed);
  const { handle, failed } = useStage(c, true);
  const [show, setShow] = useState({ core: true, radiative: true, convective: true, escape: true });
  const [probe, setProbe] = useState(0.5);
  const sim = useMemo(() => new InteriorSim(seed), [seed]);
  const ref = useRef({ sim, show, probe });
  ref.current = { sim, show, probe };
  const director = useRef<CameraDirector | null>(null);
  const here = interior.interiorAt(probe);
  const zone = interior.interiorZone(probe);

  useEffect(() => {
    useLabClock.getState().configure({ duration: null, loop: true });
    useStageUi.getState().setTimeNote('示意動畫：三個區域的時間尺度相差極大，未按比例');
    return () => useStageUi.getState().setTimeNote('');
  }, []);

  useEffect(() => {
    if (!handle) return undefined;
    const a = handle.anchor('sun', 'earth');
    if (!a) return undefined;
    const L = handle.layers;
    const half = Math.PI / 2;
    const surface = handle.stage.add(new L.RevolvedSurfaceLayer(a, 'interior-photosphere', 40, 72, [1.0, 0.6, 0.2], { opacity: 0.035, rim: 0.4, order: 2 }));
    surface.setProfile(() => 1, half);
    const base = handle.stage.add(new L.RevolvedSurfaceLayer(a, 'interior-cz-base', 32, 64, [1.0, 0.35, 0.2], { opacity: 0.02, rim: 0.22, order: 2 }));
    base.setProfile(() => R_CZ, half);
    const coreBall = handle.stage.add(new L.RevolvedSurfaceLayer(a, 'interior-core', 32, 48, [1.0, 0.95, 0.8], { opacity: 0.1, rim: 0.5, order: 2 }));
    coreBall.setProfile(() => R_CORE, Math.PI);
    const rings = handle.stage.add(new L.GlowLineLayer(a, 'interior-rings'));
    const particles = handle.stage.add(new L.ParticleLayer(a, INTERIOR_CAPACITY, 'interior-particles', { trails: true, minPx: 1.6, maxPx: 11 }));
    const dir = new CameraDirector(handle.controller);
    director.current = dir;
    // 暫時隱藏日面與光暈（保留光源，行星照明不變）；離開時還原
    const group = handle.controller.getBodyGroup('sun');
    const hidden = (group?.children ?? []).filter((o) => o.visible && !(o as { isLight?: boolean }).isLight);
    hidden.forEach((o) => { o.visible = false; });
    let lastProbe = -1;
    handle.stage.onFrame = (dt) => {
      useLabClock.getState().tick(dt);
      const t = useLabClock.getState().t;
      const s = ref.current;
      if (s.probe !== lastProbe) {
        lastProbe = s.probe;
        rings.setSegments(ringSegments([{ r: 1, rgba: [1.0, 0.7, 0.3, 0.8] }, { r: R_CZ, rgba: [1.0, 0.4, 0.25, 0.7] }, { r: R_CORE, rgba: [1.0, 0.95, 0.8, 0.7] }, { r: Math.max(0.01, s.probe), rgba: [0.3, 1.2, 1.3, 1.0] }]));
      }
      coreBall.pulse = s.show.core ? 0.6 + 0.4 * Math.sin(t * 2.2) : 0;
      particles.commit(s.sim.write(t, s.show, particles), 0.6);
      dir.update(dt);
    };
    return () => {
      handle.stage.onFrame = null;
      director.current = null;
      hidden.forEach((o) => { o.visible = true; });
    };
  }, [handle]);

  useEffect(() => {
    if (!handle) return undefined;
    dispatch({ type: 'setScale', mode: 'real' });
    dispatch({ type: 'focus', bodyId: 'sun' });
    handle.controller.command({ type: 'showOrbits', visible: false });
    if (director.current) frame(handle.controller, director.current);
    return () => handle.controller.command({ type: 'showOrbits', visible: true });
  }, [handle, dispatch]);

  const tog = (k: keyof typeof show) => (v: boolean): void => setShow({ ...show, [k]: v });
  return (
    <Card title="太陽內部剖面：能量怎麼走出來（3D）">
      <div id="lab-interior" data-testid="lab-interior" data-ready={handle ? 'true' : 'false'}>
        {failed && <Notice kind="warn">3D 舞台無法建立，請使用下方的圖表（2D）。</Notice>}
        <div className="sl-btnrow">
          <button type="button" onClick={() => handle && director.current && frame(handle.controller, director.current)} data-testid="lab-interior-reframe">重新取景</button>
        </div>
        <Toggle label="核心：核融合產能（閃爍）" checked={show.core} onChange={tog('core')} testId="lab-interior-core" />
        <Toggle label="輻射層：光子隨機行走" hint="不斷被吸收再放出，方向隨機，只有很慢的淨向外移動" checked={show.radiative} onChange={tog('radiative')} testId="lab-interior-radiative" />
        <Toggle label="對流層：熱電漿上升、冷卻下沉" hint="亮＝上升的熱電漿；暗＝下沉的較冷電漿" checked={show.convective} onChange={tog('convective')} testId="lab-interior-convective" />
        <Toggle label="光球之外：光子直線飛離" checked={show.escape} onChange={tog('escape')} testId="lab-interior-escape" />
        <Slider label="探針半徑 r／R☉（青色圓）" value={probe} min={0} max={1} step={0.01} onChange={setProbe} testId="lab-interior-probe" />
        <p className="sl-phase" role="status" data-testid="lab-interior-zone">探針所在：<strong>{ZONE[zone]}</strong></p>
        <Readouts>
          <Readout label="溫度（Model S）" value={exp(here.temperatureK)} unit="K" />
          <Readout label="密度（Model S）" value={exp(here.densityGCm3)} unit="g/cm³" />
          <Readout label="對流層底部" value={R_CZ.toFixed(3)} unit="R☉" />
          <Readout label="核心外緣（教學分區）" value={R_CORE.toFixed(2)} unit="R☉" />
        </Readouts>
        <Notice kind="info">三個區域的差別在「能量怎麼移動」：輻射層的光子走得很曲折，所以能量要非常久才出得來；對流層改由整團電漿搬運；離開光球後才是直線飛行。關掉其中幾層可以分開觀察。</Notice>
        <ModelCard level="concept" title="太陽內部能量傳輸示意" sourceIds={['modelS1996']} limits={['分區半徑與探針讀數取自既有的 Model S 抽樣表（對流層底部 0.713 R☉ 為二手引用；核心外緣 0.25 R☉ 是教學慣用分區，實際產能率連續下降、沒有銳利邊界）。', '粒子運動是程序化示意：不是輻射傳輸計算、不是對流模擬；隨機行走的步長、對流胞的大小與數量、閃爍頻率都不是真實比例。', '三個區域的時間尺度相差極大（輻射層遠比對流與直線飛行慢），動畫沒有按比例，也不提供未查證的「光子逃出時間」數字。', '日面、黑子與日冕在本實驗中暫時隱藏，離開後還原；顏色只用來區分區域與上升／下沉，不是溫度色標。']} />
      </div>
    </Card>
  );
}
