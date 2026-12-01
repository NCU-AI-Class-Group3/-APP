# D — 原型 → 正式 React 框架移植對照表（Phase 0 Integration）

來源（舊 Repository，未修改、完整保留）：`NCU-AI-Class-Group6/Midterm-Thematic-Proposal` 分支 `feature/ui-p0`、Commit `084d254cd758833795c04ea3ec4f72c75ace6f20`（`ui-design/`）。
本次**沒有**複製整個獨立專案；只將已驗收的行為重寫為 `web/src/ui/` 的 React 元件，並沿用正式的 `app/store`、`contracts`、`EphemerisProvider`、`services/api`。

## 1. 元件對照

| 原始（`ui-design/prototype/`） | 目標 React 元件（`web/src/ui/`） | Zustand 狀態 | 共用型別／契約 | Scene API 依賴 | 對應測試 | 可直接移植？ | 需 A/B/C？ |
|---|---|---|---|---|---|---|---|
| `index.html` 版面 + `proto.css`（桌面／平板／手機） | `ControlPanel.tsx` + `styles.css`（`.ui-root` 覆蓋層；<1024px 側欄改抽屜） | — | `SceneViewProps` 不變（場景由 A 的 `App.tsx` 組裝） | 無（覆蓋層 `pointer-events:none`，場景保持可操作） | E2E「響應式」×5、axe ×8 | ✅ | 否 |
| 搜尋 combobox（`proto.js` search） | `TopBar.tsx` + `search.ts` | `dispatch({type:'select'})` | `CelestialBody` | 無 | E05–E07、Vitest `search.test.ts` | ✅ | 別名欄位需 C（見 INTEGRATION_NOTES） |
| 模擬日期 | `TopBar.tsx`（`input[type=date]`） | `simTimeJdTdb` ← `setTime` | `Command.setTime`、`core/time` | `setDate` 以 store 時間代替 | E08b | ✅ | 否 |
| 天體列表／探索模式 | `BodyList.tsx` | `selectedId` | `EphemerisProvider.listBodies` | 無 | E03、E12、焦點保留 | ✅（地表分頁停用，Phase 4） | 地表需 B |
| 天體資訊面板 | `InfoPanel.tsx` | `selectedId`、`simTimeJdTdb` | `CelestialBody`、`StateVector` | 無 | E03/E04、Vitest 錯誤／空狀態 | ✅ | 資料來源／精度欄位需 C（契約未提供） |
| 時間控制（播放／倍率） | `TimeBar.tsx` + `timeRates.ts` | `paused`、`timeRateDaysPerSecond` | `Command.setPaused/setTimeRate` | 無（時鐘 A 的 `useSimulationClock`） | E08、Vitest 同步測試 | ✅ | 否 |
| 比例模式 | `TimeBar.tsx` | `scaleMode` | `Command.setScale` | 場景 `scaleMode` prop（已存在） | E09 | ✅ 文案由「Mock 壓縮比例」改為正式「展示／真實尺度」（因 `renderSpace` 的 real 為同比例） | 否 |
| 飛往選取天體／AI flyTo | `flightAdapter.ts` + `InfoPanel.tsx` | `focusId` ← `focus` | `Command.focus` | **無 `flyTo`**：以 focus-only Mock adapter，狀態 `mock-applied` | E10/E10b、Vitest | ⚠️ 僅 Mock | **A**：`flyTo` 指令；**B**：補間與事件 |
| AI 對話／工具狀態／來源 | `AiPanel.tsx` | 讀 `focusId`、`simTimeJdTdb` 作 context；結果 `dispatch` | `ChatRequest/Response`、`parseCommand`、`services/api.postChat` | focus 指令 | XSS ×3、AI UI 行為 ×5、Vitest ×3 | ✅ | 目的地解析在 A 的後端（見下） |
| 設定對話框／減少動態效果 | `SettingsDialog.tsx` + `uiStore.ts` | `useUiStore.reduceMotion`（UI 偏好，非應用狀態） | — | 場景可日後讀取 `reduceMotion` | E11、reduced-motion | ✅ | 場景動畫需 B |
| 鍵盤快捷鍵 `/`、輸入時不冒泡 | `TopBar.tsx`、`keys.ts` | — | — | 防止 B 之後的 WASD 被輸入觸發 | E07/E07b | ✅ | 否 |
| `mock-data.js`（MOCK_BODIES、MOCK_AI） | **不移植**；改用 `createEphemerisProvider()`／`postChat` | — | — | — | — | — | — |
| 載入／錯誤示範 `?state=error`、`#coord` 座標 | **未移植** | — | — | 需場景載入／相機事件 | — | ❌ | **B**（事件）、**A**（契約） |
| 飛行速度滑桿 | **未移植** | — | — | 需移動速度 API | — | ❌ | **A/B** |
| 2D canvas Mock 場景 | **丟棄**（正式場景為 B 的 R3F） | — | — | — | — | — | — |

