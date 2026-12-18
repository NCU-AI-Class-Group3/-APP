# Batch E–L 最終報告

- 時間：2026-12-18 19:47 開始（Asia/Taipei）；程式凍結 21:21；本報告完成時間見檔尾。截止 2026-12-19 00:00，收尾界線 23:40。
- 工作樹／分支：`C:\Users\user\Desktop\AstroMap-SpaceLab-Integrated`／`feature/spacelab-autonomous-full`
- 起始 HEAD：`2606728`；**受測應用程式碼版本：`99194d72eec0eabc87c15621905d1ced202ebcd0`**；其後只有測試檔（smoke S7 的例子 id）與文件提交。最終 HEAD 以 `SpaceLab-Resources/handoff/FINAL_SHA.txt` 為準。
- 沒有 push、沒有 PR、沒有部署；沒有修改 Git remote、其他工作樹、Windows 設定或登錄值；沒有購買服務；沒有啟動子代理；API 成本 unknown。

## 四個狀態判定

| 項目 | 判定 | 依據 |
|---|---|---|
| IMPLEMENTATION_STATUS | **PARTIAL（CANDIDATE_READY）** | E、F（太陽除外）、G、I（部分）、K2、L（部分）有可執行的實作；**F 的太陽、H、J 沒有做**；K1 只有離線部分；K3 未執行。詳見第 2 節與 `REMAINING_WORK.md` |
| VALIDATION_STATUS | **PASS（自動化）／多項 NOT_RUN** | typecheck、Vitest 698/698、build、pytest 386、完整 E2E 第 1 輪 106／0、第 2 輪 106／0（通過／失敗）、smoke 9/9（第 1 次 8/9，見 2.3）。效能、人工驗收、遠端 CI、QA 收據：NOT_RUN／BLOCKED |
| VISUAL_QUALITY_STATUS | **BELOW_TARGET（開發者自評）；人工驗收 NOT_DONE** | 自評核心加權 3.53／5、整體 3.36／5；太陽 2.0、三顆矮行星 2.5。目標（核心 ≥4、全部 ≥3、加權 ≥4）**沒有達到** |
| RELEASE_STATUS | **RELEASE_BLOCKED** | RTX 4050 效能 NOT_RUN（環境無效）、無獨立人工視覺驗收、QA Toolkit verify 非 PASS、遠端 CI NOT_RUN、視覺自評未達標 |

## 1. 完成了什麼

### Batch E 統一世界引擎（部分完成）
- 單一世界、單一時間、單一相機：世界層以 `frameHook` 掛在既有 `RenderSceneController` 上，沒有第二套場景（`WORLD_STATE.md`）。
- 天體由 10 個增為 50 個：27 顆衛星、5 顆矮行星、5 顆小行星、4 顆彗星，軌道為 JPL Horizons 密切要素＋二體傳播；三個統計族群（主帶、特洛伊群、古柏帶）。
- 自由探索：搜尋並飛往任一天體（抵達受光面）、鎖定、環繞、縮放、觀察位置收藏、時間暫停／加速／倒轉／回到即時、真實／展示尺度。
- 四種顯示模式：沉浸、電影、科學、教學；切換不改變焦點與模擬時間（E2E 驗證）。
- 沒有做：六自由度自由飛行、表面起降的連續過渡。

### Batch F 太陽與八大行星（太陽未做）
- 八大行星與月球：CC BY 4.0 實測影像貼圖＋各自的 shader 分支（岩質、地球、氣體行星）。地球有日夜、雲與雲影、海面反光、大氣殼層、城市燈光、極光橢圓；氣體行星雲帶流動；土星環含互相投影；IAU 自轉軸。
- 厚黃色選取環：天體大於 9 像素或沉浸模式時隱藏。
- **太陽沒有修改**；V-01…V-05 維持 OPEN。

### Batch G 衛星、矮行星、小天體（部分完成）
- 全部以程序化外觀呈現並標示「程序化示意」；潮汐鎖定；不規則小天體以雜訊變形。
- 小行星帶：統計族群、Kirkwood 空隙（3:1、5:2、7:3、2:1）、真實稀疏／教學密度切換；特洛伊群在 L4／L5。
- 彗星：1P、Hale-Bopp、67P、2P；離子尾沿反太陽方向、塵埃尾偏向軌道後方；活動度隨日距變化。

### Batch I 環境動態（部分完成）
- 真實尺度下的食與影（日食、月食、衛星食、衛星影）、相位、潮汐鎖定、環影。其餘（沙塵暴、羽流、季節）沒有做。

### Batch K 教學與評量（部分完成）
- K2：後端批改 API（數值容許誤差、單位換算與檢查、迷思回饋、解析、人工規準）、課程頁批改介面、進度統計、錯題複習。教師題庫只從私有目錄載入，**不在 Git、不在前端**；未設定時前端維持自我檢核。
- K1：只有離線「解說目前場景」（由星曆計算）。
- K3：**NOT_RUN**。

