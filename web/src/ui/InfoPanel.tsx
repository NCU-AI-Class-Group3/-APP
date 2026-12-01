import { useAppStore } from '../app/store';
import type { EphemerisProvider } from '../contracts/ephemeris';
import type { CelestialBody, StateVector } from '../core/types';
import { buildFields, NO_DATA, precisionText, provenanceLabel } from './bodyInfo';
import { FLIGHT_STATUS_LABEL } from './flightAdapter';
import type { FlightRequestStatus } from './flightTracker';
import { coverageOf, profileOf, rangeText, safeIsoMinute } from './ephemerisProfile';
import { safeHttpUrl } from './search';

interface Props {
  provider: EphemerisProvider;
  flightStatus: FlightRequestStatus | 'idle';
  flightDetail?: string;
  onFly: (bodyId: string) => void;
}

/** 右側：天體資訊。所有文字以 JSX 文字節點渲染（不注入原始 HTML）；缺值一律顯示「暫無資料」。 */
export function InfoPanel({ provider, flightStatus, flightDetail, onFly }: Props) {
  const selectedId = useAppStore((s) => s.selectedId);
  // 以「模擬小時」為單位訂閱，避免每幀重繪整個面板。
  useAppStore((s) => Math.floor(s.simTimeJdTdb * 24));
  const profile = profileOf(provider);

  return (
    <section aria-labelledby="ui-info-h">
      <h2 id="ui-info-h">
        天體資訊 <span className={`badge badge-${profile.tone}`} data-testid="info-provenance-badge">{profile.badge}</span>
      </h2>
      <InfoBody provider={provider} selectedId={selectedId} jdTdb={useAppStore.getState().simTimeJdTdb} />
      <div className="ui-fly">
        <button type="button" disabled={selectedId === null || flightStatus === 'running' || flightStatus === 'pending'} onClick={() => selectedId && onFly(selectedId)}>
          飛往選取天體
        </button>
        <output data-testid="flight-status" data-status={flightStatus} className="ui-state">
          {FLIGHT_STATUS_LABEL[flightStatus]}
          {flightDetail ? `：${flightDetail}` : ''}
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
  let stateError: string | null = null;
  try {
    body = provider.getBody(selectedId);
  } catch {
    return (
      <div className="ui-state ui-err" role="alert">
        無法載入「{selectedId}」的天體資料。
      </div>
    );
  }
  try {
    state = provider.getState(selectedId, jdTdb);
  } catch (e) {
    stateError = e instanceof Error ? e.message : '位置計算失敗';
  }
  const profile = profileOf(provider);
  const cov = coverageOf(provider, selectedId);
  const outOfRange = cov !== null && Number.isFinite(jdTdb) && (jdTdb < cov.fromJdTdb || jdTdb > cov.toJdTdb);
  const fields = buildFields(provider, body, state, jdTdb);
  const sources = body.sources ?? [];

  return (
    <div data-testid="info-body" data-body-id={body.id}>
      <h3>
        {body.name.zhTW} <small className="ui-state">{body.name.en}</small>
      </h3>
      {stateError && (
        <div className="ui-warn" role="alert">
          位置資料載入失敗（{stateError}）；下列距離暫無資料。
        </div>
      )}
      {outOfRange && cov && (
        <div className="ui-warn" role="status" data-testid="info-out-of-range">
          模擬時間超出星曆驗證範圍（{rangeText(cov)}）；位置為未經驗證的外推結果。
        </div>
      )}
      {state?.stale && (
        <div className="ui-warn" role="status">
          離線資料：目前顯示的是過期快取。
        </div>
      )}
      <dl>
        {fields.map((f) => (
          <div key={f.key} className="ui-field" data-field={f.key}>
            <dt>{f.label}</dt>
            <dd>
              {f.value}
              {f.note && <small className="ui-note">（{f.note}）</small>}
            </dd>
          </div>
        ))}
        <div className="ui-field" data-field="time">
          <dt>資料時間</dt>
          <dd>{state ? `${safeIsoMinute(state.epochJdTdb) || NO_DATA} UTC（模擬時間）` : NO_DATA}</dd>
        </div>
        <div className="ui-field" data-field="ephemeris">
          <dt>星曆來源</dt>
          <dd>
            {profile.badge}
            <small className="ui-note">（{provider.id}）</small>
          </dd>
        </div>
        <div className="ui-field" data-field="provenance">
          <dt>資料類型</dt>
          <dd>{provenanceLabel(state?.provenance ?? body.provenance)}</dd>
        </div>
        <div className="ui-field" data-field="precision">
          <dt>星曆精度</dt>
          <dd>{precisionText(state?.precision)}</dd>
        </div>
      </dl>
      <p className="ui-state ui-small">{profile.detail}</p>
      <div className="ui-sources" data-testid="info-sources">
        <h4>資料來源</h4>
        {sources.length === 0 ? (
          <p className="ui-state ui-small">{NO_DATA}</p>
        ) : (
          <ul>
            {sources.map((s, i) => {
              const href = safeHttpUrl(s.url);
              return (
                <li key={i}>
                  {href ? (
                    <a href={href} target="_blank" rel="noopener noreferrer">
                      {s.title}
                    </a>
                  ) : (
                    s.title
                  )}
                  {s.retrievedAt ? <small className="ui-note">（擷取 {s.retrievedAt.slice(0, 10)}）</small> : null}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
