import { useId, type ReactNode } from 'react';
import { SOURCES, type ScienceLevel, type VerificationStatus } from '../science';

/** SpaceLab 共用 UI 元件（React 19；不含任何原型的 vendor／router／mock）。 */

export const LEVEL_LABEL: Record<ScienceLevel, string> = { concept: '概念示意', approx: '近似模型', observed: '觀測資料', simulated: '數值模擬' };
export const STATUS_LABEL: Record<VerificationStatus, string> = { verified: '已查證', secondary: '二手來源', pending: '待查證' };

export function LevelBadge({ level }: { level: ScienceLevel }) {
  return (
    <span className={`sl-badge sl-level-${level}`} data-level={level} title="科學內容層級">
      {LEVEL_LABEL[level]}
    </span>
  );
}

export function StatusBadge({ status }: { status: VerificationStatus }) {
  return (
    <span className={`sl-badge sl-status-${status}`} data-status={status} title="數值查證狀態">
      {STATUS_LABEL[status]}
    </span>
  );
}

interface SliderProps {
  label: string;
  unit?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  format?: (v: number) => string;
  testId?: string;
}

/** 原生 range＋數值讀數：鍵盤可操作（方向鍵、Home／End），讀數以 aria-valuetext 提供。 */
export function Slider({ label, unit, value, min, max, step, onChange, format, testId }: SliderProps) {
  const id = useId();
  const text = `${format ? format(value) : value}${unit ? ` ${unit}` : ''}`;
  return (
    <div className="sl-slider">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={text}
        data-testid={testId}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (Number.isFinite(v)) onChange(v);
        }}
      />
      <output htmlFor={id} className="sl-mono">
        {text}
      </output>
    </div>
  );
}

export function Toggle({ label, checked, onChange, testId, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; testId?: string; hint?: string }) {
  return (
    <label className="sl-toggle">
      <input type="checkbox" checked={checked} data-testid={testId} onChange={(e) => onChange(e.target.checked)} />
      <span>
        {label}
        {hint && <small>{hint}</small>}
      </span>
    </label>
  );
}

export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="sl-seg" role="group" aria-label={label}>
      <span className="sl-seg-label">{label}</span>
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={o.id === value} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Readout({ label, value, unit, note }: { label: string; value: string; unit?: string; note?: string }) {
  return (
    <div className="sl-readout">
      <dt>{label}</dt>
      <dd>
        <span className="sl-mono">{value}</span>
        {unit && <span className="sl-unit"> {unit}</span>}
        {note && <small>{note}</small>}
      </dd>
    </div>
  );
}

export function Readouts({ children }: { children: ReactNode }) {
  return <dl className="sl-readouts">{children}</dl>;
}

