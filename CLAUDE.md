# CLAUDE.md

@AGENTS.md

以上為所有 AI Agent 共用規範（必讀）。以下僅列 Claude Code 專屬補充：

- 開發伺服器設定在 `.claude/launch.json`（`api`：FastAPI :8000、`web`：Vite :5173），可用預覽工具啟動並驗證 WebGL 畫面。
- 驗證 3D 場景時，可讀取 `window.__ASTRO_DEBUG__`（`frames`、`renderer`、`isWebGL2`）確認確實在繪製。
- 環境為 Windows + PowerShell 5.1：不可用 `&&`，請用 `;` 或 `if ($?) { ... }`。
- 每個 Phase 結束時更新 `docs/PROJECT_STATUS.md`，然後停止，等待使用者確認再進入下一階段。
