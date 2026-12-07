# AGENTS.md — 跨 AI Agent 共用開發規範

本文件適用於所有參與本專案的 AI Agent（Claude Code、Codex、Cursor 等）與人類開發者。

**正式 Repository**：<https://github.com/NCU-AI-Class-Group6/-APP>。所有程式碼只提交到這裡；`Midterm-Thematic-Proposal` 不放程式碼。
本專案原由四人（A/B/C/D）平行開發，現由 **C／D 雙人**接手推進（A/B 既有成果與 Git 歷史完整保留，交接見 [docs/HANDOVER_AB.md](docs/HANDOVER_AB.md)）。分工與目錄權限見 [docs/TEAM_WORKFLOW.md](docs/TEAM_WORKFLOW.md)，介面見 [docs/INTERFACES.md](docs/INTERFACES.md)，分支與 PR 流程見 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 1. 接手流程

1. 確認你代表哪位成員（**C** 或 **D**）、目前 Phase、分支名稱；不清楚就先問使用者。
2. 依序閱讀：本文件 → `docs/TEAM_WORKFLOW.md` → `CONTRIBUTING.md` → `docs/INTERFACES.md` → `docs/HANDOVER_AB.md` → `docs/PROJECT_STATUS.md`；座標／單位相關必讀 `docs/ARCHITECTURE.md` 第 3 節；需求見 `docs/PRD.md`、`docs/GDD.md`。
3. 切換到自己的工作分支（`development/data`、`feature/backend-*`、`feature/data-*` 或 `development/ui`、`development/core`、`feature/core-*`、`feature/ui-*`）並合併最新的 `origin/development/all`（見 CONTRIBUTING §3）。
4. **只修改自己擁有的目錄**；需要改共用契約（`schemas.py`、`web/src/contracts/`）、前端依賴或 `shared/` 結構時，寫 GitHub Issue 給 **D**；新增後端依賴（`server/requirements*.txt`）由 **C** 維護並須經 **D** 審查。
5. 只執行目前指定的 Phase。
6. 完成後：實際執行測試 → commit → push 自己的分支 → 建立目標為 `development/all` 的 PR → 更新 `docs/PROJECT_STATUS.md` 中自己的段落。

## 2. 指令

| 目的 | 指令（於該子目錄執行） |
| --- | --- |
| 前端開發 | `cd web; npm run dev` |
| 型別檢查 | `cd web; npm run typecheck` |
| 前端測試 | `cd web; npm test` |
| 前端建置 | `cd web; npm run build` |
| 後端開發 | `cd server; .\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000` |
| 後端測試 | `cd server; .\.venv\Scripts\python.exe -m pytest -q` |

PR 前必須通過：`typecheck`、`npm test`、`npm run build`、`pytest`。

## 3. 架構硬性規則

1. **科學運算、3D 渲染、UI 三者分離。** 3D 核心為不依賴 React 的 `SceneController`（見 INTERFACES §5），不得 import store 或 UI 元件。
2. **科學座標與渲染座標分離。** `web/src/core/`、`web/src/contracts/`、`web/src/ephemeris/`、`web/src/mocks/` 不得 import `three` 或 `@react-three/*`。科學層一律使用 `core/vector.ts` 的 `Vec3`（float64）。
3. **唯一的轉換管線**是 `web/src/render/renderSpace.ts`。任何 Three.js `Object3D.position` 都必須是「已扣除 floating origin」的相對座標；禁止把日心絕對座標（km 或 AU）直接寫入 Three.js。
4. **單位命名後綴**：`Km`、`KmS`（km/s）、`Au`、`Rad`、`Deg`、`JdTdb`、`JdUtc`、`Units`（場景單位）。沒有後綴的物理量變數視為違規。
5. **時間**：模擬時間以儒略日 TDB 表示；`Date` 只用於 UI 與 UTC 輸入／輸出。轉換一律經過 `core/time.ts`。
6. **座標系**：科學層狀態向量標準為日心 ICRF（km）。其他座標系必須在 `StateVector.frame` / `centerId` 明確標示。
7. **模組只透過 `web/src/contracts/` 與 `server/app/schemas.py` 溝通**；狀態變更只能 `dispatch(Command)`。
8. **後端為選用**：前端核心功能不得依賴後端；後端掛掉時要能降級運作。
9. **不依賴付費服務與外部金鑰**：雲端 AI 預設關閉（`ASTRO_AI_CLOUD_ENABLED=false`），Neon 維持選用；AI 功能在沒有付費額度時仍須可用（Gemini 免費額度 → 本機 Ollama → 規則式 fallback）；雲端 LLM 金鑰只能放後端環境變數；CI 不依賴任何 API Key、外部模型或 Neon（模型檔不進 Git）。
10. **不提交秘密**：只提交 `.env.example`，不提交 `.env`、`.env.local`、金鑰、憑證、模型權重或大型星曆檔（`*.bsp`）。

## 4. 程式風格

- TypeScript `strict`，不使用 `any`；必要時用 `unknown` 再收斂（參考 `parseCommand`）。
- 後端 JSON 一律 camelCase（Pydantic alias），前後端型別需同步。
- 小而明確的模組，不預先建立用不到的抽象。
- 科學常數需註明來源（IAU、JPL 等）。
- 注釋與文件使用繁體中文；識別字使用英文。
- 新增科學計算必須附單元測試，並與權威來源（JPL Horizons、astronomy-engine）比對容許誤差。

## 5. Git

- 分支：`main`（穩定）← `development/all`（整合）← `development/{data,ui,core}`（C：`development/data`／`feature/{data,backend}-*`；D：`development/ui`／`development/core`／`feature/{ui,core}-*`）；`development/3d` 為歷史保留分支。
- **不得**直接修改或 push `main`、`development/all`；不得自行合併 PR（需另一位成員審查並經管理員核准，使用 merge commit）；不得 force push；不得刪除歷史分支。
- 模組分支的 PR 目標一律 `development/all`；只有 `development/all` 可以開 PR 到 `main`。
- Commit 訊息：`<type>(<scope>): <摘要>`，詳見 CONTRIBUTING §6。

## 6. 回報原則

- 不得虛構測試結果；未執行或失敗的測試要如實說明。
- 未完成的功能不得標示為完成；Mock／暫代實作要明確標記。
- 完成後回報：功能成果、修改檔案、測試結果、Commit Hash、PR 網址、已知問題。
