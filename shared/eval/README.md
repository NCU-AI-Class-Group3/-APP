# shared/eval — AI 問答評估集目錄

結構與介面由 **D** 管理，題庫資料內容由 **C** 維護（詳見 [docs/TEAM_WORKFLOW.md](../../docs/TEAM_WORKFLOW.md) 與 [docs/INTERFACES.md](../../docs/INTERFACES.md)）。

## `qa.jsonl` 格式

每行一筆 JSON，對應 `server/app/schemas.py` 的 `EvalQuestion` 與 `web/src/contracts/api.ts` 的 `EvalQuestion`：

| 欄位 | 型別 | 必填 | 說明 |
| --- | --- | --- | --- |
| `id` | `string` | ✅ | 題目識別碼（`^[a-z0-9][a-z0-9._-]*$`，≤ 64 字元） |
| `question` | `string` | ✅ | 提問文字 |
| `language` | `'zh-TW' \| 'en'` | ✅ | 問題語言 |
| `split` | `'dev' \| 'test'` | ✅ | 切分組別（調參僅限 `dev`，`test` 只報告一次） |
| `bodyId` | `string \| null` | ✅ | 主要天體 id，不特定天體為 `null` |
| `expectedFacts` | `string[]` | ✅ | 回答應包含之關鍵事實 |
| `acceptableSourceIds` | `string[]` | ✅ | 可接受的知識庫文件 id；無答案題為 `[]` |
| `answerable` | `boolean` | ✅ | 知識庫是否足以回答（`false` 時應回 `insufficient-evidence`） |
| `history` | `ChatTurn[]` | — | 選填；多輪追問的前導對話 |
| `trap` | `string` | — | 選填；陷阱題類型標記 |

- 保留 C 已鎖定的 `dev`／`test` 切分與雜湊，不任意改寫既有題目。
