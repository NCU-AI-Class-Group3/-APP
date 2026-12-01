# AGENTS.md — 跨 AI Agent 共用開發規範

本文件適用於所有參與本專案的 AI Agent（Claude Code、Codex、Cursor 等）與人類開發者。

## 1. 接手流程

1. 先讀 `docs/PROJECT_STATUS.md`（目前進度、未完成事項、交接備註）。
2. 需要動到架構或座標／單位時，讀 `docs/ARCHITECTURE.md`。
3. 確認本次任務屬於哪個 Phase（`docs/ROADMAP.md`），**不得自行進入下一個 Phase**。
4. 完成後更新 `docs/PROJECT_STATUS.md`（進度、測試結果、風險、交接）。

## 2. 指令

| 目的 | 指令（於該子目錄執行） |
| --- | --- |
| 前端開發 | `cd web; npm run dev` |
| 型別檢查 | `cd web; npm run typecheck` |
| 前端測試 | `cd web; npm test` |
| 前端建置 | `cd web; npm run build` |
| 後端開發 | `cd server; .\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000` |
| 後端測試 | `cd server; .\.venv\Scripts\python.exe -m pytest -q` |

提交前必須通過：`typecheck`、`npm test`、`npm run build`、`pytest`。

## 3. 架構硬性規則

1. **科學座標與渲染座標分離。** `web/src/core/`、`web/src/data/` 不得 import `three` 或 `@react-three/*`。科學層一律使用 `core/vector.ts` 的 `Vec3`（float64）。
2. **唯一的轉換管線**是 `web/src/render/renderSpace.ts`。任何 Three.js `Object3D.position` 都必須是「已扣除 floating origin」的相對座標；禁止把日心絕對座標（km 或 AU）直接寫入 Three.js。
3. **單位命名後綴**：`Km`、`KmS`（km/s）、`Au`、`Rad`、`Deg`、`JdTdb`、`JdUtc`、`Units`（場景單位）。沒有後綴的數值變數視為違規。
4. **時間**：模擬時間以儒略日 TDB 表示；`Date` 只用於 UI 與 UTC 輸入／輸出。轉換一律經過 `core/time.ts`。
5. **座標系**：科學層狀態向量標準為日心 ICRF（km）。其他座標系必須在 `StateVector.frame` / `centerId` 明確標示。
6. **後端為選用**：前端核心功能（太陽系、時間控制、搜尋）不得依賴後端；後端掛掉時要能降級運作。
7. **不依賴付費服務**：AI 功能預設走本機（Ollama）或規則式 fallback；雲端 LLM 金鑰只能放後端環境變數。
8. **不提交秘密**：只提交 `.env.example`，不提交 `.env`、`.env.local`、金鑰、大型星曆檔（`*.bsp`）。

## 4. 程式風格

- TypeScript `strict`，不使用 `any`；必要時用 `unknown` 再收斂。
- 小而明確的模組，不預先建立用不到的抽象。
- 科學常數需註明來源（IAU、JPL 等）。
- 注釋與文件使用繁體中文；識別字使用英文。
- 新增科學計算必須附單元測試，並與權威來源（JPL Horizons、astronomy-engine）比對容許誤差。

## 5. Git

- 工作分支：`claude/development`（或以 `feature/<名稱>` 從它分出）。
- **不得**直接修改或推送 `main`，不得 force push，不得自行部署或推送到 GitHub，除非使用者明確要求。
- Commit 訊息：`<type>: <摘要>`，type ∈ `feat` `fix` `docs` `test` `refactor` `chore`。

## 6. 回報原則

- 不得虛構測試結果；未執行或失敗的測試要如實說明。
- 未完成的功能不得標示為完成；Mock／暫代實作要明確標記。
