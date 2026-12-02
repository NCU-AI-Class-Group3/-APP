# PR #9 審查指南（B）

PR：`development/3d` → `development/all`（Draft）。基準 `1398bd3`。範圍：只移植 Phase 0 成果＋審查準備；**無 Phase 1 功能**。
變更幾乎全在 `web/src/render/`（B 擁有）；唯一例外是 `docs/PROJECT_STATUS.md` 新增 §8（B 的段落）。**未改** `core/`、`contracts/`、`app/`、`mocks/`、`ephemeris/`、`ui/`、`App.tsx`、`package.json`、`.github/`、`renderSpace.ts`。

## 1. 變更統計（相對 `origin/development/all`，本機 `git diff --cached --numstat`；含本審查準備的 commit）
| 類別 | 檔案 | 新增 | 刪除 | 內容 |
|---|---|---|---|---|
| 正式執行程式碼（進 bundle） | 9 | 825 | 51 | `SceneCanvas.tsx`、`sceneInput.ts`、`sceneModel.ts`、`camera/*`、`pick.ts`、`inputGuards.ts`、`bodyAppearance.ts` |
| 研究用程式碼（**只有 `kepler.ts` 進 bundle**） | 4 | 226 | 0 | `ephemerisReference/{kepler,keplerProvider,errorMetrics,horizonsFixture}.ts` |
| 診斷用純函式（不進 bundle） | 1 | 14 | 0 | `lighting.ts` |
| 單元測試 | 9 | 888 | 0 | 見 §3 |
| 瀏覽器測試工具（不進 bundle） | 2 | 73 | 0 | `dev/harness.{html,tsx}` |
| Horizons Fixtures（不進 bundle） | 1 | 1,876 | 0 | `ephemerisReference/fixtures/horizons-heliocentric.json`（NASA/JPL Horizons DE441；純資料） |
| 科學研究資料與取得工具 | 3 | 275 | 0 | `data/jplTable1.json`（官方 Table 1，**會進 bundle**，約 4 KB）、`tools/fetch-*.mjs`（不進 bundle） |
| 歷史研究文件 | 13 | 602 | 0 | `docs/phase0-research/*`（原樣保存） |
| 整合文件 | 6 | 約 330 | 0 | `docs/{HANDOFF,MIGRATION_MAP,INTERFACE_PROPOSALS,NEAR_SURFACE_DIAGNOSIS,PR_REVIEW_GUIDE}.md`、`PROJECT_STATUS.md` §8 |
| **合計** | **約 48** | **約 5,100** | **51** | 其中 Fixture 1,876 行為純資料；文件約 930 行；**程式碼＋測試約 1,900 行** |

超過 CONTRIBUTING 建議的 500 行是因為包含不可刪的研究成果（fixture、歷史文件）；未為縮減行數刪除任何研究成果或改寫歷史。

## 2. 建議審查順序
1. **邊界與所有權（5 分鐘）**：`git diff --stat origin/development/all...origin/development/3d -- . ':!web/src/render'` 應只剩 `docs/PROJECT_STATUS.md`。
2. **`docs/INTERFACE_PROPOSALS.md`**（§1 與正式規範的衝突、§2 Scene API 檢查、§6 對 A 的 `SceneController` 草案意見）——需要 A 決定的都在這裡。
3. **`sceneModel.ts` → `camera/cameraController.ts` → `SceneCanvas.tsx`**：科學層（float64、無 React）到 R3F 薄層的資料流；重點看是否全部經 `renderSpace.toRenderPosition`、相機為 floating origin。
4. **`sceneInput.ts`＋`sceneInput.test.ts`**：事件生命週期（見 §4）。
5. **`pick.ts`、`inputGuards.ts`**：選取與鍵盤防護（含相機背後誤選的修正）。
6. **`docs/NEAR_SURFACE_DIAGNOSIS.md`＋`nearSurface.test.ts`＋`lighting.ts`**：黑畫面＝背光的證據。
7. **`bundleGuard.test.ts`**：production bundle 靜態防護。
8. **`ephemerisReference/`**（可略讀）：`kepler.ts`、`keplerProvider.ts`（契約相容的參考 Provider，**不接入 App**）、`astronomyEngine.test.ts`（正式引擎 vs Horizons 對照）、`kepler.test.ts`（原 PoC 回歸）。
9. **`docs/MIGRATION_MAP.md`、`HANDOFF.md`**：移植對照與測試對照。
10. 略過即可：`docs/phase0-research/*`（歷史）、`fixtures/*.json`（資料）、`data/jplTable1.json`（資料）。

