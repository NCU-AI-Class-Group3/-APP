# D — 測試結果（Phase 0 Integration）

環境：Windows 11、Node 24.22.1、Playwright 1.65.1（Chromium、Microsoft Edge msedge channel，皆 headless、SwiftShader WebGL）。基準 `development/ui` = `1398bd3`。
**以下皆為本機實測；不等於 GitHub Actions CI。**

| 項目 | 指令 | 結果 |
|---|---|---|
| 型別檢查 | `cd web; npm run typecheck` | ✅ 0 錯誤 |
| Vitest | `cd web; npm test` | ✅ 9 檔、54 項（基準 33 + D 新增 21） |
| Production Build | `cd web; npm run build` | ✅ 成功（JS 1,181 KB／gzip 326 KB；A 已記錄超過 500 KB 為已知問題） |
| Playwright Chromium | `cd web/e2e; npx playwright test --project=chromium` | ✅ 43 通過／0 失敗／0 跳過 |
| Playwright Edge | `cd web/e2e; npx playwright test --project=edge` | ✅ 43 通過／0 失敗／0 跳過 |
| 後端 pytest | — | ⏭ 未執行（本次未改 server；本機未建立 venv） |
| GitHub Actions CI | — | 見 PR 頁面；本機結果不代表 CI |

## 分類

- **正式功能測試（真實 store／真實前端）**：列表選取、搜尋、時間列、尺度、日期、設定對話框、焦點、鍵盤、響應式、axe、XSS。
- **Mock 整合測試**：後端 `/api/health`、`/api/ai/chat` 以 Playwright route 模擬；星曆為 A 的 Mock 圓軌道；飛行為 focus-only Mock adapter（回報 `mock-applied`）。
- **安全回歸**：3 種 XSS payload × 搜尋／輸入／回覆／來源標題／`javascript:` 來源／指令 bodyId／engine；來源僅 http(s) 成為連結並加 `rel=noopener noreferrer`；掃描 `web/src/ui` 無 `dangerouslySetInnerHTML`／`innerHTML`／`eval`。全部通過，`window.__xss` 未被設定。
- **響應式**：1440×900、1024×768、768×1024、375×812、320×568（實際設定視窗並量測）——無水平溢出、關鍵控制項在視窗內、觸控目標 ≥ 44×44、場景可見比例 > 20%、抽屜可操作。
- **axe-core**（WCAG 2.0/2.1 A/AA）：初始／選取＋AI／搜尋展開／設定對話框 × 1440、375 → serious/critical 違規 0。

## 尚未驗證（如實列出）

- Firefox、WebKit/Safari：未安裝／未執行（headless WebGL 與瀏覽器二進位未準備）。
- 後端真實連線的 NL 端對端（AI 目的地解析）：e2e 以 route 模擬；解析邏輯由 A 的後端測試負責。
- 場景載入失敗畫面、相機座標顯示、拖曳誤判／pointercancel／縮放上限（需 B 的場景介面）。
- 場景動畫的 reduced-motion（僅 UI 層生效）。
- 螢幕閱讀器實際朗讀；axe 僅攔截 serious/critical；canvas 內容。
- 實體手機／平板觸控（視窗為模擬）。
- 真實 flyTo（契約尚無）。

截圖：`docs/ui/screenshots/`（桌面、平板、手機、手機抽屜、320px；以 Chromium SwiftShader 擷取，3D 畫面為 A/B 目前的測試場景）。

## 重現步驟（已於全新 clone `development/ui` @759f484 實測可重現）

環境：Node ≥ 20（實測 24）、Windows／PowerShell；Edge 測試需本機安裝 Microsoft Edge；Playwright 需下載 Chromium。後端不需啟動（E2E 以 route 模擬 `/api`）。

```powershell
cd web
npm ci
npm run typecheck
npm test                      # Vitest：54 項
npm run build

cd e2e
npm ci                        # 獨立 package，不影響 web/package.json
npx playwright install chromium
npx playwright test --project=chromium   # 43 項（含 axe、XSS、五種視窗）
npx playwright test --project=edge       # 43 項，需已安裝 Edge
```

`playwright.config.mjs` 會自動以 `npm run dev` 啟動 `web/`（port 5173，已被占用時會沿用現有伺服器，請確認它是目前分支）。
