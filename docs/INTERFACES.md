# INTERFACES — 共用介面規格

本文件是模組之間的**契約**。介面的擁有者是 **D**；C 只能使用，需要變更請依 [CONTRIBUTING.md](../CONTRIBUTING.md) §5 開 Issue。程式碼為最終依據，本文件與程式不一致時以程式為準並回報 D 修正文件。

| 層 | 前端檔案 | 後端檔案 |
| --- | --- | --- |
| 基本型別 | `web/src/core/types.ts`、`vector.ts`、`frames.ts` | `server/app/schemas.py` |
| 跨模組介面 | `web/src/contracts/*.ts`（統一由 `contracts/index.ts` 匯出） | `server/app/schemas.py`、`astro/provider.py`、`rag/knowledge.py` |
| 共用目錄／評估／測試資料 | `shared/catalog/bodyCatalog.json`、`shared/eval/qa.jsonl`、`shared/fixtures/*.json` | 同左 |

> **版本：Phase 0 定稿（v1，2026-12-01）**。Issue #8（C）、#11（D）與 B 的審查意見（`web/src/render/docs/INTERFACE_PROPOSALS.md` §6）的決議見 §10。所有新欄位皆為選填，向後相容。

## 1. 基本型別與科學資料模型（`web/src/core/types.ts`）

```ts
type BodyId = string;  // 小寫英文：'sun'、'earth'、'moon'、'mars'…；保留字 'ssb'（太陽系質心，只用於 centerId）
type BodyKind = 'star' | 'planet' | 'dwarf-planet' | 'moon' | 'asteroid' | 'comet' | 'spacecraft';
interface Vec3 { x: number; y: number; z: number }           // float64
type FrameId = 'ICRF' | 'ECLIPJ2000';

interface DataSource { title: string; url: string; retrievedAt: string /* ISO-8601 UTC */; license?: string }

// 「數值怎麼來的」：與精度、是否過期分開，不可混用
type DataProvenance = 'measured' | 'catalog' | 'derived' | 'ephemeris-high' | 'ephemeris-approx' | 'illustrative' | 'mock';

// 「誤差多大、跟誰比」：必須寫明比較基準
interface DataPrecision { uncertainty: number; unit: 'km' | 'arcsec' | 'percent' | 's'; statistic: 'typical' | 'max'; basis: string }

interface CelestialBody {
  id: BodyId;
  name: { en: string; zhTW: string };
  aliases?: string[];               // 搜尋用別名（不含 name）
  kind: BodyKind;
  parentId: BodyId | null;          // 太陽為 null
  naifId?: number;                  // 地球本體 399、地月質心 3、火星 499、月球 301
  meanRadiusKm: number;
  gmKm3S2?: number;                 // km³/s²；質量 = GM/G 時標示 provenance 'derived'
  rotationPeriodHours?: number;     // 恆星自轉週期（小時，正值）
  rotationRetrograde?: boolean;     // v1.1：true = 逆行（金星、天王星）
  northPoleIcrf?: { raDeg: number; decDeg: number };  // IAU WGCCRE 自轉軸北極（ICRF, J2000）
  axialTiltDeg?: number;            // 相對軌道面
  orbitalPeriodDays?: number;       // 恆星軌道週期，供軌道線取樣
  color: string;                    // 渲染預設色（純展示屬性，由前端提供；後端／shared/catalog 可省略）
  sources?: DataSource[];
  provenance?: DataProvenance;
  derivedFields?: string[];         // 天體為 catalog 時，標示哪些欄位為推導值
  fieldProvenance?: Record<string, DataProvenance>;  // 必要時的欄位層級來源覆寫
}

interface StateVector {
  bodyId: BodyId;                   // 目標一律是「天體本體中心」（地球 = 399，不是地月質心）
  frame: FrameId;                   // 標準：'ICRF'
  centerId: BodyId;                 // 標準：'sun'（太陽本體中心，Horizons 500@10）；'ssb' = 太陽系質心
  epochJdTdb: number;               // TDB 儒略日（不是 UTC）
  positionKm: Vec3;
  velocityKmS?: Vec3;
  provenance?: DataProvenance;
  precision?: DataPrecision;
  stale?: boolean;                  // true = 即時來源失敗，回傳過期快取
}
```

- **缺值**：選填欄位不存在 = 未知；UI 顯示「無資料」；任何一方不得以 0、空字串代替。後端 JSON 對未知欄位直接省略（不輸出 `null`）。
- **Mock**：`provenance: 'mock'`（StateVector 或提供者）；UI 以此判斷並標示 Mock，不再依賴 `provider.id` 字串。
- 單位後綴規範（`Km`、`KmS`、`Au`、`Rad`、`Deg`、`JdTdb`、`JdUtc`、`Units`）見 [ARCHITECTURE.md](ARCHITECTURE.md) §3。

