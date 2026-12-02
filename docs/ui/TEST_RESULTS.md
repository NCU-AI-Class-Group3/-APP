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


---

# Phase 1（`feature/ui-p1-solar-system`）測試結果

環境同上（Windows、Node 24、Playwright 1.65.1、Chromium／Edge headless）。**本機結果，不等於 GitHub Actions。**

| 環境 | typecheck | Vitest | build | Playwright Chromium | Playwright Edge |
| --- | --- | --- | --- | --- | --- |
| **本分支單獨**（development/ui + A 的 development/core 契約；Mock 星曆、場景未接線） | ✅ | ✅ 85 項 | ✅ | 44 通過／0 失敗／**17 skip** | 44 通過／0 失敗／**17 skip** |
| **暫時整合樹**（再加 B 的 PR #13、C 的 PR #12，並套用 `A_WIRING.md` 的 App 接線） | ⚠ 4 個錯誤，全在 B 的 `render/`（見 A_WIRING #1）；`App.tsx` 與 `ui/` 無錯誤 | ✅ 245 項（全模組） | — | **61／61 通過** | **61／61 通過** |

- 17 個 skip 是 Phase 1 的「正式星曆＋正式場景」測試；未整合時以明確原因 skip（需要 C 的 provider、A 的接線與 B 的 controller），**不是通過**。
- Firefox：已加入 `--project=firefox`，但本機 Firefox 159 無法啟動（`spawn UNKNOWN`），**未驗證**。WebKit 未安裝。
- 整合樹的 61 項 = Phase 0 的 43 項（全部保留；與 Mock／接線相關者依模式分支斷言）＋ Phase 1 的 18 項。

## Phase 1 新增的實測內容（整合樹）
正式提供者顯示 10 個天體與 Astronomy Engine 徽章（無「Mock 星曆」）；中文／英文搜尋；資訊面板（半徑、推導質量、自轉、公轉、即時距離、來源、精度或「暫無資料」）；日期變更後距離改變；2300、1700 年超出驗證範圍警告與恢復；時間倍率與暫停；FlyTo 的 started→arrived；連續目的地不誤判；縮放取消飛行並顯示原因；AI「帶我去火星」抵達前不顯示已抵達；減少動態效果；相機模式、速度、重設、軌道線、標籤；尺度切換；點選場景更新資訊；axe（1440、375）serious/critical = 0。

## Vitest 新增（本分支，85 項中的 Phase 1 部分）
`flightTracker`（取代、遲到事件、flightId 退回、reason、逾時）、`flightAdapter`（Mock／真實事件／逾時／取消／失敗）、`phase1.test.tsx`（10 個天體、徽章由 provider 決定、欄位與缺值、來源連結過濾、別名搜尋、超出範圍與 NaN 時間、provider 擲錯隔離、相機指令、飛行事件、AI 類型與建議操作）。

## 尚未驗證
FlyTo 的 `failed`（B 目前沒有可穩定觸發的情境，僅 Vitest 驗證）；相機高度（B 未發出事件）；Firefox／WebKit／實機觸控／螢幕閱讀器；真實後端 AI（e2e 以 route 模擬）；CI。


---

# Phase 1 最終（PR #14 更新；對照 A 的 PR #15）

| 環境 | typecheck | Vitest | build | Chromium | Edge |
| --- | --- | --- | --- | --- | --- |
| 本分支（已合併最新 `development/all`，Mock 星曆、未接線） | ✅ | ✅ 186 項 | ✅ | 45 通過／17 skip／0 失敗（見下） | 同左 |
| 暫時 worktree：本分支 + `feature/core-p1-integration`（#15），`App.tsx` 依 #16 改 `scene={hub}` 並移除 `flight`／`toFlightResult` | ✅ 0 錯誤 | ✅ 266 項 | — | **62／62** | **62／62** |

- 62 項 = Phase 0 的 43 項（含取代 E03／E10／E10b／E11b 的版本）＋ Phase 1 的 19 項（含 `timeLimit` 邊界與相機高度）。全部 serious/critical axe = 0、XSS 回歸通過。
- Firefox：**無法在本機啟動**。`firefox.exe` 回報 Windows「並排組態不正確」（SxS）而無法執行，判斷為缺少 Visual C++ 執行階段，屬環境問題而非程式問題；安裝 VC++ Redistributable 後可用 `npm run test:firefox` 執行。本輪未取得 Firefox 結果。WebKit 未安裝。
- 未驗證：真實後端的 `tests/smoke`（A 的 CI 執行）、實機觸控、螢幕閱讀器、CI（見 PR）。
