# B Phase 0 Integration 交接（development/3d）

基準：`1398bd3`（development/all＝development/3d＝development/ui＝development/data，2026-12-01 `git ls-remote` 確認；`development/core` 另有 `daf4805`，僅改 PROJECT_STATUS，未合併進 B 的分支）。
範圍：只移植 Phase 0 既有成果，**未開始 Phase 1**。結果標記：【實測】【僅規劃】【未驗證】【受阻】。

## 1. 架構（科學運算與渲染分離）
```
core/（A，float64 Vec3）  ephemeris/（C）/ mocks/（A）─→ EphemerisProvider（契約）
        │                                             │ getState(jdTdb) 日心 ICRF km
        ▼                                             ▼
render/sceneModel.ts ── allWorldPositions ── renderSpace.sceneWorldPosition（A 的轉換管線，未修改）
render/camera/*  ── CameraController（orbit／free，float64，無 React）
render/pick.ts   ── 螢幕空間選取（純函式）        render/inputGuards.ts ── 鍵盤防護（純函式）
        ▼
render/SceneCanvas.tsx（R3F 薄層）：每幀 float64 算相機 → toRenderPosition(world, 相機位置) → 才寫入 Three.js（float32）
```
- 科學運算（座標、相機、選取、軌道取樣、誤差指標）**全在與 React／Three.js 無關的 TypeScript 模組**，有單元測試；React 元件只做 R3F 整合與輸入綁定。
- 未改動：`renderSpace.ts`、`core/`、`contracts/`、`app/`、`mocks/`、`ephemeris/`、`ui/`、`App.tsx`、`package.json`、`.github/`。
- 已修改 B 自己的 `SceneCanvas.tsx`（`SceneViewProps` 介面不變）。

## 2. 已完成移植（功能對照見 MIGRATION_MAP.md）
| 功能 | 狀態 | 驗證 |
|---|---|---|
| 科學↔渲染座標、camera-relative、Floating Origin | ✅（走 A 的 `renderSpace.ts`） | 單元測試【實測】；瀏覽器：真實尺度 30 AU 外近距離相對座標正常【實測】 |
| 太陽與行星渲染、自轉、程序貼圖 | ✅ | 官方 Mock provider（太陽、地球、月球、火星）與 KeplerReferenceProvider（太陽＋八大行星）皆渲染【實測，截圖】；自轉為程式邏輯，**未以逐幀影像驗證**【未驗證】 |
| 軌道線 | ✅（有軌道週期者：八大行星；官方 Mock 只有地球、火星 2 條） | `orbitLineCount` 2／8【實測】；截圖可見 |
| 相機旋轉／縮放／平移 | ✅ | 合成事件：拖曳旋轉 Δyaw −0.49、Δpitch +0.22；右鍵平移偏移 (−0.93, 1.43, 1.09)；滾輪 8.94→5.42【實測，合成事件】 |
| 相機追蹤、FlyTo | ✅ | D 面板選火星：距離 17.62→7.14（=4×展示半徑 1.78），追蹤焦點【實測】 |
| 自由飛行（WASD／QE／Shift、速度隨距離縮放） | ✅ | F 切換、W 沿視線、D 右、E 上；輸入框聚焦時不動【實測，合成事件】 |
| 天體選取 | ✅ | 焦點置中點擊選中該天體、點空白為 null；真實／展示尺度共 7 組皆正確【實測】。曾發現並修正「相機背後天體被誤選」的 bug（見 pick.ts） |
| 時間控制 | ✅（由 A 的 store＋D 的面板驅動，場景反應 `jdTdb`） | 30 天/秒：1.2 s 內由 2026-12-01 前進到 2027-01-06【實測】 |
| 真實／展示比例切換 | ✅ | 面板切換；真實尺度火星對焦距離 13.56（=4×3.39）【實測】 |
| 鍵盤時間快捷鍵、場景內 `setDate` | ⏸ 未移植 | 場景不可 dispatch（契約），見 INTERFACE_PROPOSALS §2 |
| 選取高亮、移動速度控制、場景狀態回報 | ⏸／❌ | 契約沒有對應欄位，見 INTERFACE_PROPOSALS §2 |
| 地表模式、LOD、衛星系統、碰撞偵測 | 不在本次範圍（Phase 1+） | — |