## 2. Command API（UI 與 AI 共用）

`web/src/contracts/commands.ts` ↔ `server/app/schemas.py`（`Command`，以 `type` 為鑑別欄位）

| `type` | 欄位 | 效果 |
| --- | --- | --- |
| `focus` | `bodyId`、`requestId?`（1–64 字元） | 聚焦並選取天體；場景負責鏡頭飛行，並在 `SceneEvent.flight` 帶回同一個 `requestId` |
| `select` | `bodyId \| null` | 只選取（顯示資訊面板），不移動鏡頭 |
| `setTime` | `jdTdb` | 跳到指定時間 |
| `setTimeRate` | `daysPerSecond` | 時間流速，負值＝倒轉 |
| `setPaused` | `paused` | 暫停／播放 |
| `setScale` | `mode: 'real' \| 'display'` | 尺度模式 |

- 前端：`useAppStore.getState().dispatch(command)`；任何外部來源（AI、URL、測試資料）先經 `parseCommand(unknown)` 驗證，不合法回傳 `null`。`requestId: null` 視為未提供。
- 天體存在性：`parseCommand` 只驗證格式；執行前由呼叫端（D 的 command executor）以 `provider.listBodies()` 確認天體存在，不存在即失敗、不猜測、不沿用目前選取。
- 新增指令：A 同時修改 TS 型別、`parseCommand`、`reduce`、Pydantic 模型與測試。保留（尚未定義）：`setMode('space' | 'surface')`（Phase 4）。

## 3. 全域狀態

```ts
interface AppState {                // web/src/app/store.ts（唯一的核心應用狀態）
  simTimeJdTdb: number;
  timeRateDaysPerSecond: number;    // 預設 1/86400（即時）
  paused: boolean;
  focusId: BodyId;                  // 預設 'earth'
  focusRequestId: string | null;    // 最近一次 focus 的 requestId
  selectedId: BodyId | null;
  scaleMode: 'real' | 'display';    // 預設 'display'
}
// 讀：useAppStore((s) => s.focusId)
// 寫：useAppStore.getState().dispatch(cmd)；tick(dt) 只由 app/useSimulationClock 呼叫
```

- **UI 偏好**（減少動態效果、抽屜開關等）放 D 的 `web/src/ui/uiStore.ts`（`useUiStore`），不得放核心狀態，也不得另建第二套核心狀態。
- App 把 `useUiStore.reduceMotion` 與系統 `prefers-reduced-motion` 合併後，以 `SceneFrameInput.reducedMotion` 傳給場景；場景不讀任何 store。

## 4. 星曆提供者（C 實作）

```ts
interface JdTdbRange { fromJdTdb: number; toJdTdb: number }
class EphemerisRangeError extends RangeError { bodyId; jdTdb; coverage: JdTdbRange }

interface EphemerisProvider {
  readonly id: string;                               // 'mock-circular'、'astronomy-engine'…
  readonly provenance?: DataProvenance;              // Mock 必須是 'mock'
  listBodies(): readonly CelestialBody[];
  getBody(bodyId: BodyId): CelestialBody;            // 未知 id 擲出 Error
  getState(bodyId: BodyId, jdTdb: number): StateVector; // 本體中心、日心 ICRF、km；同步、純函式、每幀呼叫
  coverage?(bodyId: BodyId): JdTdbRange | null;     // null = 不支援；未實作 = 無限制
  subscribe?(listener: () => void): () => void;      // 目錄改變（例如延遲載入擴充天體）時通知；未實作 = 目錄固定。兩次通知之間 listBodies() 必須回傳同一參考
}
```

- **時間**：參數是 TDB 儒略日；實作不得經 JS `Date`（astronomy-engine 會把 `Date` 當 UT 並套用自己的 ΔT 模型，2026-12-01 與閏秒表差約 6.4 s）。astronomy-engine 一律用 `AstroTime.FromTerrestrialTime(jdTdb − 2451545.0)`（TDB ≈ TT，差 < 2 ms）。
- **超出範圍**：個別提供者擲出 `EphemerisRangeError`。降級由「組合提供者」負責：依 [ARCHITECTURE.md](ARCHITECTURE.md) §3.6 的順序換用下一個來源，並在 `StateVector.provenance`／`precision` 如實標示，不得讓近似模型或 Mock 冒充高精度星曆。
- 接點：`web/src/ephemeris/index.ts` 的 `createEphemerisProvider()`（C）；目前回傳 `MockEphemerisProvider`。
- 後端對應 Protocol：`server/app/astro/provider.py`（`list_bodies()`、`get_state(body_id, jd_tdb)`），接點 `get_provider()`。

## 5. 3D 場景（B 實作）— SceneController v1

**架構**：採納 B 的「純 3D 核心」——`SceneController` 是不依賴 React、不讀任何 store 的 TypeScript + Three.js 物件；UI 只負責掛載與傳入狀態。React Three Fiber 的 `SceneCanvas` 是過渡期宿主。定義於 `web/src/contracts/scene.ts`。

