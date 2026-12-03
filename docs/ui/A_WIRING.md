# D — Phase 1：與 A 的 PR #15 整合（接線結果與合併時 A 需做的事）

狀態（2026-12-02）：D 的 PR #14 已依 Issue #16 與 `INTERFACES.md` §11 完成 UI 接線。PR #15（A）尚未合併，D 在暫時 worktree（`development/all` + 本分支 + `feature/core-p1-integration`）驗證相容性：`tsc` 無錯誤、Vitest 266／266、Playwright Chromium 62／62、Edge 62／62。

## D 已完成（本分支）

| 項目 | 實作 |
| --- | --- |
| SceneHub | `ControlPanel` 的 `scene` prop 接收 A 的 `SceneHub`（結構相容 `SceneBridge`）：事件 → `FlightTracker`、相機狀態；指令 → `setCameraMode`、`setFlySpeedScale`、`showOrbits`、`showLabels`、`resetCamera`（`showLabels` 已在 v1.1 契約，型別於 #15 合併前以 `BridgeCommand` 補） |
| 飛行 | `requestId` 為準；只有同 `requestId` 的 `arrived` 才顯示完成／已抵達；`cancelled`／`failed` 顯示原因；新請求取代舊請求；場景未掛載＝Mock |
| 相機高度 | `camera` 事件（≤ 4 Hz）顯示「距表面 N km」 |
| 資料／來源／精度／過期 | 資訊面板讀 `body.sources`、`StateVector.provenance`／`precision`／`stale`；來源類型與 provider 說明由 `provider.provenance` 決定 |
| 星曆來源標示 | 只用契約欄位 `provenance`、`coverage()`；已移除 `provider.id === 'astronomy-engine'` 與寫死 1850–2150 的退回邏輯；TopBar／資訊面板徽章不再寫死「Mock 星曆」「Mock 圓軌道」 |
| 時間邊界 | `store.timeLimit`（'start'／'end'）→ `time-limit-banner`：「已到達星曆有效範圍的起點／終點（1850–2150 年）：模擬時間已停在邊界並自動暫停，不會外推」；不再依賴外推狀態。在沒有 `timeLimit` 的舊 store 上自動退回舊的外推警告（#15 合併後不會出現） |
| 減少動態效果 | `useUiStore.reduceMotion`，由 App 傳入 `SceneCanvas`；UI 不送 `setReducedMotion` |

## A 在合併 #14 時需要做的（#15 內的 App／測試，D 不修改）

1. `App.tsx`：`<ControlPanel … flight={flight} />` → `scene={hub}`；移除 `flight`（`useMemo<FlightAdapter>`）、`toFlightResult`、`REASON_TEXT` 與對 `./ui/flightAdapter` 的型別匯入——D 的 Phase 1 `flightAdapter` 已不再匯出 `FlightAdapter`／`FlightResult`（改為 `FlightTracker`＋`createCommandExecutor`）。
2. `web/src/app/integration.test.ts`：刪除 `describe('toFlightResult (A → D FlightAdapter)')` 與 `toFlightResult` 匯入。
3. CI：`Mock E2E (D)` 的排除條件會**自動解除**——A 的步驟以 `ui.spec.mjs` 是否仍含舊標題「E10 AI 工具狀態：套用 focus 並明確標示 Mock」判斷；D 的 E10 已改名，故 #14 合併後會跑完整 `playwright test --project=chromium`。仍請 A 確認並刪除 `--grep-invert` 分支。
4. `tests/smoke/real-backend.spec.mjs` S4：接線後 AI focus 的 `.ui-tool` 會在真實 `arrived` 後才是 `succeeded`，飛行約數秒，請確認逾時（目前 5 秒）足夠；D 未能在本機啟動真實後端驗證（見 TEST_RESULTS）。
5. Issue #8 D6：D 的 UI 已依 `timeLimit` 運作。

## E03、E10、E10b、E11b 的取代

這 4 項在 Phase 0 斷言「Mock」行為，Phase 1 已改為依模式斷言（`ui.spec.mjs`）：
- E03：資訊面板含「星曆來源」（不再斷言 provider id 含 mock）。
- E10：未接線＝`mock`（含「沒有真實飛行」）；已接線＝`succeeded`／`cancelled`；不接受提前完成。
- E10b：未接線＝`mock`；已接線＝`arrived`／`cancelled`。
- E11b：provider-id 非空、顯示場景接線狀態。
整合後另有 `phase1.spec.mjs` 驗證正式星曆、真實 started→arrived、取消、取代、AI 抵達後才完成。
