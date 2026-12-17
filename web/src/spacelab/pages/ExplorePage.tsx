import { useEffect, useMemo, useRef, useState } from 'react';
import { useAppStore } from '../../app/store';
import type { SunwardOverlay } from '../../render/visuals/sunwardOverlay';
import type { BodyId } from '../../core/types';
import { dbm } from '../../science';
import { buildCmeScene, earthInsideCone } from '../cmeField';
import { buildMagnetosphereScene, buildTrappedParticle, mergeSegments, type TrappedParticleData } from '../earthField';
import { buildParkerScene } from '../heliosphereField';
import type { LabScene } from '../scene';
import { Card, ModelCard, Notice, Readout, Readouts, Segmented, Slider, Toggle } from '../ui';

const BODIES: [string, string][] = [['sun', '太陽'], ['mercury', '水星'], ['venus', '金星'], ['earth', '地球'], ['moon', '月球'], ['mars', '火星'], ['jupiter', '木星'], ['saturn', '土星'], ['uranus', '天王星'], ['neptune', '海王星']];

/** 太陽系探索：既有 3D 場景的快捷控制，加上地球磁層概念圖層。 */
export function ExplorePage({ scene }: { scene: LabScene }) {
  const dispatch = useAppStore((s) => s.dispatch);
  const scaleMode = useAppStore((s) => s.scaleMode);
  return (
    <div className="sl-page sl-page-docked">
      <Card title="太陽系探索">
        <p>原 AstroMap 的高精度星曆 3D 場景。拖曳旋轉、滾輪縮放、點選天體；完整的搜尋、時間控制、天體資訊與 AI 助手在主畫面（按「回到場景」）。</p>
        <div className="sl-btnrow" role="group" aria-label="飛往天體">
          {BODIES.map(([id, name]) => <button key={id} type="button" onClick={() => dispatch({ type: 'focus', bodyId: id })}>{name}</button>)}
        </div>
        <div className="sl-btnrow" role="group" aria-label="尺度模式">
          <button type="button" aria-pressed={scaleMode === 'display'} onClick={() => dispatch({ type: 'setScale', mode: 'display' })}>展示尺度</button>
          <button type="button" aria-pressed={scaleMode === 'real'} onClick={() => dispatch({ type: 'setScale', mode: 'real' })}>真實尺度</button>
        </div>
        <p className="sl-dim">行星位置來自 astronomy-engine 星曆；展示尺度會放大天體以便觀察（非真實比例）。</p>
      </Card>
      <MagnetosphereLayer scene={scene} />
      <ParkerLayer scene={scene} />
      <CmeLayer scene={scene} />
    </div>
  );
}

type Controller = NonNullable<LabScene['controller']>;

/**
 * 向日疊加圖層的生命週期：開啟時動態載入並掛到場景（以 `anchor` 為中心、+X 指向 `target`）；
 * 關閉、換控制器或離開頁面時釋放。`data` 變動只更新線段。
 */