```ts
interface SceneFrameInput {
  jdTdb: number; focusId: BodyId; focusRequestId: string | null;
  selectedId: BodyId | null; scaleMode: 'real' | 'display'; reducedMotion: boolean;
}

type SceneEvent =
  | { type: 'select'; bodyId: BodyId }                       // 3D 中點選（點空白不發出）
  | { type: 'loadState'; state: 'loading' | 'ready' | 'error'; message?: string }
  | { type: 'flight'; bodyId: BodyId; requestId: string | null;
      phase: 'started' | 'arrived' | 'cancelled' | 'failed';
      reason?: 'superseded' | 'user-input' | 'scale-changed' | 'reset' | 'disposed' | 'unknown-body' | 'out-of-range' }
  | { type: 'camera'; mode: 'orbit' | 'free'; focusId: BodyId; altitudeKm: number };  // 節流 ≤ 4 Hz

type SceneCommand =                                           // 純相機層，不進全域 store
  | { type: 'setCameraMode'; mode: 'orbit' | 'free' }
  | { type: 'setFlySpeedScale'; scale: number }               // 0.1–10，預設 1
  | { type: 'showOrbits'; visible: boolean }
  | { type: 'showLabels'; visible: boolean }                 // v1.1
  | { type: 'resetCamera' };

interface SceneController {
  mount(canvas: HTMLCanvasElement): void;     // 每個實例只呼叫一次
  update(input: SceneFrameInput): void;       // 可每幀呼叫；相同輸入冪等；jdTdb 是唯一時間來源
  resize(widthPx: number, heightPx: number, devicePixelRatio: number): void;  // 內部 DPR 上限 2
  command(c: SceneCommand): void;             // 外部輸入先經 parseSceneCommand
  subscribe(listener: (e: SceneEvent) => void): () => void;
  dispose(): void;                            // 停迴圈、移除 SceneInput 監聽、釋放 GPU；進行中飛行 → cancelled(disposed)
}
type CreateSceneController = (options: { provider: EphemerisProvider }) => SceneController;
```

- **飛行語意**：每次焦點改變先 `started`，再以 `arrived`／`cancelled`／`failed` 之一結束。`arrived` = 與目標距離誤差 < 1%；`reducedMotion` 時立即到位並 `arrived`。新的 `focus` 取代進行中的飛行 → 舊的 `cancelled(superseded)`；使用者縮放、平移或切換自由飛行 → `cancelled(user-input)`（拖曳旋轉**不**取消，v1.1）；切換尺度 → `cancelled(scale-changed)`；`resetCamera` → `cancelled(reset)`；未知天體 → `failed(unknown-body)`；星曆超出範圍 → `failed(out-of-range)`。
- **UI／AI 規則**：工具狀態只在收到同一 `requestId` 的 `arrived` 後才顯示「已抵達／已完成」；controller 接上前，D 的 focus-only adapter 維持「Mock：尚無鏡頭飛行動畫」標示。
- **生命週期**：create → mount → update/resize/command → dispose。dispose 後不可重用；React Strict Mode 的卸載再掛載必須重新 create。
- **場景輸入**（B 的 `render/sceneInput.ts`，保留）：pointer capture、`pointercancel`、視窗 `blur` 清除按鍵狀態、WASD／QE／Shift、`isEditableTarget` 讓 INPUT／TEXTAREA／SELECT／contentEditable 與 Ctrl/Meta/Alt 組合不觸發場景操作（D 的搜尋框與 AI 輸入框不會移動相機）；`dispose()` 移除所有監聽。
- **座標**：位置只來自 `provider.getState()`，經 `render/renderSpace.ts`：ICRF →（繞 X 軸 ε = 84381.448″）ECLIPJ2000 →（尺度模式）→（floating origin：相機相對，B 已採用）→ Three.js `(x, y, z) = (x_ecl, z_ecl, −y_ecl)`（右手系、行列式 +1）。展示尺度後的座標只供渲染，不得回寫或當作科學星曆。
- **除錯**：`window.__ASTRO_DEBUG__: SceneDebugInfo`（`frames`、`renderer`、`isWebGL2` 必備；`scene`、`lastPickId` 選填，僅供測試）。
- 過渡期宿主 props：`SceneViewProps { provider, jdTdb, focusId, scaleMode, onSelectBody? }`（`render/SceneCanvas.tsx`）。

### 5.1 UI 原型假設 → 正式介面對照（D 的 `INTEGRATION_HANDOFF.md`）

