# INTERFACES — 共用介面規格

本文件是模組之間的**契約**。介面的擁有者是 A；B／C／D 只能使用，需要變更請依 [CONTRIBUTING.md](../CONTRIBUTING.md) §5 開 Issue。程式碼為最終依據，本文件與程式不一致時以程式為準並回報 A 修正文件。

| 層 | 前端檔案 | 後端檔案 |
| --- | --- | --- |
| 基本型別 | `web/src/core/types.ts`、`vector.ts`、`frames.ts` | `server/app/schemas.py` |
| 跨模組介面 | `web/src/contracts/*.ts`（統一由 `contracts/index.ts` 匯出） | `server/app/schemas.py`、`astro/provider.py`、`rag/knowledge.py` |
| 測試資料 | `shared/fixtures/*.json`（前後端共用） | 同左 |

## 1. 基本型別

```ts
type BodyId = string;  // 小寫英文，例如 'earth'、'moon'、'mars'、'ganymede'
type BodyKind = 'star' | 'planet' | 'dwarf-planet' | 'moon' | 'asteroid' | 'comet' | 'spacecraft';
interface Vec3 { x: number; y: number; z: number }           // float64
type FrameId = 'ICRF' | 'ECLIPJ2000';

interface CelestialBody {
  id: BodyId;
  name: { en: string; zhTW: string };
  kind: BodyKind;
  parentId: BodyId | null;    // 太陽為 null
  naifId?: number;            // JPL/SPICE ID：地球 399、火星 499、月球 301
  meanRadiusKm: number;
  gmKm3S2?: number;           // km³/s²
  color: string;              // 渲染預設色
}

interface StateVector {
  bodyId: BodyId;
  frame: FrameId;             // 科學層標準：'ICRF'
  centerId: BodyId;           // 標準：'sun'（日心）
  epochJdTdb: number;         // 儒略日 TDB
  positionKm: Vec3;
  velocityKmS?: Vec3;
}
```

單位後綴規範（`Km`、`KmS`、`Au`、`Rad`、`Deg`、`JdTdb`、`JdUtc`、`Units`）見 [ARCHITECTURE.md](ARCHITECTURE.md) §3。

## 2. Command API（UI 與 AI 共用）

`web/src/contracts/commands.ts` ↔ `server/app/schemas.py`（`Command`，以 `type` 為鑑別欄位）

| `type` | 欄位 | 效果 |
| --- | --- | --- |
| `focus` | `bodyId` | 聚焦並選取天體（成為 floating origin） |
| `select` | `bodyId \| null` | 只選取（顯示資訊面板），不移動鏡頭 |
| `setTime` | `jdTdb` | 跳到指定時間 |
| `setTimeRate` | `daysPerSecond` | 時間流速，負值＝倒轉 |
| `setPaused` | `paused` | 暫停／播放 |
| `setScale` | `mode: 'real' \| 'display'` | 尺度模式 |

- 前端：`useAppStore.getState().dispatch(command)`；任何外部來源（AI、URL、測試資料）先經 `parseCommand(unknown)` 驗證，不合法回傳 `null`。
- 新增指令：A 同時修改 TS 型別、`parseCommand`、`reduce`、Pydantic 模型與測試。

## 3. 全域狀態（`web/src/app/store.ts`）

```ts
interface AppState {
  simTimeJdTdb: number;          // 模擬時間
  timeRateDaysPerSecond: number; // 預設 1/86400（即時）
  paused: boolean;
  focusId: BodyId;               // 預設 'earth'
  selectedId: BodyId | null;
  scaleMode: 'real' | 'display'; // 預設 'display'
}
// 讀：useAppStore((s) => s.focusId)
// 寫：useAppStore.getState().dispatch(cmd)；tick(dt) 只由 app/useSimulationClock 呼叫
```

## 4. 星曆提供者（C 實作）

