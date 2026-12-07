import { useEffect, useRef, useState } from 'react';
import { useAppStore } from '../app/store';
import type { AiProviderStatus, AiStatusResponse, EvidenceType, SourceKind, SourceRef } from '../contracts/api';
import type { EphemerisProvider } from '../contracts/ephemeris';
import type { CelestialBody } from '../core/types';
import type { WebGLSupport } from '../render/webgl';
import type { BackendStatus } from './backendStatus';
import { NO_DATA, precisionText, provenanceLabel } from './bodyInfo';
import { coverageOf, profileOf, rangeText } from './ephemerisProfile';
import { safeHttpUrl } from './search';

interface Props {
  open: boolean;
  onClose: () => void;
  provider: EphemerisProvider;
  webgl: WebGLSupport;
  backend: BackendStatus;
  validatedRange: string | null;
  sceneLive: boolean;
  aiStatus: AiStatusResponse | null;
  allowCloud: boolean;
  aiBusy: boolean;
  onAllowCloudChange: (allow: boolean) => void;
  focusedSource: SourceRef | null;
}

const DATA_SOURCES = [
  {
    title: 'JPL Horizons',
    url: 'https://ssd-api.jpl.nasa.gov/doc/horizons.html',
    detail: '高精度星曆驗證來源；使用資料時應依 NASA/JPL Solar System Dynamics 要求註明取得日期。此頁不代表目前瀏覽器正即時查詢 Horizons。',
  },
  {
    title: 'JPL SSD Approximate Positions of the Planets — Table 1',
    url: 'https://ssd.jpl.nasa.gov/planets/approx_pos.html',
    detail: '近似行星位置表，適用於展示用途；其誤差不等同高精度星曆保證。',
  },
  {
    title: 'NAIF SPICE PCK / GM constants',
    url: 'https://naif.jpl.nasa.gov/naif/data.html',
    detail: '天體形狀、自轉與標準重力參數等常數資料來源；請保留 NAIF 致謝。',
  },
  {
    title: 'NASA Planetary Fact Sheets',
    url: 'https://nssdc.gsfc.nasa.gov/planetary/factsheet/',
    detail: '天體物理參數的交叉參考來源；實際採用欄位仍以各天體目錄所列來源為準。',
  },
  {
    title: 'Astronomy Engine',
    url: 'https://github.com/cosinekitty/astronomy',
    detail: '本應用使用的本機星曆計算套件；MIT 授權，完整聲明見第三方授權檔。',
  },
] as const;

const PROVIDER_NAME = { gemini: 'Gemini', ollama: 'Ollama', rules: '規則式' } as const;
const SOURCE_KIND: Record<SourceKind, string> = {
  'knowledge-base': '知識庫',
  'official-api': '官方 API',
  catalog: '目錄',
  computation: '計算',
};
const EVIDENCE: Record<EvidenceType, string> = {
  measured: '實測',
  catalog: '目錄資料',
  derived: '推導',
  definition: '定義',
  explanation: '科普說明',
};
const HEALTH: Record<AiProviderStatus['health'], string> = {
  unknown: '尚未確認連線',
  ok: '最近呼叫成功',
  down: '最近呼叫失敗',
};
const DISABLED_REASON: Record<NonNullable<AiProviderStatus['reason']>, string> = {
  'cloud-disabled': '後端未啟用雲端',
  'missing-api-key': '未設定雲端金鑰',
  'no-base-url': '未設定服務網址',
};