| D 原型假設 | 正式介面 | 備註 |
| --- | --- | --- |
| `selectBody(id)` | `dispatch({type:'select', bodyId})` | |
| `flyTo(id, {speed})` | `dispatch({type:'focus', bodyId, requestId})` + `SceneEvent.flight`；速度用 `SceneCommand.setFlySpeedScale` | |
| `setTimeRate(n)` | `dispatch({type:'setTimeRate', daysPerSecond})` | UI 的「N×」= `N / 86400` 天／秒 |
| `setPlaying(bool)` | `dispatch({type:'setPaused', paused: !bool})` | |
| `setDate(Date)` | `dispatch({type:'setTime', jdTdb: dateToJulianDateTdb(date)})` | 經 `core/time.ts` |
| `setScaleMode('display' \| 'physical')` | `setScale` 的 `'display' \| 'real'` | 名稱統一為 `real` |
| `setMode('space' \| 'surface')` | 尚無 | Phase 4 新增 Command |
| `onSelect(id)` | `SceneEvent.select` | |
| `onLoadState(state)` | `SceneEvent.loadState` | |
| `onCameraChange(...)` | `SceneEvent.camera` | 節流 ≤ 4 Hz |
| `Body { nameZh, nameEn, type, radiusKm, distanceFromSunAU, source }` | `CelestialBody { name, aliases, kind, meanRadiusKm, sources, provenance }`；距離由星曆計算 | |
| AI `message { role, text, sources }` | `ChatResponse { reply, sources }` | 一律以純文字渲染 |
| AI `toolCall { name, args, status }` | `ChatResponse.commands[]`：UI 逐一 `parseCommand` → 天體存在檢查 → `dispatch`（focus 帶 `requestId`）→ 以同 `requestId` 的 `SceneEvent.flight` 判定 | `succeeded` 只在 `arrived` 後顯示 |

## 6. REST API（JSON 一律 camelCase；後端啟動後 `http://127.0.0.1:8000/docs` 可互動測試）

| 方法 | 路徑 | 請求 | 回應 | 實作 | 狀態 |
| --- | --- | --- | --- | --- | --- |
| GET | `/api/health` | — | `{status:'ok', service, version, timeUtc}` | C | ✅ |
| GET | `/api/bodies` | — | `{bodies: CelestialBody[], source}` | C | Mock（2A 改讀 `shared/catalog/bodyCatalog.json`） |
| GET | `/api/ephemeris` | `?body=earth&jdTdb=2451545` | `StateVector & {source}`；未知天體 404 | C | Mock（靜態 J2000） |
| GET | `/api/knowledge/search` | `?q=火星&k=3`（k ≤ 10） | `{query, passages: KnowledgePassage[], source}`（`source` 格式 `"{id}@{version}"`） | C | Mock（關鍵字） |
| GET | `/api/ai/status` | — | `AiStatusResponse`（§12.4；2A 由 C 實作端點） | C | 2A 契約已定 |
| POST | `/api/ai/chat` | `ChatRequest`（含選填 `allowCloud`） | `ChatResponse`（§6.1、§12） | C | Mock（規則式） |

```ts
interface KnowledgePassage {
  id: string; bodyId: BodyId | null; title: string; text: string;
  sourceTitle: string; sourceUrl: string; score: number;
  category?: KnowledgeCategory; evidence?: EvidenceType;
  retrievedAt?: string; license?: string; language?: 'zh-TW' | 'en';
  version?: number; retriever?: string;
}
```

- 前端客戶端：`web/src/services/api.ts`（既有函式失敗回傳 `null`，呼叫端要能降級；AI 對話提供 `postChatResult` 回傳具型別 `ChatResult` 並區分 `aborted`/`timeout`/`offline`/`http`/`backend`，預設逾時 `CHAT_DEFAULT_TIMEOUT_MS` = 25 s，另提供 `fetchAiStatus`）。`postChat`／`postChatResult` 會以 `parseCommand` 過濾不合法指令。
- 錯誤：驗證失敗 422（FastAPI 預設格式）、找不到資源 404。

### 6.1 AI 回覆（`ChatResponse`）

| 欄位 | 說明 |
| --- | --- |
| `reply` | 純文字。UI 一律以文字節點渲染（不得 `innerHTML`）。**不得宣稱場景操作已完成**（後端無從得知），例：「將前往火星」而非「已抵達火星」。 |
| `kind` | `chat` 一般對話／`science` 依知識庫回答（必須附 `sources`，找不到就明說）／`action` 使用者明確要求的操作／`error` 服務端錯誤說明。舊後端缺此欄位時視為 `chat`。 |
| `commands` | 使用者明確要求、前端應執行的指令；逐一 `parseCommand` → 天體存在檢查 → `dispatch`。不支援或不合法的指令丟棄並在 UI 顯示「無法執行」。 |
| `suggestedCommands` | 只顯示為建議按鈕，使用者點擊才執行；同樣需驗證。 |
| `sources` | `{title, url}`；UI 只把 `http(s)` 渲染為連結。 |
| `engine` | 例：`mock-rules`、`gemini:…`、`ollama:…`；以 `mock` 開頭時 UI 標示 Mock。 |