## 3. 測試（本機，**不是 CI**）
| 項目 | 結果 |
|---|---|
| `npm run typecheck` | 0 錯誤 |
| `npm test` | 14 檔、133 項通過（基準 33＋B 100：原 PoC 46、Integration 新增 33、本輪新增 21＝`sceneInput` 13＋`bundleGuard` 3＋`nearSurface` 5） |
| `npm run build` | 成功 |
| 試合併（暫時 worktree，不在任何共用分支） | `development/core`＋`data`＋`ui` ＋ 本分支：無衝突；typecheck、測試、build 通過（見 HANDOFF §3） |
| 後端 pytest | 未執行（未改後端） |

## 4. 事件生命週期（`sceneInput.ts`；單元測試 13 項＋瀏覽器合成事件實測）
| 檢查項目 | 結果 |
|---|---|
| dispose 後所有監聽器移除（add／remove 對稱） | ✅ 測試 |
| Pointer capture 取得與釋放（pointerup、pointercancel、dispose 中拖曳） | ✅ 測試 |
| `pointercancel`／`lostpointercapture` 結束拖曳並抑制誤點選 | ✅ 測試＋瀏覽器 |
| 旋轉／平移狀態不卡住（buttons=0 時不再動） | ✅ 測試＋瀏覽器 |
| 視窗失焦（blur）、分頁隱藏（visibilitychange）清除 WASD | ✅ 測試＋瀏覽器（blur 後位移 0） |
| 輸入框聚焦時忽略按鍵，但 keyup 仍清除先前按住的鍵 | ✅ 測試 |
| React 元件卸載後不殘留（effect cleanup → `dispose()`） | ✅ 以 dispose 對稱測試保證；**未以真實 React 卸載整合測試**（jsdom 無 WebGL） |
| Resize 後選取座標正確（每次點擊讀取當下 rect） | ✅ 測試（寬高與位移改變後座標正確） |
| Strict Mode（掛載→卸載→再掛載）不重複建立監聽器 | ✅ 測試（只旋轉一次、F 只切換一次）；**未在真實 Strict Mode 的 React 樹中驗證**（`dev/harness.tsx` 使用 `StrictMode`，瀏覽器實測拖曳旋轉量精確等於預期 −0.5 rad、無重複） |

## 5. Production bundle（實測，`vite build` 後在 `dist/assets/*.js` 搜尋）
- **不在 bundle**：Horizons fixture（搜尋 `2415020`、`Barycenter`、`DE441`、`horizons-heliocentric`、`Center body name` 皆無）、`KeplerReferenceProvider`、`errorMetrics`、`dev/harness`、測試。
- **在 bundle**：官方 JPL Table 1 的數值（`38709927`、`1.00000261` 找得到）與 `kepler.ts` 的函式——因為軌道線需要八大行星的公轉週期（P = 365.25·a^1.5）。約 4 KB 原始大小；JS 總量 1,164.19 KB（gzip 321.78 KB），基準 1,167 KB（A 的 Phase 0 狀態）。
- `bundleGuard.test.ts` 以靜態 import 圖在 CI 中守住以上邊界（唯一允許的研究模組：`kepler.ts`＋`jplTable1.json`）。
- 若 A 認為 4 KB 也不要：C 的天體目錄提供 `orbitalPeriodDays` 後即可移除（INTERFACE_PROPOSALS §6.2-9）。
- 注意：`web/vite.config.ts` 的 `sourcemap: true` 是 A 的設定，與 B 無關。