```ts
interface EphemerisProvider {
  readonly id: string;                                // 'mock-circular'、'astronomy-engine'…
  listBodies(): readonly CelestialBody[];
  getBody(bodyId: BodyId): CelestialBody;             // 未知 id 擲出 Error
  getState(bodyId: BodyId, jdTdb: number): StateVector; // 日心 ICRF km；同步、純函式、每幀呼叫
}
```

- 接點：`web/src/ephemeris/index.ts` 的 `createEphemerisProvider()`；目前回傳 `MockEphemerisProvider`（Mock 圓軌道）。
- 後端對應 Protocol：`server/app/astro/provider.py`（`list_bodies()`、`get_state(body_id, jd_tdb)`），接點 `get_provider()`。

## 5. 3D 場景（B 實作）

**架構決議（Phase 0）**：採納 B 的「純 3D 核心」——3D 核心是不依賴 React 的 `SceneController`（TypeScript + Three.js），自己持有 renderer／scene／camera 與渲染迴圈；UI 框架只負責掛載與傳入狀態。科學運算不在場景內。React Three Fiber 只作為過渡期宿主（`render/SceneCanvas.tsx`），B 移植完成後可移除。

```ts
interface SceneFrameInput { jdTdb: number; focusId: BodyId; selectedId: BodyId | null; scaleMode: 'real' | 'display' }

type SceneEvent =
  | { type: 'select'; bodyId: BodyId }                                   // 使用者在 3D 中點選
  | { type: 'loadState'; state: 'loading' | 'ready' | 'error'; message?: string }
  | { type: 'flight'; bodyId: BodyId; phase: 'started' | 'arrived' | 'cancelled' };

interface SceneController {
  mount(canvas: HTMLCanvasElement): void;           // 只呼叫一次，開始渲染迴圈
  update(input: SceneFrameInput): void;              // 套用最新狀態；焦點改變時自行處理鏡頭飛行
  resize(widthPx: number, heightPx: number, devicePixelRatio: number): void;
  subscribe(listener: (e: SceneEvent) => void): () => void;
  dispose(): void;                                   // 停止迴圈並釋放 GPU 資源
}
type CreateSceneController = (options: { provider: EphemerisProvider }) => SceneController;
```

- 定義：`web/src/contracts/scene.ts`。**狀態：草案**，B 審查後由 A 定稿（Phase 1 啟動條件）。
- 資料流：store →（App 訂閱）→ `controller.update()`；`SceneEvent` →（App）→ `dispatch(Command)`。場景不 import store。
- 所有位置經 `render/renderSpace.ts` 轉換（floating origin），禁止把日心絕對座標寫入 Three.js。
- 過渡期宿主 props：`SceneViewProps { provider, jdTdb, focusId, scaleMode, onSelectBody? }`。
- 除錯：`window.__ASTRO_DEBUG__ = { frames, renderer, isWebGL2 }`（新核心需保留）。

### 5.1 UI 原型假設 → 正式介面對照（D 的 `INTEGRATION_HANDOFF.md`）

| D 原型假設 | 正式介面 | 備註 |
| --- | --- | --- |
| `selectBody(id)` | `dispatch({type:'select', bodyId})` | |
| `flyTo(id, {speed})` | `dispatch({type:'focus', bodyId})` + `SceneEvent.flight` | 飛行速度參數：Phase 1 由 B 提案、A 新增 Command |
| `setTimeRate(n)` | `dispatch({type:'setTimeRate', daysPerSecond})` | UI 的「N×」= `N / 86400` 天／秒 |
| `setPlaying(bool)` | `dispatch({type:'setPaused', paused: !bool})` | |
| `setDate(Date)` | `dispatch({type:'setTime', jdTdb: dateToJulianDateTdb(date)})` | 經 `core/time.ts` |
| `setScaleMode('display' \| 'physical')` | `setScale` 的 `'display' \| 'real'` | 名稱統一為 `real` |
| `setMode('space' \| 'surface')` | 尚無 | Phase 4 新增 Command |
| `onSelect(id)` | `SceneEvent.select` | |
| `onLoadState(state)` | `SceneEvent.loadState` | |
| `onCameraChange(...)` | 尚無 | 若座標讀數需要，Phase 1 由 B 提案 |
| `Body { nameZh, nameEn, type, radiusKm, distanceFromSunAU, source }` | `CelestialBody { name.zhTW, name.en, kind, meanRadiusKm }`；距離由星曆計算；`sources` 欄位 Phase 1 新增 | |
| AI `message { role, text, sources }` | `ChatResponse { reply, sources }` | 一律以純文字渲染 |
| AI `toolCall { name, args, status }` | `ChatResponse.commands[]`：UI 逐一 `parseCommand` → `dispatch` → 以 `SceneEvent.flight` 判定完成 | `succeeded` 只在場景回報 `arrived` 後顯示 |