執行狀態（UI 管理）：`running` →（focus：同 `requestId` 的 `flight`）`succeeded`（只在 `arrived`）／`failed`／`cancelled`；其他指令 dispatch 後即 `succeeded`。目的地無法辨識時後端不產生指令、改以 `chat` 回答，不得沿用目前選取。

## 7. 後端擴充介面

| Protocol | 檔案 | 方法 | 實作 | 接點 |
| --- | --- | --- | --- | --- |
| `EphemerisProvider` | `astro/provider.py` | `list_bodies()`、`get_state()` | C | `get_provider()` |
| `KnowledgeBase` | `rag/knowledge.py` | `search(query, k, *, body_ids=None, languages=None, categories=None)`、`version: str`（2A 由 C 實作；不需同步 TS） | C | `get_knowledge_base()` |
| `LlmClient` | `ai/llm.py` | `generate(request: LlmRequest) -> LlmResult` | C | `get_llm_client()`（目前 `[]`＝只用規則式） |

## 8. 共用目錄、評估與測試資料（`shared/`）

| 檔案 | 結構負責 | 資料內容負責 |
| --- | --- | --- |
| `shared/catalog/bodyCatalog.json` | D | C（唯一正式天體目錄，前端 `web/src/data/bodyCatalog.ts` 直接讀取；`color` 為前端展示屬性） |
| `shared/eval/qa.jsonl` | D | C（`EvalQuestion` 格式：含 `split: 'dev' \| 'test'` 與鎖定雜湊） |
| `shared/fixtures/bodies.json`、`knowledge.json`、`agent_cases.json` | D | C（測試用 fixture；`bodies.json` 僅供 Mock／回歸測試，不再作為 `/api/bodies` 正式目錄來源） |

## 9. 版本與相容性

- 介面變更一律向後相容（新增選填欄位優先）；破壞性變更需在 Issue 中列出受影響模組，並在同一個 PR 內修正所有使用處。
- `test_contracts.py`（後端）與 `app.test.ts`（前端）以同一份 fixture 檢查兩邊格式一致，變更介面時必須保持通過。

## 10. Phase 0 定案紀錄（Issue #8、#11、B 審查）

| 編號 | 問題 | 決議 |
| --- | --- | --- |
| #8 D1 | 黃赤交角 | 改用 **84381.448″**（IAU 1976），與 Horizons `Ecliptic of J2000.0`、NAIF `ECLIPJ2000` 一致；科學輸出仍為 ICRF |
| #8 D2 | 原點 | 標準 `centerId: 'sun'`（太陽本體中心）；新增保留字 `'ssb'`；非日心結果必須標示 |
| #8 D3 | 本體 vs 質心 | `getState` 目標一律是天體本體中心；地球 = 399；外行星需要本體時不得用系統質心冒充 |
| #8 D4 | 時間輸入 | 一律 `jdTdb`；astronomy-engine 用 `AstroTime.FromTerrestrialTime(jdTdb − 2451545)`，不經 `Date`；TDB ≈ TT |
| #8 D5 | 新欄位 | 採用 `sources`、`stale`；把 C 提案的 `precision` 等級拆成 `provenance`（來源類型）與 `precision`（定量誤差＋比較基準）；另加 `aliases`、`rotationPeriodHours`、`northPoleIcrf`、`axialTiltDeg`、`orbitalPeriodDays`（全部選填，數值由 C 提供） |
| #8 D6 | 有效範圍 | `coverage(bodyId)` 放在 provider；超出範圍擲 `EphemerisRangeError`，降級由組合提供者處理並標示 |
| #8 D7 | 授權聲明 | `vite.config.ts` 啟用 `build.license`，建置輸出 `dist/.vite/license.md` |
| #8 D8 | 後端依賴 | Phase 1 正式後端**不加** `jplephem`／`spiceypy`／`astropy`；高精度後端（Horizons 快取、DE440s）排 Phase 2；研究依賴留在 `prototypes/data-p0/` |
| #8 D9 | Kepler 參考實作 | 同意由 C 接手，Phase 1 以 `git mv web/src/render/ephemerisReference web/src/ephemeris/reference` 移交（B 同意後由 C 提 PR），只作參考與降級，不接入正式主星曆 |
| #11-1 | flyTo | 沿用 `focus`（加 `requestId`）；不新增 flyTo 指令 |
| #11-2 | 飛行失敗 | `flight.phase` 加 `failed`，並加 `reason`、`requestId` |
| #11-3 | 相機狀態 | `SceneEvent.camera`（節流） |
| #11-4 | AI 回覆類型 | `ChatResponse.kind`、`suggestedCommands` |
| #11-5 | 別名 | `CelestialBody.aliases` |
| #11-6 | 來源／精度／過期 | 同 #8 D5 |
| #11-7 | 減少動態效果 | `SceneFrameInput.reducedMotion`（App 傳入，場景不讀 store） |
| #11-8 | 地表模式 | Phase 4 新增 `setMode` |
| #11-9 | Playwright 與 CI | 維持 `web/e2e/` 獨立 package（D）；CI `e2e` job 執行 Chromium；Edge 由本機執行 |
| #11-10 | React Testing Library | 不加入；沿用 `react-dom` + `act` |
| B 6.2 | SceneController | `command(SceneCommand)`、`parseSceneCommand`、Strict Mode 重新 create、`update` 冪等、DPR ≤ 2、選填除錯欄位；相機相對 floating origin 與自有相機核心（取代 OrbitControls）**確認採用** |

