# 介面建議與待 A／C／D 協調事項（B，Phase 0 Integration）

> 全部是**建議**。B 沒有修改任何共用合約（`core/`、`contracts/`、`app/`、`mocks/`、`App.tsx`、`package.json`、`ephemeris/`、`ui/`）。
> 正式規範與 B 的研究提案衝突時，一律以正式規範為準；下表列出需要 A 協調的差異。

## 1. 與 B 原提案的衝突（正式規範優先，已照正式規範實作）

| 項目 | B 的 Phase 0 提案 | 正式規範 | 處理 |
|---|---|---|---|
| 科學座標系 | 日心黃道 J2000（ECLIPJ2000） | 日心 **ICRF**（黃道只是渲染前的中間座標） | 照正式：KeplerReferenceProvider 把 ECLIPJ2000 轉成 ICRF 輸出 |
| 時間 | JD（UTC 當 TDB） | `jdTdb`；`core/time.ts` 處理 UTC↔TDB | 照正式 |
| 展示尺度 | 對數壓縮距離 | 1 AU = 100 單位線性、半徑對數、衛星距離×40 | 照正式；B 的對數壓縮不移植 |
| 場景 API | `window.sceneApi`（selectBody/flyTo/setTimeRate…） | `SceneViewProps`＋Command（store）；場景不可改 store | 照正式；`window.sceneApi` 不移植 |
| 事件／時間控制 | 場景內建 | 狀態只在 store；D 的面板 dispatch | 照正式；場景只反應 props |
| Floating Origin | 相機為原點 | 目前焦點天體為原點（Phase 2 起改相機，ARCH §3.4） | **B 已提前採用相機為原點**（camera-relative；用的仍是 A 的 `toRenderPosition`，未改 `renderSpace.ts`）→ ⚠️ 請 A 確認或要求改回焦點原點 |
| 相機控制 | 自有 | A 的最小場景用 drei `OrbitControls` | 改用 B 的自有核心（OrbitControls 與自由飛行／平移追蹤不相容）→ ⚠️ A 知悉 |

## 2. Scene API 能力檢查（D 需要的項目）

| 需求 | 現況（正式合約） | 結果 |
|---|---|---|
| 天體選取 | `onSelectBody(bodyId)`；點空白處不呼叫 | ✅ 已支援並實測（真實／展示尺度皆正確） |
| 搜尋後 FlyTo | D dispatch `focus` → `focusId` 改變 → 場景 flyTo 補間（距離趨近焦點半徑×4，指數趨近，追蹤無延遲） | ✅ 已支援並實測；**無補間時間／完成回報** |
| 相機追蹤 | 焦點即追蹤對象；高時間倍率下無延遲 | ✅ |
| 自由飛行 | 場景內部 F 鍵切換，WASD／QE／Shift，速度隨最近表面距離縮放 | ✅ 場景內可用；⚠️ **D 的 UI 沒有切換鈕、場景沒有狀態回報** |
| 移動速度控制 | 無 | ❌ 建議新增 `flySpeedScale?: number` prop（B 可實作，需 A 加入 `SceneViewProps`） |
| 時間倍率／暫停／跳時間 | store＋D 面板；場景只讀 `jdTdb` | ✅ 實測 30 天/秒正確推進 |
| 尺度切換 | `scaleMode` prop；切換時直接重新對焦（不補間） | ✅ 實測 |
| 場景狀態回報（loading／error／模式） | 無 | ❌ 建議新增 `onSceneState?: (s: {status:'loading'\|'ready'\|'error'; mode:'orbit'\|'free'; message?: string}) => void` |
| 輸入框聚焦時停用 WASD | 場景以 `isEditableTarget` 忽略 INPUT／TEXTAREA／SELECT／contentEditable 與 Ctrl/Meta/Alt 組合 | ✅ 實測（單元測試＋瀏覽器合成事件） |
| 場景內時間快捷鍵（`[` `]` Space） | 無（場景不可 dispatch） | ⏸ 建議 `onCommand?: (c: Command) => void` 或由 D 的面板負責 |
| 選取高亮 | 場景不知道 `selectedId` | ⏸ 建議 `SceneViewProps` 新增 `selectedId?: BodyId \| null`（B 加高亮） |
| 相機狀態對外 | 只有 `window.__ASTRO_DEBUG__.scene`（B 新增的選填欄位，僅供測試） | 建議 `onCameraChange?`（節流）供 D 顯示座標讀數 |

## 3. 星曆介面比較（A／C 的 astronomy-engine、既有 Mock、B 的 Kepler、B 提案的 EphemerisProvider）