### Batch L 電影運鏡（部分完成）
- 九段運鏡＋完整導覽、字幕、進度條、任何操作即中止。

### 沒有做的批次
- **Batch H**（太陽風／CME／磁層／極光／太陽內部的視覺升級）、**Batch J**（教學模組與世界層連動、觀測資料）：沒有任何新實作，沿用 Batch D。

## 2. 驗證結果（受測程式碼 `99194d7`）

### 2.1 自動化

| 項目 | 結果 | 記錄（`SpaceLab-Resources/handoff/batch-e-evidence/final-99194d7/`） |
|---|---|---|
| TypeScript typecheck | PASS | `typecheck.log` |
| Vitest | PASS 698/698（64 檔；基準 656，新增 42） | `vitest.log` |
| Build | PASS；首屏 `index` gzip **276.81 kB**（上限 276.9；基準未重設）；`install` 37.85 kB、`SpaceLabShell` 99.49 kB（延遲載入） | `build.log` |
| pytest | PASS 386（基準 366，新增 20） | `pytest.log` |
| 完整 Playwright E2E 第 1 輪 | **106 通過／0 失敗**（17.7 分；97 項既有＋9 項新增） | `e2e-full-run1.log` |
| 完整 Playwright E2E 第 2 輪 | **106 通過／0 失敗**（15.6m） | `e2e-full-run2.log` |
| 真實前後端 smoke | 第 1 次 8/9（S7）；更新測試例子後 **9/9** | `smoke-run1-S7-fail.log`、`smoke.log` |
| QA Toolkit v1.0.1-compat verify | **BLOCKED**（22 項未通過：BLOCKED 21、NOT_RUN 1）；沒有合法收據（缺 evidence/manifest.json）。policy 是沿用 Batch D 的檔案並由開發者把 expected_sha 改為受測 HEAD，**不是負責人核定的 policy** | `qa-run/Run-batchEL-final/verify.out` |

### 2.2 開發過程中的 E2E（不是最終結果，列出以免只報好的一輪）
- `89ab849` 完整執行：93 通過／4 失敗（E-02、E-04 的 13 頁巡覽、太陽黑子頁逾時、日地事件未在時限內同步）。當時同時在跑其他工作，且世界層在軟體渲染下讓啟動變慢。單獨重跑後兩項：1 次失敗、1 次通過。
- 定位為 W-09 並修正（軟體渲染走最小路徑）後，phase1 無負載總時間由 171.8 秒降到 131.0 秒。

### 2.3 測試檔的變更（沒有刪除、跳過或放寬既有斷言）
- 新增：`web/e2e/world.spec.mjs`（6 項）、`web/e2e/assessment.spec.mjs`（3 項）、`web/src/world/*.test.ts`、`web/src/spacelab/education/assessment.test.ts`、`server/tests/test_assessment.py`。
- 修改 1 處既有測試：smoke S7 的「未知天體」例子由 `pluto` 改為不存在的 id（冥王星已是目錄天體；斷言不變；D-61）。

### 2.4 沒有執行或無效
- **RTX 4050 效能：NOT_RUN，環境 INVALID**——顯示輸出與瀏覽器都在 AMD Radeon 740M，預覽視窗 rAF 被節流；沒有變更系統設定。`PERFORMANCE_MATRIX.json`。
- 10 分鐘穩定性、記憶體：NOT_RUN。
- 獨立人工視覺驗收：NOT_DONE。
- 遠端 CI：NOT_RUN（沒有 push）。
- Safari／Firefox／行動裝置實機：NOT_RUN。
- 以真實教師題庫執行後端 API 的端到端：只在本機以腳本檢查批改器（D-58），沒有納入自動化測試（題庫不能進 Git）。

## 3. 視覺證據（開發者自行擷取，不是驗收）

無頭 Chromium、AMD Radeon 740M、1920×1080。`SpaceLab-Resources/handoff/batch-e-evidence/`：
- `final-capture/`：十個核心天體的遠／中／近（最終版本）。
- `capture-r2/`：8 顆衛星、6 個小天體、跨尺度、探索面板、土星 360°、木星 30 秒影格。
- `capture-r3/`：地球 360° 八方向（大氣修正後）。`capture-r4/`：彗星。`capture-r5-tours/`：九段運鏡各兩個時間點（全景運鏡拉近之前）。
- `screens/`：木衛二修正前後。
- 每個目錄有 `capture-manifest.json`（WebGL renderer、時間、每張圖的統計）。擷取時有 3 則 502 console 訊息，來自沒有啟動後端的 `/api` 請求。
- 沒有做：與參考影像逐張並排比對、錄影、十個核心天體以外的 360°。

