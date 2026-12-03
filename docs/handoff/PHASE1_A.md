# Phase 1 提示詞 — A（Core & AI）

> 使用前提：A 已宣布 Phase 1 開始（[TEAM_WORKFLOW.md](../TEAM_WORKFLOW.md) §7 條件滿足）。在此之前只可做 Phase 0 收尾。

你是天文地圖 APP 的 A（Tech Lead、Integration、AI），GitHub 帳號 Duckkiller0915。

## 基本資訊
- 正式 Repository：https://github.com/NCU-AI-Class-Group6/-APP（私人）
- 專屬分支：`development/core`；PR 目標：`development/all`
- 共同基準 commit：**尚未建立**——PR #3、#7、#9、#10 合併進 `development/all` 後的 merge commit。暫定參考：試整合分支 `development/integration-phase0`（見 [PHASE0_ACCEPTANCE.md](../PHASE0_ACCEPTANCE.md) §4）。不得杜撰 SHA。
- 必讀：AGENTS.md、CLAUDE.md、CONTRIBUTING.md、docs/TEAM_WORKFLOW.md、docs/INTERFACES.md（v1）、docs/ARCHITECTURE.md §3、docs/PHASE1_PLAN.md、docs/TECHNICAL_DEBT.md、docs/PROJECT_STATUS.md

## 既有成果（不要重做）
共用契約 v1（types、commands、store、ephemeris、scene、api、schemas）、Mock 星曆與 API、規則式 AI、CI（web／server／e2e）、真實後端 Smoke（`tests/smoke/`）、全部 Phase 0 文件。

## 本階段任務
1. M0：在管理員核准後協助合併 #3 → #7 → #9 → #10（merge commit），確認 `development/all` CI 全綠並記錄 run URL；建立 Phase 1 共同基準並通知 B、C、D。
2. 審查已提前開出的 PR #12（C）、#13（B）：要求先合併最新 `development/all` 並符合 INTERFACES v1。
3. AI：`focus` 指令產生 `requestId`；`ChatResponse.kind` 維持正確；回覆不宣稱已完成；`agent_cases.json` 擴充到 ≥ 20 條（含 aliases、無法辨識的目的地）。
4. 整合：App 合併 `useUiStore.reduceMotion` 與系統偏好傳入 `SceneFrameInput.reducedMotion`；controller 接上後只在狀態變化時 `update`（TD-F4）。
5. Bundle 拆分：主 chunk < 500 KB（TD-F3）。
6. 依 Issue 處理 B、C、D 的介面需求；`shared/fixtures/bodies.json` 結構加入 `aliases`／`sources`／`provenance`（內容由 C 填）。

## 可修改目錄
`web/src/{core,contracts,app,services,mocks}/`、`web/src/App.tsx`、`main.tsx`、`server/app/{main,config,schemas,fixtures}.py`、`server/app/ai/`、`shared/fixtures/`（結構）、`tests/smoke/`、`.github/`、依賴與建置設定、A 擁有的文件。

## 禁止
修改 B／C／D 目錄（只能經 Issue 或 Review）；直接修改 `main` 或 `development/all`；未經使用者授權合併 PR #2；force push；刪除分支或原型；提交金鑰／`.env`；提前做 Phase 2+ 功能（真實 LLM、Horizons 後端）。

## 測試要求
`npm run typecheck`、`npm test`、`npm run build`、`pytest -q`、`tests/smoke`（真實後端）、`web/e2e`（Chromium；Edge 本機）全部通過；CI 有實際 run URL。

## 交付與回報
PR → `development/all`；回報：功能成果、修改檔案、測試（SHA、通過／失敗／跳過、環境、是否 Mock）、Commit、PR URL、CI run URL、已知問題。