| 項目 | A 的 Mock | C（astronomy-engine，計畫中） | B 的 Kepler 參考實作 | B 提案的 `EphemerisProvider`（雙層） |
|---|---|---|---|---|
| 介面 | `contracts/ephemeris.ts`：`getState(bodyId, jdTdb)` 同步、純函式、日心 ICRF km | 同左 | **實作同一個正式介面**（`KeplerReferenceProvider`） | 提案加入 `origin`／`target`／`provenance`／`accuracy`／`coverage` |
| 天體 | sun、earth、moon、mars（Mock 圓軌道） | 八大行星＋主要衛星（Phase 1） | sun＋八大行星（無月球；地球＝地月質心） | — |
| 精度（對 Horizons，1900–2050，三維方向角） | 無科學意義 | **實測 ≤ 17.3″**（`astronomyEngine.test.ts`；ROADMAP 門檻 36″） | ≤ 544.9″（土星最差）；內行星 ≤ 20″ | — |
| 結論 | 動畫用 | **正式引擎，優於 Kepler（火星～海王星）；水星、金星、地月質心兩者同量級** | 只保留為參考／對照／離線備援，**不替換正式引擎** | 正式合約已含 `EphemerisProvider`；**B 撤回「雙層 Provider」中重複的部分**，只建議補欄位 |

建議給 A／C（不由 B 實作於共用層）：
1. `StateVector` 的 `centerId` 已有；建議 Provider 文件明示 **target 是質心還是本體**（地球＝地月質心或地球本體；外行星質心 vs 本體差最大約 4.6×10³ km，【實測】天王星）。
2. 建議 `EphemerisProvider` 增加選填 `coverage(bodyId): {fromJdTdb, toJdTdb} | null`，讓 UI／場景知道有效範圍（Kepler 1800–2050；astronomy-engine 的範圍由 C 決定）。
3. 軌道線需要「軌道週期」或軌道要素，契約目前沒有。B 暫時用 JPL Table 1 的 a 推週期（只對八大行星）。建議在 `CelestialBody` 或 Provider 新增選填 `orbitalPeriodDays?` 或 `sampleOrbit(bodyId, jdTdb, count)`。
4. 自轉資料（週期、軸傾）契約沒有；B 暫用 `bodyAppearance.ts` 的展示用約略值（未逐項核對）。建議 C 的天體目錄提供 `rotationPeriodHours?`。
5. 貼圖來源與授權：`public/textures/`（B）需要 C 提供來源清單與授權（DATA_SOURCES.md）。

## 4. 待解／交接的科學與資料問題（原樣保留，詳見 `phase0-research/KNOWN_LIMITATIONS.md`）

1. **外行星誤差**：JPL Table 1 近似式在火星黃經、土星徑向、天王星、海王星超出 JPL 官方標稱，原因未確定（官方未說明取樣／對照星曆）。對正式引擎沒有影響，僅影響 B 的參考 Kepler 實作。
2. **原點未解**：海王星對「太陽系質心」的誤差反而較小（277,510 km vs 1,099,195 km），外行星要素的原點（日心 vs 質心）官方文件未說明。太陽—質心距離最大 1.27×10⁶ km。→ C 決定 Provider 的 `centerId` 時必須明確。
3. **地月質心**：Table 1 的 Earth 列＝EM Bary；與地球本體差最大 4,912 km。astronomy-engine 有 `Body.EMB`，C 需決定地球位置取本體或質心。
4. **時間系統**：PoC 曾以 UTC 當 TDB（約 69 s）；正式規範 `core/time.ts` 已處理（TDB≈TT）。
5. **資料來源紀錄**：JPL Table 1（取得日期 2026-12-01）、Horizons（DE441）的來源、取得日期、定義已記錄在 JSON `_meta`／fixture `headers`；請 C 納入 `docs/DATA_SOURCES.md`。
6. **半徑／自轉週期／顏色**：KeplerReferenceProvider 與 `bodyAppearance.ts` 的數值為展示用暫代（NASA 概況表量級，未逐項核對），**不可當科學資料**。

## 5. 目錄與所有權說明
- Kepler／JPL／Horizons／誤差指標放在 **B 擁有**的 `web/src/render/ephemerisReference/`（因 `web/src/ephemeris/` 屬 C，不得直接修改）。若 A／C 同意，可整體搬到 `web/src/ephemeris/reference/` 由 C 維護。
- 研究文件原樣保存在 `web/src/render/docs/phase0-research/`（其中 `SCENE_API_SPEC.md`、`INTEGRATION_GUIDE.md`、`EPHEMERIS_PROVIDER_PROPOSAL.md` 為**歷史提案，已被正式 INTERFACES.md 取代**，僅供追溯）。
- 依賴：未新增任何依賴（`astronomy-engine`、`three`、`vitest` 皆 A 已加入）。