自評分數與缺陷：`VISUAL_QUALITY_MATRIX.json`。

## 4. 科學與授權

- 軌道與物理參數：JPL Horizons／SBDB（公有領域），`shared/catalog/worldBodies.json` 逐欄標示來源；與 JPL 向量比對的實測誤差寫在 `MODEL_LIMITS.md`。
- 貼圖：Solar System Scope，CC BY 4.0，14 個檔案；網址、SHA-256、處理方式在 `TEXTURE_MANIFEST.json` 與 `web/public/DATA_SOURCES.md`。該來源的虛構矮行星貼圖未採用。
- 四個科學層級與視覺強化的標示：介面的天體說明、運鏡字幕、`MODEL_LIMITS.md`。統計族群、示意尺寸、時間倍率、尺寸放大都有標示。
- 沒有即時資料，也沒有以假資料冒充。沒有啟用任何新的付費或雲端模型。
- 教師題庫與 AI 評估集不在前端與 Git（既有測試持續檢查前端目錄）。

## 5. 已知風險

1. 視覺自評未達標，太陽是最大缺口（W-11）。
2. 效能完全未量測；地球與程序化衛星的 shader、21,400 個族群點、13 張 4096 貼圖在 RTX 4050 上是否達 60 FPS 未知。
3. 首屏 chunk 餘裕 0.09 kB（W-19）。
4. 軟體渲染下世界層不顯示任何新視覺（W-16）；E2E 因此只驗證功能，沒有驗證新 shader（低階視覺路徑 `?worldLow=1` 只在 Radeon 740M 上、較早的版本手動確認過 shader 能編譯；在 SwiftShader 上沒有驗證，也未納入自動化）。
5. 二體軌道離曆元越遠誤差越大；衛星數十年後不可用於定位。
6. E-02／E-03／E-04 根因未處理；最終版本的通過不代表它們不會再偶發。

## 6. 文件索引（`docs/spacelab/autonomous/`）

`AUTONOMOUS_STATUS.md`、`TASK_JOURNAL.json`、`CHECKPOINT.json`、`DECISIONS.md`（D-51…D-61）、`DEFECT_REGISTER.md`（W-01…W-19）、`REQUIREMENTS_STATUS.json`、`ARTIFACT_MANIFEST.json`、`VALIDATION_REPORT.md`、`MODEL_LIMITS.md`、`USER_GUIDE.md`、`WORLD_STATE.md`、`CELESTIAL_BODY_REGISTRY.json`、`TEXTURE_MANIFEST.json`、`VISUAL_QUALITY_MATRIX.json`、`PERFORMANCE_MATRIX.json`、`REMAINING_WORK.md`、`RESUME_PROMPT.md`。

## 7. 十分鐘示範流程

需要真實 GPU（軟體渲染下看不到新視覺）。啟動：`cd web; npm run dev`，開啟後按左下角「🌌 探索世界」。

| 時間 | 段落 | 操作 | 要說明的限制 |
|---|---|---|---|
| 0:00 | 太陽系總覽 | 電影運鏡「太陽系全景」 | 展示尺度：大小與距離經壓縮；小行星帶是統計族群 |
| 1:00 | 太陽 | 電影運鏡「太陽表面與爆發」，或 SpaceLab → 太陽實驗室 | 太陽外觀是本輪未改善的項目 |
| 2:00 | 太陽活動 | SpaceLab → 太陽實驗室：黑子、閃焰＋CME 起始 | 概念示意（Batch D） |
| 3:00 | 日地空間 | SpaceLab → 太陽風：Parker 螺旋、CME 前緣 | 運動學示意 |
| 4:00 | 磁層 | SpaceLab → 磁層：平靜→增壓→恢復 | 純偶極與壓縮示意分開標示 |
| 5:00 | 極光 | SpaceLab → 極光與電離層；回主畫面搜尋「地球」，真實尺度轉到夜側 | 極光橢圓為概念示意，不接即時 Kp |
| 6:00 | 月球 | 搜尋「月球」→ 教學模式 →「解說目前場景」 | 距離與相位由星曆計算 |
| 6:45 | 火星 | 搜尋「火星」 | 無沙塵暴與地形位移 |
| 7:30 | 小行星帶 | 電影運鏡「小行星帶」；切換真實稀疏／教學密度 | Kirkwood 空隙位置為計算值，點為統計生成 |
| 8:15 | 木星衛星 | 搜尋「木衛一」「木衛二」；時間 ×4 | 衛星外觀為程序化示意；進入木星影子時會變黑（食） |
| 9:00 | 土星環 | 電影運鏡「土星環」 | 環為平面貼圖 |
| 9:30 | 外太陽系 | 電影運鏡「外太陽系」；搜尋「哈雷」 | 矮行星部分為示意尺寸；彗星遠離太陽時沒有彗尾 |