function useOverlay(c: Controller | null, on: boolean, anchor: BodyId, target: BodyId, name: string, data: { positions: Float32Array; colors: Float32Array } | null): { segments: number; failed: boolean } {
  const [segments, setSegments] = useState(0);
  const [failed, setFailed] = useState(false);
  const layer = useRef<SunwardOverlay | null>(null);
  const latest = useRef(data);
  latest.current = data;

  useEffect(() => {
    if (!on || !c) return undefined;
    let cancelled = false;
    const a = c.getBodyGroup(anchor);
    const t = c.getBodyGroup(target);
    const mesh = a?.getObjectByName(anchor);
    if (!a || !t || !mesh) {
      setFailed(true);
      return undefined;
    }
    setFailed(false);
    import('../../render/visuals/sunwardOverlay').then(
      (m) => {
        if (cancelled) return;
        layer.current = new m.SunwardOverlay(a, mesh, t, name);
        setSegments(layer.current.setSegments(latest.current));
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
      layer.current?.dispose();
      layer.current = null;
      setSegments(0);
    };
  }, [on, c, anchor, target, name]);

  useEffect(() => {
    if (layer.current) setSegments(layer.current.setSegments(data));
  }, [data]);

  return { segments, failed };
}

/**
 * 日地距離（R☉）取自場景：真實尺度下距離與半徑同一比例。尺度切換與日期變動要等場景下一幀才反映，
 * 因此定期重讀（變化超過 0.05% 才更新）；合理範圍（約 0.9–1.1 AU）外視為場景尚未就緒，回傳 null。
 */
function useEarthDistanceRsun(c: Controller | null, active: boolean): number | null {
  const [value, setValue] = useState<number | null>(null);
  useEffect(() => {
    if (!c || !active) {
      setValue(null);
      return undefined;
    }
    const read = (): void => {
      const sun = c.getBodyGroup('sun');
      const earth = c.getBodyGroup('earth');
      const r = sun?.getObjectByName('sun')?.scale.x ?? 0;
      const d = sun && earth && r > 0 ? sun.position.distanceTo(earth.position) / r : Number.NaN;
      const ok = Number.isFinite(d) && d > 190 && d < 240;
      setValue((prev) => (!ok ? null : prev !== null && Math.abs(d / prev - 1) < 5e-4 ? prev : d));
    };
    read();
    const id = window.setInterval(read, 500);
    return () => window.clearInterval(id);
  }, [c, active]);
  return value;
}

function MagnetosphereLayer({ scene }: { scene: LabScene }) {
  const dispatch = useAppStore((s) => s.dispatch);
  const [on, setOn] = useState(false);
  const [density, setDensity] = useState(5);
  const [speed, setSpeed] = useState(400);
  const [bz, setBz] = useState(0);
  const c = scene.controller;
  const [compressed, setCompressed] = useState(false);
  const data = useMemo(() => buildMagnetosphereScene({ densityCm3: density, speedKmS: speed, bzNt: bz, mach: 8, compressed }), [density, speed, bz, compressed]);

  const [species, setSpecies] = useState<'proton' | 'electron'>('proton');
  const [energyMev, setEnergyMev] = useState(10);
  const [shell, setShell] = useState(3);
  const [pitch, setPitch] = useState(60);
  const [particle, setParticle] = useState<TrappedParticleData | null>(null);
  const merged = useMemo(() => (particle ? mergeSegments(data, particle) : data), [data, particle]);

  const { segments, failed } = useOverlay(c, on, 'earth', 'sun', 'earth-magnetosphere', merged);

  const s = data.stats;
  return (
    <Card title="地球磁層圖層（3D 概念示意）">
      <div id="exp-magnetosphere-3d">
        {!c && <Notice kind="warn">3D 場景尚未就緒（或 WebGL 不可用）：無法顯示圖層；下方讀數仍可使用。</Notice>}
        {failed && <Notice kind="warn">找不到場景中的地球或太陽，圖層未建立。</Notice>}
        <Toggle label="顯示磁層圖層" hint="偶極磁力線＋磁層頂＋弓形震波線框" checked={on} onChange={setOn} testId="mag3d-visible" />
        <Toggle label="日側壓縮（鏡像偶極概念）" hint="磁力線改以 Chapman–Ferraro 平面鏡像偶極追蹤" checked={compressed} onChange={setCompressed} testId="mag3d-compressed" />
        <div className="sl-btnrow">
          <button type="button" onClick={() => { dispatch({ type: 'setScale', mode: 'real' }); dispatch({ type: 'focus', bodyId: 'earth' }); }}>聚焦地球（真實尺度）</button>
        </div>
        <Slider label="太陽風數密度" unit="cm⁻³" value={density} min={1} max={50} step={1} onChange={setDensity} testId="mag3d-density" />
        <Slider label="太陽風速率" unit="km/s" value={speed} min={250} max={1200} step={10} onChange={setSpeed} testId="mag3d-speed" />
        <Slider label="IMF B_z" unit="nT" value={bz} min={-30} max={20} step={1} onChange={setBz} testId="mag3d-bz" />
        <Readouts>
          <Readout label="動壓" value={s.dynamicPressureNPa.toFixed(2)} unit="nPa" />
          <Readout label="磁層頂日下點" value={s.standoffRe.toFixed(2)} unit="R_E" note={s.standoffRe < 6.6 ? '同步軌道已在磁層頂外' : undefined} />
          <Readout label="弓形震波日下點" value={s.bowShockRe.toFixed(2)} unit="R_E" note="馬赫數 8（固定）" />
          <Readout label="被磁層頂裁切的磁力線" value={`${s.clippedLines} / ${s.fieldLines}`} />
          <Readout label="繪製線段" value={on ? String(segments) : '—'} />
        </Readouts>
        <p className="sl-legendrow" aria-label="圖例">
          <span className="sl-legend"><i style={{ background: '#4cc9f0' }} />偶極磁力線（L = 2–10）</span>
          <span className="sl-legend"><i style={{ background: '#ffb703' }} />磁層頂（Shue 1998）</span>
          <span className="sl-legend"><i style={{ background: '#bf4d4d' }} />弓形震波（概念）</span>
        </p>
        <h4>捕獲粒子軌跡（Boris 數值積分）</h4>
        <Segmented label="粒子" value={species} options={[{ id: 'proton', label: '質子' }, { id: 'electron', label: '電子' }]} onChange={setSpecies} />
        <Slider label="動能" unit="MeV" value={energyMev} min={1} max={100} step={1} onChange={setEnergyMev} testId="mag3d-p-energy" />
        <Slider label="L 殼層" unit="R_E" value={shell} min={2} max={6} step={0.5} onChange={setShell} testId="mag3d-p-l" />
        <Slider label="赤道投擲角" unit="°" value={pitch} min={2} max={90} step={1} onChange={setPitch} testId="mag3d-p-pitch" />
        <div className="sl-btnrow">
          <button type="button" data-testid="mag3d-p-launch" onClick={() => setParticle(buildTrappedParticle({ species, energyEv: energyMev * 1e6, l: shell, pitchDeg: pitch }))}>積分並顯示軌跡</button>
          <button type="button" data-testid="mag3d-p-clear" disabled={!particle} onClick={() => setParticle(null)}>清除軌跡</button>
        </div>
        {particle && (
          <Readouts>
            <Readout label="結果" value={particle.stats.end === 'stopped' ? '沉降：抵達 100 km 高度' : particle.stats.truncated ? '捕獲（未積分滿一圈）' : '捕獲：繞行約一圈'} />
            <Readout label="掃過經度" value={Math.abs(particle.stats.driftDeg).toFixed(1)} unit="°" note={particle.stats.driftDeg < 0 ? '向西' : '向東'} />
            <Readout label="積分的物理時間" value={particle.stats.simulatedS.toPrecision(3)} unit="s" />
            <Readout label="漂移週期（解析近似）" value={particle.stats.driftPeriodApproxS.toPrecision(3)} unit="s" />
            <Readout label="積分步數" value={String(particle.stats.steps)} note={particle.stats.truncated ? '已達步數上限' : undefined} />
            <Readout label="速率相對誤差上限" value={particle.stats.maxSpeedDrift.toExponential(1)} />
          </Readouts>
        )}
        <p className="sl-legendrow" aria-label="粒子圖例">
          <span className="sl-legend"><i style={{ background: '#4ade80' }} />粒子軌跡（由暗到亮＝時間先後）</span>
        </p>
        <Notice kind="info">軌跡是逐步積分勞侖茲力得到的（迴旋＋南北彈跳＋經向漂移），不是裝飾動畫；場為靜態純偶極、無電場。電子迴旋太快，常在步數上限內走不完一圈，會如實標示。</Notice>
        <Notice kind="warn">請用<strong>真實尺度</strong>觀看：展示尺度會放大地球，磁層也會跟著被放大而不成比例。聚焦地球後把鏡頭拉遠到約 30–60 個地球半徑。</Notice>
        <ModelCard level="concept" title="磁層 3D 概念圖層" sourceIds={['shue1998', 'farrisRussell1994', 'chapmanFerraro1931', 'boris1970']} limits={['磁力線預設是未受太陽風壓縮的純偶極場，只是把超出磁層頂的部分裁掉；真實磁層日側被壓縮、夜側拉成磁尾，這裡沒有計算。', '「日側壓縮」選項用平面鏡像偶極（把磁層頂當成垂直日地連線的無限大導體平面）：只定性呈現日側壓縮，仍然沒有磁尾，平面假設與所畫的彎曲 Shue 磁層頂並不自洽；粒子軌跡仍以純偶極積分。', '偶極軸取黃道北：未含地球自轉軸傾角（23.4°）與磁軸偏角（約 11°），因此沒有季節與日變化。', '磁層頂與弓形震波為繞日地連線的軸對稱經驗／概念曲面；尾向只畫到 40 R_E。', '太陽風參數是你設定的假設值，不是即時觀測。']} />
      </div>
    </Card>
  );
}

/** Parker 螺旋 3D 圖層：以太陽為中心，其中一條磁力線通過地球。只在真實尺度下有物理意義。 */
function ParkerLayer({ scene }: { scene: LabScene }) {
  const dispatch = useAppStore((st) => st.dispatch);
  const scaleMode = useAppStore((st) => st.scaleMode);
  const [on, setOn] = useState(false);
  const [speed, setSpeed] = useState(400);
  const [maxAu, setMaxAu] = useState(3);
  const c = scene.controller;
  const real = scaleMode === 'real';
  const earthDistanceRsun = useEarthDistanceRsun(c, real && on);
  const data = useMemo(() => (earthDistanceRsun === null ? null : buildParkerScene({ speedKmS: speed, siderealPeriodDays: 25.38, earthDistanceRsun, arms: 12, maxAu })), [earthDistanceRsun, speed, maxAu]);
  const { segments, failed } = useOverlay(c, on && real, 'sun', 'earth', 'parker-spiral', data);
  return (
    <Card title="Parker 螺旋圖層（3D）">
      <div id="exp-parker-3d">
        {!c && <Notice kind="warn">3D 場景尚未就緒（或 WebGL 不可用）：無法顯示圖層。</Notice>}
        {failed && <Notice kind="warn">找不到場景中的太陽或地球，圖層未建立。</Notice>}
        <Toggle label="顯示行星際磁力線" hint="黃道面上 12 條；金色那條通過地球" checked={on} onChange={setOn} testId="parker3d-visible" />
        {on && !real && (
          <Notice kind="warn">
            展示尺度下距離與天體大小不成比例，螺旋沒有物理意義，圖層已暫停。
            <button type="button" onClick={() => dispatch({ type: 'setScale', mode: 'real' })}>切換到真實尺度</button>
          </Notice>
        )}
        <div className="sl-btnrow">
          <button type="button" onClick={() => { dispatch({ type: 'setScale', mode: 'real' }); dispatch({ type: 'focus', bodyId: 'sun' }); }}>聚焦太陽（真實尺度）</button>
        </div>
        <Slider label="太陽風速率" unit="km/s" value={speed} min={250} max={900} step={10} onChange={setSpeed} testId="parker3d-speed" />
        <Slider label="繪製範圍" unit="AU" value={maxAu} min={1.5} max={32} step={0.5} onChange={setMaxAu} format={(v) => v.toFixed(1)} />
        <Readouts>
          <Readout label="日地距離（場景）" value={earthDistanceRsun === null ? '—' : (earthDistanceRsun / 215.032).toFixed(4)} unit="AU" />
          <Readout label="地球處螺旋角" value={data ? data.stats.spiralAngleDeg.toFixed(1) : '—'} unit="°" />
          <Readout label="通過地球的磁力線足點" value={data ? `W ${data.stats.connectionLongitudeDeg.toFixed(0)}` : '—'} unit="°" />
          <Readout label="沿磁力線到地球" value={data ? data.stats.pathLengthAu.toFixed(3) : '—'} unit="AU" />
          <Readout label="繪製線段" value={on && real ? String(segments) : '—'} />
        </Readouts>
        <ModelCard level="approx" title="Parker 螺旋 3D 圖層" sourceIds={['parker1958']} limits={['定速徑向外流、磁場凍結；以黃道面代替太陽赤道面（忽略 7.25° 傾角）。', '不含磁扇形結構、日球層電流片的起伏、高低速流交互作用與 CME 擾動。', '風速是你設定的假設值，不是即時觀測；通過地球的那條線只表示「此風速下的理想連接」。', '只在真實尺度下繪製。']} />
      </div>
    </Card>
  );
}

const RSUN_KM = dbm.DBM_UNITS.RSUN_KM;
const CME_MAX_RSUN = 2.2 * 215.032;

/** CME 前緣 3D 圖層：Drag-Based Model 的前緣距離隨模擬時間推進。只在真實尺度下繪製。 */
function CmeLayer({ scene }: { scene: LabScene }) {
  const dispatch = useAppStore((st) => st.dispatch);
  const scaleMode = useAppStore((st) => st.scaleMode);
  const [launchJd, setLaunchJd] = useState<number | null>(null);
  // 發射後才訂閱模擬時間，並以 30 分鐘為粒度，避免每幀重繪
  const bucket = useAppStore((st) => (launchJd === null ? 0 : Math.floor(st.simTimeJdTdb * 48)));
  const [v0, setV0] = useState(1200);
  const [wind, setWind] = useState(400);
  const [gamma, setGamma] = useState(0.5);
  const [half, setHalf] = useState(35);
  const [direction, setDirection] = useState(0);
  const c = scene.controller;
  const real = scaleMode === 'real';
  const on = launchJd !== null;
  const earthDistanceRsun = useEarthDistanceRsun(c, real && on);
  const input = useMemo(() => ({ r0Rsun: 20, v0KmS: v0, windKmS: wind, gammaPerKm: gamma * 1e-7 }), [v0, wind, gamma]);
  const elapsedS = launchJd === null ? null : (bucket / 48 - launchJd) * 86400;
  const state = useMemo(() => {
    if (elapsedS === null) return { phase: 'idle' as const };
    if (elapsedS < 0) return { phase: 'before' as const };
    const rRsun = dbm.dbmDistanceKm(input, elapsedS) / RSUN_KM;
    return { phase: rRsun > CME_MAX_RSUN ? ('gone' as const) : ('flying' as const), rRsun, speed: dbm.dbmSpeedKmS(input, elapsedS) };
  }, [elapsedS, input]);
  const data = useMemo(() => (state.phase === 'flying' ? buildCmeScene({ distanceRsun: state.rRsun, halfWidthDeg: half, directionDeg: direction }) : null), [state, half, direction]);
  const { segments, failed } = useOverlay(c, on && real, 'sun', 'earth', 'cme-front', data);
  const hit = earthInsideCone(half, direction);
  const arrival = useMemo(() => (earthDistanceRsun === null || earthDistanceRsun <= input.r0Rsun ? null : dbm.dbmArrival(input, earthDistanceRsun * RSUN_KM)), [input, earthDistanceRsun]);
  const launch = (): void => {
    const st = useAppStore.getState();
    // 對齊到 30 分鐘粒度，讓「經過時間」從 0 開始
    setLaunchJd(Math.floor(st.simTimeJdTdb * 48) / 48);
    dispatch({ type: 'setScale', mode: 'real' });
    dispatch({ type: 'focus', bodyId: 'sun' });
    dispatch({ type: 'setTimeRate', daysPerSecond: 1 / 24 }); // 主畫面時間列的階梯值
    dispatch({ type: 'setPaused', paused: false });
  };
  const phaseText = state.phase === 'idle' ? '尚未發射' : state.phase === 'before' ? '模擬時間早於發射時間' : state.phase === 'gone' ? '已離開繪製範圍（2.2 AU）' : earthDistanceRsun !== null && state.rRsun >= earthDistanceRsun ? '前緣已越過地球軌道距離' : '傳播中';
  return (
    <Card title="CME 前緣圖層（3D，Drag-Based Model）">
      <div id="exp-cme-3d">
        {!c && <Notice kind="warn">3D 場景尚未就緒（或 WebGL 不可用）：無法顯示圖層。</Notice>}
        {failed && <Notice kind="warn">找不到場景中的太陽或地球，圖層未建立。</Notice>}
        <div className="sl-btnrow">
          <button type="button" className="sl-primary" onClick={launch} data-testid="cme3d-launch">在目前模擬時間發射（時間流速設為 1 小時／秒）</button>
          <button type="button" onClick={() => setLaunchJd(null)} disabled={!on} data-testid="cme3d-clear">清除</button>
        </div>
        {on && !real && (
          <Notice kind="warn">
            展示尺度下距離不成比例，圖層已暫停。
            <button type="button" onClick={() => dispatch({ type: 'setScale', mode: 'real' })}>切換到真實尺度</button>
          </Notice>
        )}
        <Slider label="初速 v₀（20 R☉ 處）" unit="km/s" value={v0} min={300} max={3000} step={50} onChange={setV0} testId="cme3d-v0" />
        <Slider label="背景太陽風速 w" unit="km/s" value={wind} min={300} max={800} step={10} onChange={setWind} />
        <Slider label="阻力參數 γ" unit="×10⁻⁷ km⁻¹" value={gamma} min={0.1} max={2} step={0.1} onChange={setGamma} format={(v) => v.toFixed(1)} />
        <Slider label="圓錐半角" unit="°" value={half} min={10} max={90} step={5} onChange={setHalf} />
        <Slider label="傳播方向（相對日地連線；正＝日面西側）" unit="°" value={direction} min={-90} max={90} step={5} onChange={setDirection} testId="cme3d-direction" />
        <Readouts>
          <Readout label="狀態" value={phaseText} />
          <Readout label="發射後經過" value={elapsedS !== null && elapsedS >= 0 ? (elapsedS / 3600).toFixed(1) : '—'} unit="h" />
          <Readout label="前緣日心距離" value={state.phase === 'flying' ? (state.rRsun / 215.032).toFixed(3) : '—'} unit="AU" />
          <Readout label="前緣速率" value={state.phase === 'flying' ? state.speed.toFixed(0) : '—'} unit="km/s" />
          <Readout label="抵達地球軌道距離（模型）" value={arrival ? (arrival.transitS / 3600).toFixed(1) : '—'} unit="h" note={arrival ? `到達速率 ${arrival.arrivalSpeedKmS.toFixed(0)} km/s` : '需要真實尺度下的日地距離'} />
          <Readout label="地球是否在圓錐內" value={hit ? '是：前緣會掃過地球' : '否：此幾何下不會直接掃過地球'} />
          <Readout label="繪製線段" value={on && real ? String(segments) : '—'} />
        </Readouts>
        <Notice kind="warn">即使前緣掃過地球，<strong>是否引發磁暴仍取決於 CME 內部磁場是否南向</strong>（見「太空天氣」頁的 Dst 實驗）；本圖層不推定磁暴等級。</Notice>
        <ModelCard level="approx" title="CME 前緣：Drag-Based Model＋固定半角圓錐" sourceIds={['vrsnak2013']} limits={['教學用傳播估計，不是預報；v₀、w、γ、半角與方向都是你設定的假設值。', '真實 CME 不是剛性圓錐：前緣會變形、偏轉，側翼比鼻端晚到；這裡整個球冠同時到達同一距離。', '傳播方向限制在黃道面內；起始距離固定為 20 R☉，更靠近太陽的加速階段沒有建模。', '只在真實尺度下繪製；以 30 分鐘為時間粒度更新。']} />
      </div>
    </Card>
  );
}
