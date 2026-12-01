# PHASE0_HANDOFF — B 的 Phase 0 封存與移植交接

**狀態**：Phase 0 已封存。共同 Repo（`NCU-AI-Class-Group6/Midterm-Thematic-Proposal`）於最後檢查時只有 `main`、`feature/ui-p0`，尚無 `development/all`、`development/3d`；成果仍在 Repo 外的 `D:\B-phase0-research`（本機 Git，另有 Git Bundle 備份）。**這是 PoC，不是正式產品。**

## 1. 正式移植所需前置條件（由 A 提供）
1. 建立 `development/all` 與 `development/3d`；決定前端框架、型別語言、目錄結構、lint／測試框架。
2. 決定渲染引擎（B 建議 Three.js）；統一加入依賴與 Node 版本。
3. 確認共用規格：座標（黃道 J2000）、單位、origin／target 定義、事件命名、`SceneController` 與 `EphemerisProvider`（見 SCENE_API_SPEC.md、EPHEMERIS_PROVIDER_PROPOSAL.md）。
4. 與 C 確認外行星原點問題與資料格式。

## 2. 可移植檔案
| 路徑 | 說明 | 外部依賴 |
|---|---|---|
| `src/scale.js` `floatingOrigin.js` `orbitCamera.js` `flyCamera.js` `pick.js` | 純數學模組 | 無 |
| `src/kepler.js` + `src/data/jplTable1.json` | Kepler 位置（官方 JPL Table 1，附來源、日期） | 無；JSON import（`with { type: 'json' }`），bundler 需支援 |
| `src/bodies.js` | Mock 天體清單（正式版由 C 資料取代） | 無 |
| `src/main.js` | Three.js 場景與輸入、`window.sceneApi`；需重構為 `SceneController` | three |
| `test/*.test.js` + `test/fixtures/horizons-heliocentric.json` | 單元與 JPL 交叉驗證（含 Horizons 離線 fixture） | vitest；`tools/errorMetrics.js` |
| `tools/fetch-jpl-table1.mjs` `fetch-horizons.mjs` `accuracy-report.mjs` `errorMetrics.js` | 取得官方資料／產生報告 | Node 18+（`fetch`） |
| `docs/` `*.md` | 研究、API 提案、限制 | — |
不應移植：`node_modules`、`dist`、`.claude`。

## 3. 依賴
three 0.187.0、vite 8.4.0、vitest 5.1.2（皆 MIT）。環境：Node 26.14.0、npm 11.21.3。**新增依賴須由 A 統一處理。**

## 4. 操作
```
npm install
npm test            # vitest run
npm run build       # vite build
npm run dev         # http://localhost:5173
node tools/fetch-jpl-table1.mjs   # 重新抓官方 Table 1 → src/data/jplTable1.json（需網路）
node tools/fetch-horizons.mjs     # 重新抓 Horizons fixture（需網路）
node tools/accuracy-report.mjs    # 產生精度報告
```
PoC 操作：點選／0–8 選取、Enter 飛往、左鍵拖曳旋轉、右鍵拖曳平移、滾輪縮放、X 真實/展示比例、F 自由飛行（WASD／QE／Shift）、O 軌道線、`[` `]` 時間倍率、Space 暫停。

## 5. 測試狀態（見最終回報的實際數字）
單元測試涵蓋：尺度、Floating Origin、Kepler、FlyCamera、OrbitCamera、pick、官方 Table 1 完整性與出處、五種誤差指標、JPL Horizons 交叉驗證（模型限制護欄＋產品視覺門檻提案）。瀏覽器互動與效能為手動實測，數據見 KNOWN_LIMITATIONS.md §3、§4。

## 6. 已知問題（摘要；完整見 KNOWN_LIMITATIONS.md）
- 外行星（火星黃經、土星徑向、天王星、海王星）實測誤差超出 JPL 官方標稱，原因未確定；海王星較符合 SSB 原點（未解）。
- 模型僅 1800–2050，不含攝動；「地球」位置為地月質心。
- 無 SceneController／dispose／事件匯流排、無 LOD、無地表模式、無真實貼圖、無碰撞。
- 效能只在單一機器（Intel 內顯、120 Hz）測過；真人手感、觸控、多瀏覽器、記憶體洩漏長測皆未驗證。
- 資料修正紀錄：土星、天王星、海王星 varpi 變化率原誤用 Table 2a（已改為官方 Table 1，見 `docs/param-diff.txt`）。

## 7. 備份
Git Bundle：`D:\B-phase0-backup\B-phase0-research.bundle`（含完整歷史）。還原：`git clone D:\B-phase0-backup\B-phase0-research.bundle restored`。