## 11. v1.1（Phase 1 整合，2026-12-02）

全部向後相容；依 B、C、D 的既有實作調整，避免重工。

| 項目 | 變更 | 理由 |
| --- | --- | --- |
| `FlightReason` | 加入 `scale-changed`、`reset` | B 的實作與 D 的 UI 已使用 |
| 拖曳旋轉 | 不取消飛行（縮放、平移、自由飛行才取消） | B 的實作；旋轉不改變目的地 |
| `SceneCommand` | 加入 `showLabels` | B 已實作、D 的 UI 已使用 |
| 減少動態效果 | 只經 `SceneFrameInput.reducedMotion`；B 的 `setReducedMotion` 場景指令移除 | 單一來源，避免互相覆蓋 |
| 自轉方向 | `rotationPeriodHours` 為正值＋`rotationRetrograde` 旗標（取代「負值＝逆行」） | C 的目錄、B 的渲染、D 的面板皆用此表示 |
| 星曆有效範圍 | astronomy-engine provider：`coverage()` = 1850–2150 TDB（C 的 Horizons 驗證區間），超出擲 `EphemerisRangeError`；**不外推、不以 Kepler 代替**（其有效範圍 1800–2050 更窄） | Issue #8 D6 |
| store 時間範圍 | `AppState.simTimeRangeJdTdb`、`timeLimit`（`'start' \| 'end' \| null`）、`setTimeRange()`；`setTime` 與時鐘在邊界截斷並自動暫停 | 渲染迴圈永遠不以超出範圍的時間呼叫星曆 |
| `StateVector` | astronomy-engine 回傳 `provenance: 'ephemeris-approx'`；驗證區間內附 `precision`（每個天體對 Horizons 的實測最大方向角） | 來源與精度可顯示 |

### 11.1 D 可直接使用的 App 介面（`web/src/app/`，負責人 A）

```ts
// app/sceneHub.ts — 場景事件中樞（結構上相容 D 的 SceneBridge：isLive／subscribeLive／subscribe／command）
interface SceneHub {
  isLive(): boolean;                                   // 正式場景是否已掛載
  subscribeLive(listener: () => void): () => void;
  subscribe(listener: (event: SceneEvent) => void): () => void;   // v1 SceneEvent：select／loadState／flight／camera
  command(command: SceneCommand): void;                // 相機模式、速度、軌道、標籤、重設
  lastCamera(): Extract<SceneEvent, { type: 'camera' }> | null;
}

// app/commandRunner.ts — UI 與 AI 共用的執行流程
interface CommandRunner {
  run(input: unknown, signal?: AbortSignal): Promise<RunResult>;   // parseCommand → 天體檢查 → dispatch → (focus) 等場景
  fly(bodyId: BodyId, signal?: AbortSignal): Promise<FlyResult>;   // 自動產生 requestId
}
type FlyResult = { status: 'arrived' | 'cancelled' | 'failed' | 'unverified'; requestId; bodyId;
                   reason?: FlightReason | 'timeout' | 'aborted' | 'scene-not-mounted' };
```

- `arrived` 只來自場景的真實 `flight arrived`；場景未掛載為 `unverified`（不是完成）；5 秒內沒有 `started` → `failed(timeout)`。
- 目前 App 以 `flight={...}` 把 CommandRunner 接到 D 的 Phase 0 `ControlPanel`（`FlightAdapter`：只有真實抵達回報 `arrived`）。D 的 Phase 1 `ControlPanel` 合併後，App 改為傳 `scene={hub}`（`SceneHub` 滿足 D 的 `SceneBridge` 型別），D 的 `FlightTracker` 與 CommandRunner 可二擇一或共用 `requestId`。
- 時間範圍：`useAppStore((s) => s.simTimeRangeJdTdb)`、`useAppStore((s) => s.timeLimit)`；星曆範圍：`provider.coverage?.(id)`。
- 開發／E2E 測試介面（只在 dev server）：`window.__ASTRO_TEST__ = { run, fly, sceneCommand, events, state, isSceneLive }`。


## 12. Phase 2 M0：AI 契約 v2（2026-12-03，向後相容）

