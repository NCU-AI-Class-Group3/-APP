import { useEffect, useMemo, useRef, useState } from 'react';
import { useAppStore } from '../../app/store';
import type { SunwardOverlay } from '../../render/visuals/sunwardOverlay';
import { buildMagnetosphereScene } from '../earthField';
import type { LabScene } from '../scene';
import { Card, ModelCard, Notice, Readout, Readouts, Slider, Toggle } from '../ui';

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
    </div>
  );
}

function MagnetosphereLayer({ scene }: { scene: LabScene }) {
  const dispatch = useAppStore((s) => s.dispatch);
  const [on, setOn] = useState(false);
  const [density, setDensity] = useState(5);
  const [speed, setSpeed] = useState(400);
  const [bz, setBz] = useState(0);
  const [segments, setSegments] = useState(0);
  const [failed, setFailed] = useState(false);
  const layer = useRef<SunwardOverlay | null>(null);
  const c = scene.controller;
  const data = useMemo(() => buildMagnetosphereScene({ densityCm3: density, speedKmS: speed, bzNt: bz, mach: 8 }), [density, speed, bz]);

  // 圖層物件：開啟時動態載入並掛到場景；關閉、換控制器或離開頁面時釋放
  useEffect(() => {
    if (!on || !c) return undefined;
    let cancelled = false;
    const earth = c.getBodyGroup('earth');
    const sun = c.getBodyGroup('sun');
    const mesh = earth?.getObjectByName('earth');
    if (!earth || !sun || !mesh) {
      setFailed(true);
      return undefined;
    }
    setFailed(false);
    import('../../render/visuals/sunwardOverlay').then(
      (m) => {
        if (cancelled) return;
        layer.current = new m.SunwardOverlay(earth, mesh, sun, 'earth-magnetosphere');
        setSegments(layer.current.setSegments(data));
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
    // data 的更新由下一個 effect 處理，這裡只管圖層物件的生命週期
  }, [on, c]);

  useEffect(() => {
    if (layer.current) setSegments(layer.current.setSegments(data));
  }, [data]);

  const s = data.stats;
  return (
    <Card title="地球磁層圖層（3D 概念示意）">
      <div id="exp-magnetosphere-3d">
        {!c && <Notice kind="warn">3D 場景尚未就緒（或 WebGL 不可用）：無法顯示圖層；下方讀數仍可使用。</Notice>}
        {failed && <Notice kind="warn">找不到場景中的地球或太陽，圖層未建立。</Notice>}
        <Toggle label="顯示磁層圖層" hint="偶極磁力線＋磁層頂＋弓形震波線框" checked={on} onChange={setOn} testId="mag3d-visible" />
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
        <Notice kind="warn">請用<strong>真實尺度</strong>觀看：展示尺度會放大地球，磁層也會跟著被放大而不成比例。聚焦地球後把鏡頭拉遠到約 30–60 個地球半徑。</Notice>
        <ModelCard level="concept" title="磁層 3D 概念圖層" sourceIds={['shue1998', 'farrisRussell1994']} limits={['磁力線是未受太陽風壓縮的純偶極場，只是把超出磁層頂的部分裁掉；真實磁層日側被壓縮、夜側拉成磁尾，這裡沒有計算。', '偶極軸取黃道北：未含地球自轉軸傾角（23.4°）與磁軸偏角（約 11°），因此沒有季節與日變化。', '磁層頂與弓形震波為繞日地連線的軸對稱經驗／概念曲面；尾向只畫到 40 R_E。', '太陽風參數是你設定的假設值，不是即時觀測。']} />
      </div>
    </Card>
  );
}
