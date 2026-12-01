# D — 整合筆記：與 A/B/C 的介面落差

依 AGENTS.md，正式契約優先；以下皆**未擅自修改共用契約**，僅提出需求，建議由 A 建立 GitHub Issue（interface-change 範本）。

## 與 B（Scene API）

| 項目 | 現況（`SceneViewProps`） | UI 目前作法 | 需求 |
|---|---|---|---|
| selectBody | `onSelectBody(id)`（場景→UI）；UI→場景經 store `selectedId` | `dispatch select` | 已滿足 |
| flyTo | 無；只有 `focus`（瞬間切換焦點，CameraRig 重設相機） | focus-only Mock adapter，狀態 `mock-applied`（不顯示「已抵達」） | **A** 新增 `flyTo` Command；**B** 回報 started/arrived/cancelled/failed |
| setTimeRate／setDate／setScaleMode | 皆經 store（`setTimeRate`、`setTime`、`setScale`） | ✅ 已接 | — |
| setMode（太空／地表） | 無 | 地表分頁停用 | Phase 4：A 契約＋B 實作 |
| 相機追蹤／自由飛行／移動速度 | 無 | 未提供介面（不放假控制項） | B 定義；輸入元件已阻止按鍵冒泡，避免 WASD 衝突 |
| 場景載入／相機狀態／選取事件 | 只有 `onSelectBody` | 無座標顯示、無場景載入畫面 | A/B 契約：載入狀態、相機狀態事件 |
| reduced-motion | 無 | UI 偏好 `useUiStore.reduceMotion`（亦同步 `html[data-reduce-motion]`） | B 讀取後停用場景自動動畫 |

## 與 C（資料）

| 項目 | 現況 | 需求 |
|---|---|---|
| 天體 ID、名稱 | `BodyId`、`name.{en,zhTW}` ✅ | — |
| 別名 | 契約無 | 新增選填 `aliases` 供搜尋（目前僅比對中／英名與 id） |
| 科學資料／資料來源 | 僅物理常數；無 `sources`（A 在 Phase 1 規劃 `CelestialBody.sources`） | 提供後 InfoPanel 顯示來源連結 |
| 位置、資料時間 | `getState` ✅；UI 顯示「距太陽」「資料時間（模擬）」 | — |
| 精度／資料模式 | 契約無；UI 以 `provider.id` 以 `mock` 開頭判斷顯示「Mock 資料」 | 建議 `provider.mode: 'mock' | 'ephemeris' | 'horizons'` 與精度欄位 |
| 載入／空／錯誤 | `listBodies` 同步；錯誤＝擲出 | UI 已處理空清單與未知 id | 若改非同步需契約說明 |

## 與 A（AI 與契約）

- 目的地解析在後端 `RuleBasedAgent`：必須同時有「前往」關鍵字與天體名；沒有目的地時**不會**沿用 `context.focusId`（已確認原始碼）。UI 同樣不推測、不沿用選取。
- UI 對回應的處理：`postChat` 內 `parseCommand` 過濾 → `executor` 檢查天體存在 → 顯示 running／succeeded／failed。
- 目前 `ChatResponse` 無法區分「一般對話／科學資料回答／建議操作」；UI 暫以「回覆文字＋來源＋工具列」呈現。建議新增 `kind` 或 `suggestedCommands`（需 A）。
- Playwright：正式 repo 無 Playwright。為避免改動 `web/package.json`／lockfile，E2E 放在**獨立 package** `web/e2e/`（D 擁有目錄），CI 未接入。**建議 A 決定**：(1) 將 `@playwright/test`、`@axe-core/playwright` 加入 `web/package.json` 並在 CI 加 e2e job（ubuntu 需 `npx playwright install --with-deps chromium`）；或 (2) 維持獨立 package。
- RTL（React Testing Library）：TEST_PLAN 提到需 A 加入依賴；目前以 `react-dom` + `act` 的 Vitest 測試替代，不加依賴。

## 已知限制

- `ControlPanel` 覆蓋整個畫面；`App.tsx` 每幀 re-render 的問題由 A/B 處理（InfoPanel／TopBar 已降頻訂閱）。
- 手機抽屜開啟時會遮住場景下半部（預期設計）；關閉後場景可見比例已在 e2e 驗證。
- 螢幕閱讀器實際朗讀、Firefox/WebKit、實機觸控未驗證。