計畫與資料流見 [PHASE2_PLAN.md](PHASE2_PLAN.md)。Python：`server/app/schemas.py`、`server/app/ai/llm.py`；TypeScript：`web/src/contracts/api.ts`、`web/src/app/sceneContext.ts`。兩邊的限制與列舉由 `server/tests/test_phase2_contracts.py` 自動比對。

| 介面 | v2 變更（全部選填，舊前端／舊後端仍可用） |
| --- | --- |
| `ChatRequest` | `history: ChatTurn[]`（≤ 10 輪、合計 ≤ 8000 字、角色只允許 user／assistant）、`requestId`（≤ 64） |
| 限制 | `CHAT_LIMITS`：訊息 2000 字、10 輪、8000 字、64 個天體 id、請求 32 KiB（以實際讀入的本體位元組計，含 chunked／無 Content-Length，超過 413；其他超限 422）。**字數＝Unicode code point**（見 §12.1） |
| `ChatContext` | `selectedId`、`scaleMode`、`validRangeJdTdb`、`bodyIds`、`capabilities`；前端用 `buildChatContext(state, provider)` 建立 |
| `ChatResponse` | `answerStatus`（answered／insufficient-evidence／out-of-scope／refused／error）、`model: ModelInfo`（provider gemini／ollama／rules、model、fallback、`fallbackReason: FallbackReason`）、`requestId`（原樣回傳）、`error: ChatError`（code、message、retryable）。`engine` 字串保留。非正常回答不帶指令（§12.3） |
| `SourceRef` | `id`（知識庫文件 id 或官方 API 名稱）、`kind`（含 `computation`）、`evidence`、`retrievedAt`（ISO-8601 日期或 UTC 時間）、`license`、`version`；`url` 無公開網址時可為空字串（UI 不渲染連結）。**引用的每個 id 必須來自本次實際檢索結果** |
| `KnowledgeRecord`（新） | 靜態知識庫一筆文件：`id, bodyId|null, title, text, category`（含 `moons-rings`）, `evidence`（`measured`／`catalog`／`derived`／`definition`／`explanation`）, `sourceTitle, sourceUrl(http/https), additionalSources[], retrievedAt`（ISO-8601 日期或 UTC）, `sourceUpdatedAt?, license, licenseId`（受控詞彙，遇 `unverified` 載入拒收）, `language(zh-TW/en), version, contentHash?` |
| `KnowledgePassage` | 加選填 `category, evidence, retrievedAt, license, language, version, retriever` |
| `KnowledgeBase` | `search(query, k)`（C 可於後端新增 keyword-only 篩選 `body_ids`、`languages`、`categories`，不需同步 TS）；`KnowledgeSearchResponse.source` 格式 `"{id}@{version}"` |
| `LlmClient`（`ai/llm.py`） | `generate(LlmRequest) -> LlmResult`；`LlmRequest`：system、messages、responseSchema、tools、maxOutputTokens、timeoutS；失敗擲 `LlmError(code, retryable)`；`plan_providers(settings)` 依設定排序與停用原因 |
| `ToolCall`（預留 2B） | `name ∈ {getBodyInfo, getDistance, compareBodies, getSceneContext}`（唯讀）；場景操作只能經既有 `Command`。M0 不實作 |

- **取消**：前端以 `AbortController` 中止 fetch；後端單次呼叫有逾時（`ASTRO_LLM_TIMEOUT_S`），不提供伺服器端取消端點。
- **降級**：Gemini →（失敗或停用）Ollama →（失敗或停用）RuleBasedAgent；降級時 `model.fallback = true` 並附原因；全部失敗才回 `kind: 'error'`、`answerStatus: 'error'`。
- **不確定**：檢索不足時 `answerStatus: 'insufficient-evidence'`、`sources: []`，回覆明確說不確定。

### 12.1 契約 v2.1：字數、位元組與請求準備（D 審查 B1）

| 項目 | 定義 |
| --- | --- |
| 字數 | **Unicode code point**。Python `len()`；TS `codePointLength()`（`Array.from`／`for…of`），**不是** `String.length`。emoji、擴充漢字（U+20000 等）算 1；ZWJ 組合依 code point 計。 |
| 孤立 surrogate | 無法編成 UTF-8。後端：任何文字欄位（含 `context`、`requestId`）含孤立 surrogate → **422**（自訂 422 處理器清理回顯內容，不會 500）。前端：`toWellFormed()` 換成 U+FFFD。 |
| 位元組 | 完整 `JSON.stringify(request)` 的 UTF-8 位元組（`chatRequestBytes()`）。後端硬性上限 32 KiB（413）；前端軟性預算 `CHAT_SOFT_REQUEST_BYTES` = 28 KiB。控制字元 JSON 跳脫為 6 bytes，字數合法仍可能超過位元組上限。 |
| `trimHistory` | 由新到舊保留**整則**訊息、最舊先丟；空白訊息略過；單則超過 2000 字的**歷史**訊息依 code point 截斷並以「…」結尾（不拆 surrogate pair）；結果**一定以 user 開頭**。 |
| `prepareChatRequest(draft, budget?)` | D 送出前呼叫。回傳 `{ok:true, request, bytes, droppedTurns, replacedInvalidChars}` 或 `{ok:false, issue}`；`issue.code`：`empty-message`、`message-too-long`（**本次輸入不截斷**）、`request-too-large`（移除全部歷史後仍超過預算）。超過預算時只移除最舊歷史，不改 `message`、`context`。 |