## 8. 天體目錄與建模品質摘要

完整清單（每個天體的 id、種類、半徑、軌道要素來源、外觀層級）：`CELESTIAL_BODY_REGISTRY.json`。自評分數：`VISUAL_QUALITY_MATRIX.json`。

| 類別 | 數量 | 位置／軌道 | 外觀 | 自評 |
|---|---|---|---|---|
| 太陽 | 1 | 原點 | 既有程序化 shader（本輪未改） | 2.0 |
| 行星 | 8 | astronomy-engine（既有） | 實測影像貼圖＋專屬 shader | 3.0–4.0 |
| 月球 | 1 | astronomy-engine（既有） | 實測影像貼圖 | 4.0 |
| 其他衛星 | 27 | JPL 要素＋二體 | 程序化示意 | 3.0–3.5 |
| 矮行星 | 5 | JPL 要素＋二體 | 程序化示意；3 顆為示意尺寸 | 2.5–3.0 |
| 小行星 | 5 | JPL 要素＋二體 | 程序化示意、雜訊變形 | 3.0 |
| 彗星 | 4 | JPL 要素＋二體 | 程序化彗核＋彗髮＋雙尾 | 3.0 |
| 統計族群 | 3（約 21,400 點） | 統計生成，GPU 上依 Kepler 運動 | 點雲 | 3.5 |

## 9. 畫質前後比較

| 對象 | 之前 | 之後 | 證據 |
|---|---|---|---|
| 八大行星、月球 | 單色／簡單著色的球體 | 貼圖＋專屬 shader、大氣、環、陰影 | **沒有同視角的「之前」截圖**（本輪開始時沒有先擷取基準畫面，這是證據缺口）；之後：`final-capture/` |
| 地球臨邊 | 整圈偏橘 | 藍色臨邊，橘色只在晨昏線 | `capture-r2/orbit360-earth-*` → `capture-r3/orbit360-earth-*` |
| 木衛二 | 晨昏線鋸齒、等高線狀裂紋 | 平滑晨昏線、弧狀裂紋 | `screens/europa-near-BEFORE…` → `…AFTER…` |
| 彗星近景 | 畫面洗成亮藍、可見硬邊 | 彗核清楚可見 | `capture-r2/small-encke-*` → `capture-r4/comet-encke-*` |
| 飛抵視角 | 常停在夜側 | 受光面、相位角約 35° | `capture-r1/core-mercury-*` → `final-capture/core-mercury-*` |
| 太陽、SpaceLab 六個實驗 | — | **沒有改變** | — |

## 10. Windows 啟動指令（PowerShell）

後端（選用；評量批改與 AI 對話需要）：

```powershell
cd C:\Users\user\Desktop\AstroMap-SpaceLab-Integrated\server
```

```powershell
$env:ASTRO_ASSESSMENT_KEYS_DIR = 'C:\Users\user\Desktop\SpaceLab-Resources\assessment-keys-private'
```

```powershell
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

前端：

```powershell
cd C:\Users\user\Desktop\AstroMap-SpaceLab-Integrated\web
```

```powershell
npm run dev
```

開啟終端機顯示的網址（預設 `http://localhost:5173`）。若同一專案已有另一個 Vite 開發伺服器在執行，Vite 會拒絕啟動；先關閉舊的，或改用 `npm run dev -- --port 5193 --bypass-lock`。不設定 `ASTRO_ASSESSMENT_KEYS_DIR` 時，課程頁維持自我檢核模式。

## 11. 中斷後恢復

1. `git status` 應為乾淨；`git log --oneline -15` 對照 `TASK_JOURNAL.json` 的提交清單。
2. 讀 `RESUME_PROMPT.md`、`CHECKPOINT.json`、`REMAINING_WORK.md`。
3. 重建資料（不需連網）：`server\.venv\Scripts\python.exe server\scripts\build_world_bodies.py --offline --raw-dir C:\Users\user\Desktop\SpaceLab-Resources\batch-e-assets\jpl-raw`。
4. 重跑驗證：`web`：`npm run typecheck`、`npm test`、`npm run build`；`server`：`.\.venv\Scripts\python.exe -m pytest -q`；E2E 與 smoke 依 `RESUME_PROMPT.md` 在凍結匯出目錄執行。
5. 復原世界層：還原 `web/src/App.tsx` 對 `./world/install` 的動態載入即可回到 10 個天體的原場景（其餘為未被引用的延遲 chunk）。

## 12. API 費用

unknown（本環境無法觀測）。沒有呼叫任何額外的付費 API；外部請求只有 JPL Horizons／SBDB（公開、免費）與 Solar System Scope 的貼圖下載。

---
報告完成：2026-12-18T22:02:58+08:00（Asia/Taipei）。
