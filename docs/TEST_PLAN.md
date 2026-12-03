# TEST_PLAN — 測試計畫

## 1. 測試層級與工具

| 層級 | 工具 | 位置 | 誰寫 | 何時執行 |
| --- | --- | --- | --- | --- |
| 前端單元測試 | Vitest + jsdom | `web/src/**/*.test.ts(x)`，與被測檔案同目錄 | 各模組擁有者 | 本機每次提交前、CI |
| 型別檢查 | TypeScript（strict） | `npm run typecheck` | 全員 | 同上 |
| 建置 | Vite | `npm run build` | 全員 | 同上 |
| 後端單元／API 測試 | pytest + FastAPI TestClient | `server/tests/test_<模組>.py` | 各模組擁有者 | 同上 |
| 契約測試 | pytest、Vitest 共用 `shared/fixtures/` | `server/tests/test_contracts.py`、`web/src/app/app.test.ts` | A | 同上 |
| 科學正確性 | Vitest／pytest，與權威來源比對 | 各模組測試檔 | C（星曆）、A（core） | 同上 |
| WebGL 煙霧測試 | 瀏覽器 + `window.__ASTRO_DEBUG__` | 手動或預覽工具 | B | 每個 PR（手動） |
| E2E | Playwright（Phase 1 由 D 建立） | `web/e2e/` | D | Phase 1 起於 CI |
| 效能 | 瀏覽器 Performance 面板、`__ASTRO_DEBUG__` 幀數 | 手動紀錄於 PROJECT_STATUS | B | 每個 Phase 結束 |
| AI 品質 | `agent_cases.json`（指令）、問答測試集（Phase 2A；真實 LLM 評估標記 `llm_eval`，不在一般 CI） | `server/tests/` | A | 同上 |

## 2. 每個 PR 必須通過（CI 自動執行）

```powershell
cd web; npm ci; npm run typecheck; npm test; npm run build
cd ..\server; .\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt; .\.venv\Scripts\python.exe -m pytest -q
```

CI：`.github/workflows/ci.yml`（Node 24、Python 3.13，ubuntu-latest）。PR 描述必須貼上實際測試結果（見 PR 範本）。

## 3. 目前測試清單（Phase 0）

| 檔案 | 項數 | 涵蓋 |
| --- | --- | --- |
| `web/src/core/core.test.ts` | 11 | IAU 常數、閏秒、J2000 曆元、JD 往返、TDB→UTC、座標旋轉 |
| `web/src/mocks/mockBodies.test.ts` | 3 | fixture 完整性、距離合理性、與 astronomy-engine 比對 < 1 km |
| `web/src/mocks/mockEphemeris.test.ts` | 5 | Mock 圓軌道：J2000 一致、週期回歸、半徑守恆 |
| `web/src/render/render.test.ts` | 8 | float32 精度流失示範、floating origin、尺度模式、軸向、WebGL 偵測 |
| `web/src/app/app.test.ts` | 6 | `parseCommand`（含共用 fixture）、store dispatch／tick／暫停 |
| `server/tests/test_health.py` | 2 | health、CORS |
| `server/tests/test_contracts.py` | 14 | bodies／ephemeris／knowledge／chat 格式、8 個 AI 指令案例、輸入驗證 |

## 4. 各模組驗收測試（Phase 1 起）

| 模組 | 必要測試 | 通過標準 |
| --- | --- | --- |
| C 星曆 | 8 大行星 × 3 時間點與 Horizons 比對 | 角度差 < 0.01° |
| C 資料 | 目錄驗證（必填、範圍、一致性） | 0 錯誤 |
| C RAG | 30 題檢索測試集 | 前 3 名含正確段落 ≥ 80% |
| B 渲染 | `renderSpace` 單元測試；WebGL 煙霧測試 | 每個天體可聚焦、無 NaN 位置；60 FPS |
| B 鏡頭 | 飛行補間單元測試（起訖、時長） | 誤差 < 1e-6 場景單位 |
| D UI | 元件測試（React Testing Library，需 A 加入依賴）＋ E2E：搜尋→聚焦→資訊面板→時間控制 | 主要流程全綠 |
| A AI | `agent_cases.json` ≥ 20 條；問答測試集 30 題 | 指令 ≥ 85%；問答附正確來源 ≥ 80% |
| A 整合 | 契約測試、後端離線時前端降級 | 全綠 |

## 5. 科學正確性容許誤差

| 項目 | 容許誤差 | 參考 |
| --- | --- | --- |
| 行星日心方向（astronomy-engine） | 0.01° | JPL Horizons |
| 月球地心距離 | 50 km | JPL Horizons |
| 時間轉換 UTC↔TDB | 1 ms | IERS 閏秒表 |
| Floating origin 近焦點精度 | 1 mm | `render.test.ts` |