/** 集中顯示可追溯資料、科學限制、AI 狀態與診斷；不改動模擬或場景狀態。 */
export function ReferencePanel({
  open,
  onClose,
  provider,
  webgl,
  backend,
  validatedRange,
  sceneLive,
  aiStatus,
  allowCloud,
  aiBusy,
  onAllowCloudChange,
  focusedSource,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [frames, setFrames] = useState(0);
  const simHour = useAppStore((s) => Math.floor(s.simTimeJdTdb * 24));
  const selectedId = useAppStore((s) => s.selectedId);
  const jdTdb = useAppStore.getState().simTimeJdTdb;
  const profile = profileOf(provider);
  const bodies = provider.listBodies();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const updateFrames = () => setFrames(window.__ASTRO_DEBUG__?.frames ?? 0);
    updateFrames();
    const interval = window.setInterval(updateFrames, 1000);
    return () => window.clearInterval(interval);
  }, [open]);

  // Keep the subscription explicit: source precision is tied to the current simulated time.
  void simHour;

  return (
    <dialog
      ref={ref}
      className="ui-reference-dialog"
      aria-labelledby="ui-reference-title"
      onClose={onClose}
      data-testid="reference-dialog"
    >
      <header className="ui-reference-header">
        <div>
          <h2 id="ui-reference-title">參考資料來源</h2>
          <p>資料來源、計算方法、服務狀態與授權說明</p>
        </div>
        <button type="button" onClick={() => ref.current?.close()} aria-label="關閉參考資料來源">
          關閉
        </button>
      </header>

      <div className="ui-reference-content">
        {focusedSource && <FocusedSource source={focusedSource} />}

        <section className="ui-reference-section" aria-labelledby="ui-reference-ephemeris">
          <h3 id="ui-reference-ephemeris">天文資料來源、星曆精度與計算方法</h3>
          <p className="ui-reference-lead">
            目前提供者：<strong>{profile.badge}</strong>（{provider.id}）。{profile.detail}
          </p>
          <p>
            模擬時間使用儒略日 TDB；計算結果為日心 ICRF 狀態向量。精度數字只代表下方明列的比較基準與驗證範圍，不是任意日期的保證；超出範圍時可能外推，應以介面警告為準。
          </p>
          <div className="ui-reference-body-grid">
            {bodies.map((body) => (
              <BodyReference
                key={body.id}
                body={body}
                provider={provider}
                jdTdb={jdTdb}
                selected={body.id === selectedId}
              />
            ))}
          </div>
          <h4>計算與資料來源索引</h4>
          <ul className="ui-reference-links">
            {DATA_SOURCES.map((source) => (
              <li key={source.title}>
                <a href={source.url} target="_blank" rel="noopener noreferrer">{source.title}</a>
                <p>{source.detail}</p>
              </li>
            ))}
          </ul>
          <p className="ui-reference-note">
            各天體的實際資料來源與取得日期列在上方天體明細；缺少來源或精度資料時會明確顯示「暫無資料」，不以推測值補齊。
          </p>
        </section>

        <section className="ui-reference-section" aria-labelledby="ui-reference-ai">
          <h3 id="ui-reference-ai">知識庫、AI 模型與檢索</h3>
          {aiStatus ? (
            <>
              <dl className="ui-reference-dl">
                <dt>知識庫版本</dt>
                <dd data-testid="reference-kb">{aiStatus.knowledgeBase}</dd>
                <dt>檢索模式</dt>
                <dd data-testid="reference-retriever">{aiStatus.retriever}</dd>
                <dt>後端雲端 AI</dt>
                <dd>{aiStatus.cloudEnabled ? '已啟用（仍需逐次授權）' : '已停用；前端無法自行開啟'}</dd>
              </dl>
              <ul className="ui-provider-list">
                {aiStatus.providers.map((item, index) => (
                  <li key={`${item.provider}-${item.model}-${index}`} data-provider={item.provider}>
                    <strong>{PROVIDER_NAME[item.provider]} · {item.model}</strong>
                    <span>
                      {item.configured ? '已設定' : '未完整設定'}；{item.enabled ? '啟用' : '停用'}；{HEALTH[item.health]}
                      {!item.enabled && item.reason ? `（${DISABLED_REASON[item.reason]}）` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="ui-warn" role="status" data-testid="reference-ai-unavailable">
              無法取得 AI 狀態；目前不能確認模型、知識庫或檢索模式，雲端授權已安全停用。
            </p>
          )}
          <label className="ui-cloud-choice ui-reference-cloud">
            <input
              type="checkbox"
              checked={allowCloud}
              disabled={!aiStatus?.cloudEnabled || aiBusy}
              onChange={(event) => onAllowCloudChange(event.currentTarget.checked)}
              data-testid="ai-allow-cloud"
            />
            本次允許使用雲端
          </label>
          <p className="ui-reference-note">
            預設不允許。勾選只授權下一次 AI 請求，送出後立即重設；後端停用雲端或狀態讀取失敗時，此選項不可用。服務狀態僅呈現後端回報，不會主動探測外部模型。
          </p>
        </section>

        <section className="ui-reference-section" aria-labelledby="ui-reference-diagnostics">
          <h3 id="ui-reference-diagnostics">服務診斷</h3>
          <dl className="ui-reference-dl">
            <dt>後端</dt>
            <dd data-testid="backend-status">
              {backend.state === 'checking' && '檢查中…'}
              {backend.state === 'online' && `連線（${backend.health.service} v${backend.health.version}）`}
              {backend.state === 'offline' && '離線（前端仍可運作）'}
            </dd>
            <dt>WebGL</dt>
            <dd data-testid="webgl-status">{webgl.webgl2 ? 'WebGL 2' : 'WebGL 1'}</dd>
            <dt>GPU</dt>
            <dd>{webgl.renderer ?? '暫無資料'}</dd>
            <dt>已繪製幀數</dt>
            <dd data-testid="frame-count">{frames}</dd>
            <dt>星曆提供者</dt>
            <dd data-testid="provider-id">{provider.id}</dd>
            <dt>已驗證範圍</dt>
            <dd data-testid="validated-range">{validatedRange ?? '未標示'}</dd>
            <dt>3D 場景</dt>
            <dd data-testid="scene-wired">{sceneLive ? '已接線（SceneController）' : '未接線（UI Mock 模式）'}</dd>
          </dl>
        </section>

        <section className="ui-reference-section" aria-labelledby="ui-reference-license">
          <h3 id="ui-reference-license">資料與第三方授權</h3>
          <p>
            天文資料授權依每筆來源記錄判定，不代表所有外部資料均可自由再散布。JPL SSD 資料應依要求致謝；NASA／USGS 資料可能含第三方素材，須逐項確認。Gaia DR3 授權為 CC BY-NC 3.0 IGO（非商業），不代表本應用正在使用 Gaia 資料。
          </p>
          <ul className="ui-reference-links">
            <li><a href="/THIRD_PARTY_NOTICES.txt" target="_blank" rel="noopener noreferrer">第三方程式庫授權聲明（MIT 等）</a></li>
            <li><a href="/.vite/license.md" target="_blank" rel="noopener noreferrer">建置中所有打包套件的授權清單</a></li>
            <li>
              <a href="https://github.com/NCU-AI-Class-Group6/-APP/blob/release/v0.2.0-beta/docs/DATA_SOURCES.md" target="_blank" rel="noopener noreferrer">
                專案資料來源、驗證與授權確認紀錄
              </a>
            </li>
          </ul>
        </section>
      </div>
    </dialog>
  );
}

function FocusedSource({ source }: { source: SourceRef }) {
  const href = safeHttpUrl(source.url);
  return (
    <section className="ui-reference-focused" data-testid="reference-focused-source" aria-labelledby="ui-focused-source-title">
      <h3 id="ui-focused-source-title">回答引用來源</h3>
      <h4>{source.title}</h4>
      <dl className="ui-reference-dl">
        {source.id && <><dt>來源 ID</dt><dd>{source.id}</dd></>}
        {source.kind && <><dt>來源類型</dt><dd>{SOURCE_KIND[source.kind]}</dd></>}
        {source.evidence && <><dt>證據類型</dt><dd>{EVIDENCE[source.evidence]}</dd></>}
        <dt>資料版本</dt><dd>{source.version ?? NO_DATA}</dd>
        <dt>取得時間</dt><dd>{source.retrievedAt ?? NO_DATA}</dd>
        <dt>授權</dt><dd>{source.license ?? NO_DATA}</dd>
        <dt>完整來源</dt>
        <dd>{href ? <a href={href} target="_blank" rel="noopener noreferrer">{href}</a> : '此引用未提供有效 HTTP(S) 網址。'}</dd>
      </dl>
    </section>
  );
}

function BodyReference({
  body,
  provider,
  jdTdb,
  selected,
}: {
  body: CelestialBody;
  provider: EphemerisProvider;
  jdTdb: number;
  selected: boolean;
}) {
  let state = null;
  try {
    state = provider.getState(body.id, jdTdb);
  } catch {
    // Missing or out-of-coverage values are shown explicitly below.
  }
  const coverage = coverageOf(provider, body.id);
  const sources = body.sources ?? [];
  return (
    <article className="ui-reference-body" data-selected={selected}>
      <h4>{body.name.zhTW} <small>{body.name.en}</small></h4>
      <dl className="ui-reference-dl">
        <dt>資料類型</dt><dd>{provenanceLabel(state?.provenance ?? body.provenance)}</dd>
        <dt>星曆精度</dt><dd>{precisionText(state?.precision)}</dd>
        <dt>驗證範圍</dt><dd>{coverage ? rangeText(coverage) : NO_DATA}</dd>
        <dt>資料來源</dt>
        <dd>
          {sources.length ? (
            <ul>
              {sources.map((source, index) => {
                const href = safeHttpUrl(source.url);
                return (
                  <li key={`${source.title}-${index}`}>
                    {href ? <a href={href} target="_blank" rel="noopener noreferrer">{source.title}</a> : source.title}
                    {source.retrievedAt ? ` · 擷取 ${source.retrievedAt.slice(0, 10)}` : ''}
                    {source.license ? ` · ${source.license}` : ''}
                  </li>
                );
              })}
            </ul>
          ) : NO_DATA}
        </dd>
      </dl>
    </article>
  );
}
