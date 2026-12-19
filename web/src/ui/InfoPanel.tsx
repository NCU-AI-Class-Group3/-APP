import { useAppStore } from '../app/store';
import type { EphemerisProvider } from '../contracts/ephemeris';
import type { CelestialBody, StateVector } from '../core/types';
import { buildFields } from './bodyInfo';
import { FLIGHT_STATUS_LABEL } from './flightAdapter';
import type { FlightRequestStatus } from './flightTracker';
import { coverageOf, rangeText } from './ephemerisProfile';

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

  return (
    <section aria-labelledby="ui-info-h">
      <h2 id="ui-info-h">
        天體資訊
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

/** 「選取」是點選後在這裡看資料的對象；「正在觀察」是相機跟隨的對象。兩者可以不同，助教問「它」時以這兩者判斷。 */
function UnselectedNote({ provider }: { provider: EphemerisProvider }) {
  const focusId = useAppStore((s) => s.focusId);
  let name = focusId;
  try {
    name = provider.getBody(focusId).name.zhTW;
  } catch {
    name = focusId;
  }
  return (
    <div className="ui-state" data-testid="info-unselected" data-focus={focusId}>
      尚未選取天體（相機正在觀察：{name}）。請從左側列表、搜尋或場景點選；向助教問「它」時，沒有選取就是指正在觀察的{name}。
    </div>
  );
}

function InfoBody({ provider, selectedId, jdTdb }: { provider: EphemerisProvider; selectedId: string | null; jdTdb: number }) {
  if (selectedId === null) {
    return <UnselectedNote provider={provider} />;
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
  const fields = buildFields(provider, body, state, jdTdb);
  const coverage = coverageOf(provider, selectedId);
  const outOfRange = coverage !== null && Number.isFinite(jdTdb) && (jdTdb < coverage.fromJdTdb || jdTdb > coverage.toJdTdb);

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
      {outOfRange && coverage && (
        <div className="ui-warn" role="status" data-testid="info-out-of-range">
          模擬時間超出星曆驗證範圍（{rangeText(coverage)}）；位置為未經驗證的外推結果。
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
      </dl>
    </div>
  );
}