## 6. 缺陷處理

- 測試失敗不得以 `skip` 或放寬誤差繞過，除非 PR 中說明理由並經 A 同意。
- Bug 以 GitHub Issue 回報，標籤：`bug` + 模組（`core`／`3d`／`data`／`ui`）。
- 回報時附重現步驟、瀏覽器與 GPU、主控台錯誤。

## 7. 共同測試分層（Phase 0 定案）

| 層 | 內容 | 工具／位置 | 負責 | CI |
| --- | --- | --- | --- | --- |
| L1 前端單元 | typecheck、store、Command、搜尋、時間、SceneInput、UI 邏輯、契約 | Vitest（`web/src/**/*.test.ts(x)`） | 各模組 | `web` job |
| L2 後端 | REST、Schema、AI Agent、Command 驗證、錯誤處理 | pytest（`server/tests/`） | A、C | `server` job |
| L3 科學驗證 | B 的 Kepler／astronomy-engine／Horizons fixture（Vitest）；C 的 76 項研究測試 | Vitest；`prototypes/data-p0`（獨立 venv、研究依賴隔離） | B、C | L3-B 在 `web` job；L3-C 本機執行（依賴不進正式後端） |
| L4 Mock E2E | 搜尋、選取、時間、AI Mock、Command、XSS、響應式、axe | Playwright `web/e2e/`（`page.route` 模擬後端） | D | `e2e` job（Chromium）；Edge 本機 |
| L5 真實後端 Smoke | 真實 FastAPI + Vite，不攔截 `/api`；bodies／ephemeris／錯誤碼／搜尋選取／AI 指令與來源 | Playwright `tests/smoke/` | A | `e2e` job |
| L6 無障礙與瀏覽器 | axe、鍵盤、焦點、五種視窗 | `web/e2e/` | D | `e2e` job（Chromium） |
| L7 Production Build | `npm run build`、lockfile、bundle 大小、`dist/.vite/license.md` | Vite | A | `web` job |

注意：

- 各套測試可能重疊，**不可直接加總**。Chromium 與 Edge 的 43 項是同一批測試在兩個瀏覽器執行，不是 86 個不同功能。
- L5 使用規則式 Mock AI（`engine: mock-rules`）：通過只代表 HTTP 連線、格式與 Command 驗證正確，**不代表真實 LLM 推論已驗證**。
- 執行：

```powershell
cd web\e2e; npm ci; npx playwright install chromium; npx playwright test            # L4／L6（Chromium＋Edge）
cd ..\..\tests\smoke; npm ci; npx playwright test                                   # L5（需先建立 server\.venv）
```

Phase 0 驗收的實際執行結果見 [PHASE0_ACCEPTANCE.md](PHASE0_ACCEPTANCE.md) §5。

## 8. Phase 2 AI 契約測試（M0 v2.1）

不需要 API Key、網路或模型；CI 一律使用 RuleBasedAgent。

| 檔案 | 涵蓋 |
| --- | --- |
| `server/tests/test_phase2_contracts.py` | 32 KiB 實際本體上限（chunked、無／不實 Content-Length、邊界值、非 AI 路徑）；字數＝code point（ASCII、中文、emoji、擴充漢字、控制字元、JSON 跳脫，恰好 2000／2001；歷史 8000／8001）；孤立 surrogate 一律 422 不 500（message、requestId、history、context）；控制字元字數合法但位元組 413；非正常回答與非 action 不帶指令、`insufficient-evidence` 無來源、端點收到越權 Agent 輸出仍 200；`FallbackReason`＝停用原因 ∪ `LlmErrorCode`；`LlmErrorCode→ChatErrorCode` 映射完整且不外洩例外訊息；Python↔TypeScript 列舉與限制一致；`test_backend_catalog_matches_frontend_catalog` 為 strict xfail（C 修正目錄後移除） |
| `web/src/app/sceneContext.test.ts` | `codePointLength`、`toWellFormed`、`trimHistory`（整則保留、以 user 開頭、code point 截斷不拆 surrogate pair）、`prepareChatRequest`（各類字元的 2000／2001 邊界且不截斷本次輸入、空白輸入、孤立 surrogate 取代、28 KiB 預算先丟最舊歷史、結果符合全部契約上限、無法縮減時 `request-too-large`、預算不得超過 32 KiB） |
| `web/src/services/api.test.ts` | `postChat` 對非正常回答／帶 `error` 的回應丟棄全部指令；`answered` 與 v1 回應仍保留經 `parseCommand` 驗證的指令 |