## 3. 測試與建置（本機，2026-12-01；**不是 CI**）
| 項目 | 指令 | 結果 |
|---|---|---|
| 型別檢查 | `cd web; npm run typecheck` | ✅ 0 錯誤【實測】 |
| 前端測試 | `cd web; npm test` | ✅ 14 檔、133 項（基準 33＋B 100）【實測】 |
| Production Build | `cd web; npm run build` | ✅；JS 1,164.2 KB（gzip 321.8 KB），與基準 1,167 KB 相當【實測】；bundle 內容檢查見 PR_REVIEW_GUIDE §5 |
| 後端 pytest | — | **未執行**（B 沒有改後端；本機無 Python 環境）【未驗證】 |
| GitHub Actions | — | 見 PR 狀態；本機結果不代表 CI 通過 |

瀏覽器驗證環境：Claude 桌面 App 內嵌瀏覽器、1920×1080（canvas 2400×1350，DPR 1.25）、Intel 內顯（ANGLE D3D11）、WebGL 2、120 Hz 螢幕；後端未啟動（`/api/health` 502，前端依規範降級）。
幀時間（harness，Kepler provider，開發模式）：展示尺度總覽 avg 8.35 ms／119.8 FPS／p99 11.7 ms／max 19.8 ms；真實尺度地球 avg 8.35 ms／p99 11.0 ms／max 18.5 ms；真實尺度木星 p99 8.8 ms。**幀時間被 120 Hz 垂直同步鎖定，不代表 GPU 負載或可達最高 FPS**；開發模式 JS heap 約 60–72 MB（含 React 開發版，未做洩漏長測）。
【未驗證】：RTX 4050 級目標硬體、低階筆電、其他瀏覽器、觸控、真人實體操作手感、`dispose` 後記憶體回收、自轉影像。

## 4. 已知問題
1. 官方 App 的場景資料目前只有 4 個天體（A 的 Mock）；八大行星的瀏覽器驗證是用 `dev/harness.html`＋KeplerReferenceProvider 完成，**未接入 App**。
2. `THREE.Clock` 棄用警告（R3F 內部，A 已記錄）；開發時 `/api/*` 502（後端未啟動，預期）。
3. 軌道線每幀以 float64 重算 8×193 頂點並配置暫時物件；效能優化留待 Phase 5。
4. 外行星精度與原點、地月質心、時間系統、資料來源紀錄：見 INTERFACE_PROPOSALS §4。
5. `D:\approx_pos_raw.html`、`D:\scratch_out.txt` 為 B 的暫存檔（公開資料，無敏感內容），系統不允許 agent 刪除，請手動刪除。

## 5. 如何執行
```powershell
cd web; npm ci
npm run dev                      # http://localhost:5173（A 的 App；後端為選用）
# B 的獨立測試畫面（八大行星＋Kepler 參考 Provider；window.__HARNESS__ 可切換焦點／尺度／倍率）：
#   http://localhost:5173/src/render/dev/harness.html
npm run typecheck; npm test; npm run build
node src/render/ephemerisReference/tools/fetch-jpl-table1.mjs   # 重新抓官方 Table 1（需網路）
node src/render/ephemerisReference/tools/fetch-horizons.mjs     # 重新抓 Horizons fixture（需網路）
```

## 6. Review 準備補充（2026-12-01）
- 近地表黑畫面：**已確認為背光效果**（單元測試＋瀏覽器配對實驗），見 NEAR_SURFACE_DIAGNOSIS.md。
- 相機輸入生命週期抽成 sceneInput.ts（與 React 無關），13 項回歸測試；見 PR_REVIEW_GUIDE §4。
- Production bundle 靜態防護 undleGuard.test.ts；審查順序與變更分類見 PR_REVIEW_GUIDE.md。
- 試合併 core＋data＋ui＋本分支（暫時 worktree）：無衝突、typecheck 通過、測試全過、build 成功。
- 對 A 的 SceneController 草案的意見與待確認項目：INTERFACE_PROPOSALS §6。
