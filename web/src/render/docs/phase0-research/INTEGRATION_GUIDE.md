# INTEGRATION_GUIDE — B 3D 模組整合指南（提案）

> **建議稿，待 A 確認。** 在 A 建立 `development/all` 與共同框架前，B 不修改正式 Repository。

## 1. 現況
- 共同 Repo（最後 fetch 時）只有 `main`、`feature/ui-p0`；沒有 `development/all`、`development/3d`、AGENTS.md、CLAUDE.md、ARCHITECTURE.md、TEAM_WORKFLOW.md、PROJECT_STATUS.md、package.json。
- B 成果在 Repo 之外：`D:\B-phase0-research`（本機 Git，Commit `7e66442`、`cb34fd8` 之後另有新 Commit，見回報）。

## 2. 程式碼結構（移植目標）
PoC 模組皆為**無框架 ES Module**，除 `main.js` 外不依賴 DOM/Three.js，可直接移植：
| 檔案 | 職責 | 依賴 |
|---|---|---|
| `scale.js` | AU/km/渲染單位、展示壓縮 | 無 |
| `floatingOrigin.js` | 相機相對座標 | 無 |
| `kepler.js` | Kepler 位置、軌道取樣（含 JPL 世紀速率） | 無 |
| `orbitCamera.js` / `flyCamera.js` | 相機數學 | 無 |
| `pick.js` | 螢幕空間選取 | 無 |
| `bodies.js` | Mock 天體清單 | 無 |
| `main.js` | Three.js 場景、輸入、`sceneApi` | three |
移植時：`main.js` 重構為 `SceneController` 類別（見 SCENE_API_SPEC.md），其餘模組原樣放入 B 負責目錄（建議 `frontend/src/3d/`，以 A 決定為準）。

## 3. 依賴（需 A 統一加入）
| 套件 | PoC 版本 | 授權 | 用途 |
|---|---|---|---|
| three | 0.187.0 | MIT | 渲染 |
| vite | 8.4.0 | MIT | 開發／建置（若 A 用其他 bundler 則不需要） |
| vitest | 5.1.2 | MIT | 單元測試（A 若用 Jest 需改寫語法，測試皆為純函式） |
Node 26.14 / npm 11.21 為 B 環境；A 應在 repo 指定 Node 版本（`.nvmrc` / `engines`）。

## 4. 與各模組整合
**A（架構／後端／AI）**
- 決定：前端框架、渲染引擎（B 建議 Three.js）、型別語言（TS/JS）、目錄、依賴與 Node 版本。
- 確認：SCENE_API_SPEC.md 的座標系（黃道 J2000）、單位、事件命名、錯誤回傳風格。
- AI 工具對應（Phase 3）：`navigate_to`→`navigateTo`、`focus_on`→`flyTo`、`show_orbit/hide_orbit`→`showOrbit/hideOrbit`、`enter_orbit`→`setCameraMode`+`flyTo`。實際名稱以 A 的規格為準。
- 3D 場景 `dispose()` 必須在頁面卸載／HMR 時由框架呼叫。

**C（天文資料）**
- 提供 `BodyData`（見 SCENE_API_SPEC §3）：id、半徑、質量、軌道要素＋曆元、旋轉、貼圖來源與授權。
- 需確認：位置由 B 以軌道要素本地推算，或由 C 提供逐時刻位置（**科學精度需求高時建議 C 提供 JPL Horizons/SPICE 星曆**；見 KNOWN_LIMITATIONS）。
- 需確認：時間系統（UTC vs TT/TDB）與黃道/赤道框架。

**D（UI/UX）**
- 呼叫 `SceneController` 的公開方法並訂閱事件；不直接存取 three 物件。
- 對齊 D 的 UI_SPEC 假設：`selectBody`、`flyTo`、`setTimeRate`、`setDate`、`setScale`、`setMode` 皆已有對應；「飛行速度」「飛往選取天體」「搜尋傳送」需 B 新增 `setFlySpeed`、搜尋用 `flyTo`。
- Loading/Error 由 `sceneState` 事件驅動，D 顯示 overlay。
- 輸入焦點：UI 輸入框聚焦時呼叫 `enableInput(false)`，避免 WASD 衝突。

## 5. 移植計畫（待 A 建立基準後執行；本次不執行）
1. 讀 AGENTS.md/CLAUDE.md/TEAM_WORKFLOW.md；確認分支（`development/3d`）與目錄。
2. 從 `development/all` 建／同步 `development/3d`。
3. 複製純模組＋測試到 B 目錄；配合 A 的 lint/型別設定調整。
4. 將 `main.js` 重構為 `SceneController`（init/dispose/事件匯流排），保留 PoC 行為。
5. 以 A 的測試框架跑測試；提 PR 到 `development/all`（不自行合併）。
6. 依賴變更以 GitHub Issue 請 A 處理。

## 6. 驗收標準（B 自訂）
- `npm test` 全過；`dispose()` 後 `renderer.info.memory` geometries/textures 歸零。
- 真實/展示比例、選取、flyTo、時間倍率、自由飛行維持 PoC 行為。

## 7. 修訂（Phase 0 封存）
- 星曆介面雙層化提案：`EphemerisProvider` / `KeplerProvider`（B）/ `HorizonsProvider`（C）——見 EPHEMERIS_PROVIDER_PROPOSAL.md。**B 不呼叫 NASA Horizons API 於正式產品**；高精度資料由 C 負責。
- 軌道資料現在由官方 JPL Table 1 的 JSON 驅動（`src/data/jplTable1.json`，含來源／取得日期／單位）；需 bundler 支援 JSON import。
- 對 C 新增需求：確認外行星（尤其海王星）應採日心或 SSB 原點；提供 `target`（質心或本體）與 `origin` 欄位。
- 移植清單、操作、測試指令見 PHASE0_HANDOFF.md。