## 6. REST API（JSON 一律 camelCase；後端啟動後 `http://127.0.0.1:8000/docs` 可互動測試）

| 方法 | 路徑 | 請求 | 回應 | 實作 | 狀態 |
| --- | --- | --- | --- | --- | --- |
| GET | `/api/health` | — | `{status:'ok', service, version, timeUtc}` | A | ✅ |
| GET | `/api/bodies` | — | `{bodies: CelestialBody[], source}` | C | Mock |
| GET | `/api/ephemeris` | `?body=earth&jdTdb=2451545` | `StateVector & {source}`；未知天體 404 | C | Mock（靜態 J2000） |
| GET | `/api/knowledge/search` | `?q=火星&k=3`（k ≤ 10） | `{query, passages: KnowledgePassage[], source}` | C | Mock（關鍵字） |
| POST | `/api/ai/chat` | `{message (1–2000 字), context?: {focusId?, jdTdb?}}` | `{reply, commands: Command[], sources: {title,url}[], engine}` | A | Mock（規則式） |

```ts
interface KnowledgePassage {
  id: string; bodyId: BodyId | null; title: string; text: string;
  sourceTitle: string; sourceUrl: string; score: number;
}
```

- 前端客戶端：`web/src/services/api.ts`（失敗回傳 `null`，呼叫端要能降級）。`postChat` 會用 `parseCommand` 過濾不合法指令。
- 錯誤：驗證失敗 422（FastAPI 預設格式）、找不到資源 404。

## 7. 後端擴充介面

| Protocol | 檔案 | 方法 | 實作 | 接點 |
| --- | --- | --- | --- | --- |
| `EphemerisProvider` | `astro/provider.py` | `list_bodies()`、`get_state()` | C | `get_provider()` |
| `KnowledgeBase` | `rag/knowledge.py` | `search(query, k) -> list[KnowledgePassage]` | C | `get_knowledge_base()` |
| `LlmClient` | `ai/llm.py` | `complete(system, messages) -> str` | A | `get_llm_client()`（目前 `None`＝只用規則式） |

## 8. 共用測試資料（`shared/fixtures/`）

| 檔案 | 結構 | 內容負責 |
| --- | --- | --- |
| `bodies.json` | `{_meta, bodies: CelestialBody & {mockOrbitalPeriodDays}[], statesJ2000: {bodyId, positionKm}[]}` | C（格式 A） |
| `knowledge.json` | `{_meta, passages: Omit<KnowledgePassage,'score'>[]}` | C |
| `agent_cases.json` | `{_meta, cases: {input, expected: Command[] \| null}[]}` | A |

修改欄位結構需經 A；新增資料列可直接在自己的 PR 中提交。

## 9. 版本與相容性

- 介面變更一律向後相容（新增選填欄位優先）；破壞性變更需在 Issue 中列出受影響模組，並在同一個 PR 內修正所有使用處。
- `test_contracts.py`（後端）與 `app.test.ts`（前端）以同一份 fixture 檢查兩邊格式一致，變更介面時必須保持通過。