## 2. 原 45 項測試 → 新測試對照

原基準：Chromium 45/45、Edge 45/45（舊 repo `ui-design/e2e`）。新套件：Vitest +21（共 54）、Playwright 43（Chromium、Edge 各一輪）。**原 45 項並非全部 1:1 保留**；差異如下，未以降低標準換取全綠。

| 原測試（數量） | 新對應 | 覆蓋是否保留 | 說明／尚未驗證 |
|---|---|---|---|
| E01 載入無 console error（1） | E01：canvas 可見、幀數 > 0、無 console/page error | ✅ 加強 | 後端以 route 模擬 |
| E02 場景載入失敗＋重試（1） | E02：後端離線時 AI 錯誤提示且其餘功能可用；Vitest：資訊面板未知天體錯誤狀態 | ⚠️ 目的改變 | 場景載入失敗畫面因契約無場景事件而**未驗證** |
| E03–E07（5） | 同名 E03–E07；新增 E07b 輸入不冒泡場景 | ✅ | 選擇器改為 `#ui-q`、`.ui-list` |
| E08 時間（1） | E08：倍率改為階梯（即時、1 小時/秒…365 天/秒、倒轉）；Vitest 同步測試；E08b 日期 | ✅ | 狀態來源改為 store |
| E09 比例文案（1） | E09：展示／真實尺度與 `aria-pressed` | ⚠️ 預期改變 | 原斷言「不得出現真實尺度」已不適用：正式 `real` 為同比例，由 A/B 定義 |
| E10 AI 工具狀態（1） | E10、E10b；Vitest running→succeeded（可注入延遲 executor） | ✅ | `running` 在 e2e 因 focus 即時完成而無法穩定觀察，改由 Vitest 驗證 |
| E11 設定對話框（1） | E11、E11b | ✅ | 無自訂焦點陷阱（原生 dialog） |
| E12 Tab 巡覽＋焦點環（1） | E12 | ✅ | |
| E13 Mock 標示（1） | E13（≥1）；Mock 星曆／Mock 資料／引擎 Mock 標示 | ✅ | |
| XSS ×3 payload（3） | 同 3 payload，範圍擴大：搜尋、輸入、回覆、來源標題、`javascript:` URL、指令 bodyId、engine 欄位 | ✅ 加強 | |
| 原始碼無 innerHTML（1） | Vitest「source-level guard」掃描 `web/src/ui` | ✅ | |
| AI 目的地 NL 案例 ×5（1 地球→火星、2 火星→木星、3 `fly to Saturn`、4 `take me to MARS`、5 「目前選取」） | **未在 UI 層保留**：目的地解析現位於 A 的後端 `RuleBasedAgent`，由 `agent_cases.json`／`test_contracts.py` 驗證。UI 層改測「依回應執行」：地球選取＋回 focus 火星→火星 | ⚠️ 轉移 | **尚未驗證**：以真實後端跑 NL 端對端（需啟動 uvicorn，本次 e2e 以 route 模擬） |
| 無法辨識／未指定／無選取（3） | 未知 id→失敗且選取不變；無指令→無工具；不合法指令被丟棄；後端 agent 既有測試 | ⚠️ 轉移 | 同上 |
| 工具狀態 running→done（1） | 同 E10 / Vitest | ✅ | |
| 場景：拖曳 vs 點擊、pointercancel、縮放上限、reduced-motion canvas（5） | **不可移植**：場景為 B 的 OrbitControls。改測：中央區域事件落在 canvas、拖曳／滾輪無錯誤、系統 reduced-motion 套用於 UI | ❌ 部分遺失 | 拖曳誤判、pointercancel、縮放 clamp、**場景動畫的 reduced-motion** 需 B 實作／測試；已列為待辦 |
| 焦點保留（1） | 同 | ✅ | |
| 響應式 ×5 視窗 | 同 5 視窗；新增觸控 ≥ 44×44、場景可見比例 > 20%、抽屜操作 | ✅ 加強 | 視窗為模擬，非實機 |
| axe ×8（4 狀態 × 2 寬度） | 同 | ✅ | 僅 serious/critical |

## 3. 不直接修改的他人區域

`App.tsx`、`app/store.ts`、`contracts/`、`services/`、`render/`、`ephemeris/` 均**未修改**。`ControlPanel` 對 `App.tsx` 的簽章不變（`provider`、`webgl`、`backend`；新增兩個可選 props 供測試／日後接上）。
