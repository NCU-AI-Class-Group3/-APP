import { useAppStore } from '../app/store';
import type { EphemerisProvider } from '../contracts/ephemeris';
import { julianDateTdbToDate } from '../core/time';
import { kmToAu } from '../core/units';
import { length } from '../core/vector';
import type { BodyKind, CelestialBody, StateVector } from '../core/types';
import { FLIGHT_LABEL, type FlightStatus } from './flightAdapter';

const KIND_ZH: Record<BodyKind, string> = {
  star: '恆星',
  planet: '行星',
  'dwarf-planet': '矮行星',
  moon: '衛星',
  asteroid: '小行星',
  comet: '彗星',
  spacecraft: '太空船',
};

interface Props {
  provider: EphemerisProvider;
  flightStatus: FlightStatus;
  onFly: (bodyId: string) => void;
}

/** 右側：天體資訊。所有文字以 JSX 文字節點渲染（不注入原始 HTML）。 */
export function InfoPanel({ provider, flightStatus, onFly }: Props) {
  const selectedId = useAppStore((s) => s.selectedId);
  // 以「模擬小時」為單位訂閱，避免每幀重繪整個面板。
  const hourKey = useAppStore((s) => Math.floor(s.simTimeJdTdb * 24));

  return (
    <section aria-labelledby="ui-info-h">
      <h2 id="ui-info-h">
        天體資訊 {provider.id.startsWith('mock') && <span className="badge-mock">Mock 資料</span>}
      </h2>
      <InfoBody provider={provider} selectedId={selectedId} jdTdb={hourKey / 24} />
      <div className="ui-fly">
        <button type="button" disabled={selectedId === null || flightStatus === 'running'} onClick={() => selectedId && onFly(selectedId)}>
          飛往選取天體
        </button>
        <output data-testid="flight-status" data-status={flightStatus} className="ui-state">
          {FLIGHT_LABEL[flightStatus]}
        </output>
      </div>
    </section>
  );
}

function InfoBody({ provider, selectedId, jdTdb }: { provider: EphemerisProvider; selectedId: string | null; jdTdb: number }) {
  if (selectedId === null) {
    return <div className="ui-state">尚未選取天體。請從左側列表、搜尋或場景點選。</div>;
  }
  let body: CelestialBody;
  let state: StateVector | null = null;
  try {
    body = provider.getBody(selectedId);
    state = provider.getState(selectedId, jdTdb);
  } catch {
    return (
      <div className="ui-state ui-err" role="alert">
        無法載入「{selectedId}」的天體資料。
      </div>
    );
  }
  const parent = body.parentId ? safeName(provider, body.parentId) : '—';
  return (
    <div data-testid="info-body">
      <h3>
        {body.name.zhTW} <small className="ui-state">{body.name.en}</small>
      </h3>
      <dl>
        <dt>類型</dt>
        <dd>{KIND_ZH[body.kind]}</dd>
        <dt>母天體</dt>
        <dd>{parent}</dd>
        <dt>平均半徑</dt>
        <dd>{body.meanRadiusKm.toLocaleString('en-US', { maximumFractionDigits: 1 })} km</dd>
        {body.naifId !== undefined && (
          <>
            <dt>NAIF ID</dt>
            <dd>{body.naifId}</dd>
          </>
        )}
        <dt>距太陽</dt>
        <dd>{kmToAu(length(state.positionKm)).toFixed(3)} AU</dd>
        <dt>資料時間</dt>
        <dd>{julianDateTdbToDate(state.epochJdTdb).toISOString().slice(0, 16).replace('T', ' ')} UTC（模擬）</dd>
        <dt>星曆來源</dt>
        <dd>{provider.id}</dd>
      </dl>
    </div>
  );
}

function safeName(provider: EphemerisProvider, id: string): string {
  try {
    return provider.getBody(id).name.zhTW;
  } catch {
    return id;
  }
}