前端檢查只改善使用者體驗；**後端驗證才是安全邊界**。

### 12.2 降級原因與錯誤碼（D 審查 B2）

| 列舉 | 層級 | 值 |
| --- | --- | --- |
| `ProviderDisabledReason`（Python） | 設定：`ProviderPlan.reason` | `cloud-disabled`（未啟用）、`missing-api-key`、`no-base-url`（未設定） |
| `LlmErrorCode`（Python） | provider 呼叫：`LlmError.code` | `unavailable`（連線失敗）、`timeout`（推論逾時）、`rate-limited`、`quota-exceeded`（免費額度用盡）、`invalid-response`（模型回應不合法） |
| `FallbackReason`（TS＋Python） | `ModelInfo.fallbackReason` | 上面兩者的聯集（8 個值）；不再是自由字串 |
| `ChatErrorCode`（TS＋Python） | API：`ChatError.code` | `timeout`、`rate-limited`、`quota-exceeded`、`unavailable`、`invalid-request`（使用者請求不合法，422）、`payload-too-large`（413）、`internal` |

`LlmErrorCode → ChatErrorCode`（`llm.LLM_TO_CHAT_ERROR`，只在所有 provider 含規則式都無法回答時使用）：unavailable→unavailable（可重試）、timeout→timeout（可重試）、rate-limited→rate-limited（可重試）、quota-exceeded→quota-exceeded（**不重試**）、invalid-response→internal（可重試）。`ChatError.message` 一律取自固定表 `CHAT_ERROR_MESSAGES`（`chat_error_from_llm()`），不含例外訊息、金鑰或路徑；UI 以 `code` 顯示繁體中文。HTTP 錯誤沒有 `ChatResponse` 本體：前端依狀態碼對照 413→payload-too-large、422→invalid-request、429→rate-limited、5xx→internal。

### 12.3 非正常回答不得觸發場景操作（D 審查 R7）

`ChatResponse` 建立時由 validator 強制（不依賴 System Prompt；策略為**清除**而非拋錯，因此不會 500）：

1. `answerStatus ∈ NON_ANSWER_STATUSES`（insufficient-evidence、out-of-scope、refused、error）或帶 `error` → `commands = []`、`suggestedCommands = []`。
2. `commands` 只允許 `kind: 'action'`（使用者明確要求的操作，Phase 1 規則式）。科學問答等其他 kind 一律清空 → 2A 的 LLM 科學回答不能自行操作場景；建議按鈕仍需使用者點擊。
3. `insufficient-evidence` → `sources = []`。

前端 `postChat`／`postChatResult` 再防禦一次（非正常回答或帶 `error` 時丟棄全部指令）；D 的 UI 另行防禦。飛行完成仍只依 `SceneEvent.flight` 的 `arrived`。

### 12.4 Phase 2A 契約補充：AI Status、`allowCloud`、`postChatResult`（Issue #19 / §9 R4–R7）

| 項目 | 契約定義 |
| --- | --- |
| `GET /api/ai/status` | 回應 `AiStatusResponse { cloudEnabled, providers: AiProviderStatus[], knowledgeBase: "{id}@{version}", retriever }`；`providers` 依嘗試順序且最後一筆必為 `rules`；`health: 'unknown' \| 'ok' \| 'down'` 只反映既有結果，不主動探測雲端，絕不回傳金鑰 |
| `ChatRequest.allowCloud` | 選填布林值，**只能縮減雲端使用**（`false` 時本次不使用雲端；後端雲端關閉時 `true` 不會開啟雲端） |
| `postChatResult(req, opts?)` | `web/src/services/api.ts` 具型別 client；預設逾時 `CHAT_DEFAULT_TIMEOUT_MS = 25_000` ms；回傳 `{ ok: true, data }` 或 `{ ok: false, kind: 'aborted' \| 'timeout' \| 'offline' \| 'http' \| 'backend', status?, code?, retryable, error?, data? }` |
| 前端中止與後端行為 | 前端 `AbortController.abort()` 立即停止等待並回報 `aborted`；後端同步端點仍會跑完當前模型呼叫（受 `ASTRO_LLM_TIMEOUT_S` 限制），UI 文案只能標示「已停止等待」 |