export function Formula({ children, caption }: { children: ReactNode; caption?: string }) {
  return (
    <figure className="sl-formula">
      <code>{children}</code>
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}

/** 模型卡：層級、來源（含查證狀態）、限制。每個實驗都必須附。 */
export function ModelCard({ level, title, sourceIds, limits, children }: { level: ScienceLevel; title: string; sourceIds: readonly string[]; limits: readonly string[]; children?: ReactNode }) {
  const map = SOURCES as Record<string, { title: string; url?: string; accessedOn: string; note?: string }>;
  return (
    <section className="sl-model" aria-label={`模型說明：${title}`}>
      <h4>
        {title} <LevelBadge level={level} />
      </h4>
      {children}
      <details>
        <summary>模型限制與來源</summary>
        <ul className="sl-limits">
          {limits.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
        {sourceIds.length === 0 ? (
          <p className="sl-dim">無外部來源：純概念示意。</p>
        ) : (
          <ul className="sl-srcs">
            {sourceIds.map((id) => {
              const s = map[id];
              if (!s) return <li key={id}>來源 {id}（未登錄）</li>;
              return (
                <li key={id}>
                  {s.url ? (
                    <a href={s.url} target="_blank" rel="noreferrer noopener">
                      {s.title}
                    </a>
                  ) : (
                    s.title
                  )}
                  <small>（查閱 {s.accessedOn}）{s.note}</small>
                </li>
              );
            })}
          </ul>
        )}
      </details>
    </section>
  );
}

export function Card({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="sl-card">
      <header>
        <h3>{title}</h3>
        {actions}
      </header>
      {children}
    </section>
  );
}

export function Notice({ kind = 'info', children }: { kind?: 'info' | 'warn'; children: ReactNode }) {
  return (
    <p className={`sl-notice sl-notice-${kind}`} role={kind === 'warn' ? 'alert' : 'note'}>
      {children}
    </p>
  );
}

// ── 圖表 ──────────────────────────────────────────────────────────────

export interface Series {
  readonly label: string;
  readonly color: string;
  readonly points: readonly (readonly [number, number])[];
  readonly dashed?: boolean;
}

export interface Marker {
  readonly x?: number;
  readonly y?: number;
  readonly label: string;
  readonly color?: string;
}

interface ChartProps {
  title: string;
  series: readonly Series[];
  xLabel: string;
  yLabel: string;
  xLog?: boolean;
  yLog?: boolean;
  xDomain?: readonly [number, number];
  yDomain?: readonly [number, number];
  markers?: readonly Marker[];
  height?: number;
}

function niceTicks(lo: number, hi: number, log: boolean): number[] {
  if (log) {
    const out: number[] = [];
    for (let e = Math.ceil(Math.log10(lo) - 1e-9); e <= Math.floor(Math.log10(hi) + 1e-9); e += 1) out.push(10 ** e);
    if (out.length === 0) return [lo, hi];
    const k = Math.ceil(out.length / 7);
    return out.filter((_, i) => i % k === 0);
  }
  const span = hi - lo || 1;
  const raw = span / 5;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => span / s <= 6) ?? raw;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  return out;
}

export function fmt(v: number, digits = 3): string {
  if (!Number.isFinite(v)) return '—';
  if (v === 0) return '0';
  const a = Math.abs(v);
  if (a >= 1e5 || a < 1e-3) {
    const e = Math.floor(Math.log10(a));
    return `${(v / 10 ** e).toFixed(Math.max(0, digits - 1))}×10^${e}`;
  }
  return Number(v.toPrecision(digits)).toString();
}

/** SVG 折線圖（可對數軸）。附 `<title>`／`<desc>` 與圖例；純呈現，不做任何科學計算。 */
export function LineChart({ title, series, xLabel, yLabel, xLog = false, yLog = false, xDomain, yDomain, markers = [], height = 260 }: ChartProps) {
  const W = 560;
  const H = height;
  const m = { l: 62, r: 14, t: 12, b: 40 };
  const ok = (p: readonly [number, number]): boolean => Number.isFinite(p[0]) && Number.isFinite(p[1]) && (!xLog || p[0] > 0) && (!yLog || p[1] > 0);
  const all = series.flatMap((s) => s.points.filter(ok));
  const titleId = useId();
  if (all.length === 0) {
    return (
      <div className="sl-chart sl-chart-empty" role="img" aria-label={`${title}：無可顯示的資料`}>
        無可顯示的資料
      </div>
    );
  }
  const xs = all.map((p) => p[0]);
  const ys = all.map((p) => p[1]);
  const xd = xDomain ?? [Math.min(...xs), Math.max(...xs)];
  let yd = yDomain ?? [Math.min(...ys), Math.max(...ys)];
  if (yd[0] === yd[1]) yd = [yd[0] - 1, yd[1] + 1];
  const tx = (v: number): number => (xLog ? Math.log10(v) : v);
  const ty = (v: number): number => (yLog ? Math.log10(v) : v);
  const sx = (v: number): number => m.l + ((tx(v) - tx(xd[0])) / (tx(xd[1]) - tx(xd[0]) || 1)) * (W - m.l - m.r);
  const sy = (v: number): number => H - m.b - ((ty(v) - ty(yd[0])) / (ty(yd[1]) - ty(yd[0]) || 1)) * (H - m.t - m.b);
  const path = (pts: readonly (readonly [number, number])[]): string => {
    let d = '';
    let pen = false;
    for (const p of pts) {
      if (!ok(p)) {
        pen = false;
        continue;
      }
      d += `${pen ? 'L' : 'M'}${sx(p[0]).toFixed(1)},${sy(p[1]).toFixed(1)}`;
      pen = true;
    }
    return d;
  };
  return (
    <figure className="sl-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby={titleId} preserveAspectRatio="xMidYMid meet">
        <title id={titleId}>{`${title}（橫軸：${xLabel}；縱軸：${yLabel}）`}</title>
        <clipPath id={`${titleId}-clip`}>
          <rect x={m.l} y={m.t} width={W - m.l - m.r} height={H - m.t - m.b} />
        </clipPath>
        {niceTicks(xd[0], xd[1], xLog).map((v) => (
          <g key={`x${v}`}>
            <line x1={sx(v)} x2={sx(v)} y1={m.t} y2={H - m.b} className="sl-grid" />
            <text x={sx(v)} y={H - m.b + 14} textAnchor="middle" className="sl-tick">
              {fmt(v, 2)}
            </text>
          </g>
        ))}
        {niceTicks(yd[0], yd[1], yLog).map((v) => (
          <g key={`y${v}`}>
            <line x1={m.l} x2={W - m.r} y1={sy(v)} y2={sy(v)} className="sl-grid" />
            <text x={m.l - 6} y={sy(v) + 4} textAnchor="end" className="sl-tick">
              {fmt(v, 2)}
            </text>
          </g>
        ))}
        <rect x={m.l} y={m.t} width={W - m.l - m.r} height={H - m.t - m.b} className="sl-frame" />
        <g clipPath={`url(#${titleId}-clip)`}>
          {series.map((s) => (
            <path key={s.label} d={path(s.points)} fill="none" stroke={s.color} strokeWidth={2} strokeDasharray={s.dashed ? '5 4' : undefined} />
          ))}
          {markers.map((k) =>
            k.x !== undefined && k.y !== undefined ? (
              <circle key={k.label} cx={sx(k.x)} cy={sy(k.y)} r={4.5} fill={k.color ?? '#ffb703'} stroke="#05070d" />
            ) : k.x !== undefined ? (
              <line key={k.label} x1={sx(k.x)} x2={sx(k.x)} y1={m.t} y2={H - m.b} stroke={k.color ?? '#ffb703'} strokeDasharray="3 3" />
            ) : k.y !== undefined ? (
              <line key={k.label} x1={m.l} x2={W - m.r} y1={sy(k.y)} y2={sy(k.y)} stroke={k.color ?? '#ffb703'} strokeDasharray="3 3" />
            ) : null,
          )}
        </g>
        <text x={(m.l + W - m.r) / 2} y={H - 6} textAnchor="middle" className="sl-axis">
          {xLabel}
        </text>
        <text x={14} y={(m.t + H - m.b) / 2} textAnchor="middle" className="sl-axis" transform={`rotate(-90 14 ${(m.t + H - m.b) / 2})`}>
          {yLabel}
        </text>
      </svg>
      <figcaption>
        {series.map((s) => (
          <span key={s.label} className="sl-legend">
            <i style={{ background: s.color }} />
            {s.label}
          </span>
        ))}
        {markers.map((k) => (
          <span key={k.label} className="sl-legend">
            <i style={{ background: k.color ?? '#ffb703', borderRadius: '50%' }} />
            {k.label}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}

export function range(n: number, f: (i: number) => readonly [number, number]): (readonly [number, number])[] {
  return Array.from({ length: n }, (_, i) => f(i));
}
