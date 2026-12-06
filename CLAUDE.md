# CLAUDE.md

@AGENTS.md

以上為所有 AI Agent 共用規範（必讀）。分工與目錄權限：@docs/TEAM_WORKFLOW.md；交接紀錄：@docs/HANDOVER_AB.md；分支流程：@CONTRIBUTING.md；介面：@docs/INTERFACES.md。以下僅列 Claude Code 專屬補充：

- 正式 Repository：`NCU-AI-Class-Group6/-APP`（`gh` 指令加 `-R NCU-AI-Class-Group6/-APP`）。
- 開工第一步：確認使用者代表 **C** 或 **D** 與目前 Phase，並用 `git branch --show-current` 確認在正確的工作分支（C：`development/data`／`feature/data-*`／`feature/backend-*`；D：`development/ui`／`development/core`／`feature/core-*`／`feature/ui-*`）。
- 編輯檔案前比對 TEAM_WORKFLOW 第 2 節的目錄權限；不屬於自己的檔案只能讀。
- 開發伺服器設定在 `.claude/launch.json`（`api`：FastAPI :8000、`web`：Vite :5173），可用預覽工具啟動並驗證 WebGL 畫面。
- 驗證 3D 場景時，可讀取 `window.__ASTRO_DEBUG__`（`frames`、`renderer`、`isWebGL2`）確認確實在繪製。
- 環境為 Windows + PowerShell 5.1：不可用 `&&`，請用 `;` 或 `if ($?) { ... }`。
- 使用 `gh` 建立 PR 時一律 `--base development/all`；C 的 Agent 不得執行 `gh pr merge`，D（管理員／整合）的 Agent 也只有在使用者明確指示該 PR 編號時才執行合併。
- 移植 Phase 0 原型時依 `docs/TEAM_WORKFLOW.md` §6，用 `git cherry-pick -x` 保留原作者。
- 每個 Phase 結束時更新 `docs/PROJECT_STATUS.md` 自己的段落，然後停止，等待使用者確認再進入下一階段。
