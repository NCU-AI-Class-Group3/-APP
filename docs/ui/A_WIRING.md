# D — Phase 1：給 A 的最小接線與已發現的介面落差

D 不修改 `App.tsx`、`contracts/`、`app/store.ts`、`render/`、`ephemeris/`。UI 與 Adapter 已完成並測試；要讓 UI 操作真實場景，A 只需在 `App.tsx` 加入下列接線。D 已在暫時整合樹（`development/core` + B 的 PR #13 + C 的 PR #12 + 本分支，並套用此接線）驗證：Chromium 61／61、Edge 61／61。

## 1. App.tsx 最小接線（約 8 行）

```diff
--- a/web/src/App.tsx
+++ b/web/src/App.tsx
@@ import { ControlPanel, type BackendStatus } from './ui/ControlPanel';
+import { createSceneBridge } from './ui/sceneBridge';
+import { useUiStore } from './ui/uiStore';
@@ export function App() {
   const [webgl] = useState(() => detectWebGL());
+  const [bridge] = useState(createSceneBridge);
+  const reduceMotion = useUiStore((s) => s.reduceMotion);
+  const selectedId = useAppStore((s) => s.selectedId);
   const [backend, setBackend] = useState<BackendStatus>({ state: 'checking' });
@@
         scaleMode={scaleMode}
+        selectedId={selectedId}
+        reducedMotion={reduceMotion}
+        onSceneEvent={bridge.emit}
+        onController={bridge.attach}
         onSelectBody={(bodyId) => dispatch({ type: 'select', bodyId })}
       />
-      <ControlPanel provider={provider} webgl={webgl} backend={backend} />
+      <ControlPanel provider={provider} webgl={webgl} backend={backend} scene={bridge} />
```

- `createSceneBridge()`（`web/src/ui/sceneBridge.ts`）是 UI 與場景之間的橋：`emit` 收場景事件、`attach` 收 controller；`ControlPanel` 透過 `scene` prop 讀事件、送相機指令。
- 沒有傳 `scene` 時，UI 自動進入 Mock 模式：相機控制停用並標示「場景未接線」，飛行只切換焦點並標示 Mock，不會假裝成功。
- 減少動態效果：由 App 傳 `reducedMotion`（場景不讀 UI store，符合 Issue #11-7）。
- B 的 `SceneCanvas` 要求的 `onSceneEvent`／`onController` 已存在；若改為契約的 `SceneController.subscribe`，同樣把事件送到 `bridge.emit`。

## 2. 整合時發現的落差（皆不在 D 的修改範圍）

| # | 對象 | 問題 | UI 目前的處理 |
|---|---|---|---|
| 1 | A／B | B 的 PR #13 以舊版草案開發，與 A 最新契約（PR #3）合併後 `tsc` 有 4 個錯誤：`SceneCanvas.tsx` 兩處缺 `SceneFrameInput.focusRequestId`／`reducedMotion`、`sceneLogic.test.ts`、`sceneLogic.ts`（`toContractEvent` 缺 `requestId`） | UI 不依賴這些型別；暫時整合樹以 Vite 執行 E2E |
| 2 | B | 飛行事件只有 `flightId`（數字），沒有契約的 `requestId` | `FlightTracker` 退回以 `flightId`／天體綁定；有 `requestId` 時只認 `requestId`。B 補上後無需改 UI |
| 3 | B | 未發出 `SceneEvent.camera`（相機高度）；只有 `cameraMode` | 相機高度顯示已實作，事件到來才顯示；目前不會出現 |
| 4 | B／A | B 的「左鍵拖曳旋轉」不會取消進行中的飛行（只有縮放、平移、切換自由飛行會）；契約寫「手動拖曳／縮放 → cancelled(user-input)」 | UI 如實顯示場景回報；E2E 以縮放觸發取消 |
| 5 | B | `FlightReason` 多了 `scale-changed`、`reset`（契約沒有） | UI 以字串處理並有中文說明 |
| 6 | A／B | `showLabels` 不在契約的 `SceneCommand`（B 有實作） | UI 送出 `showLabels`，型別放在 `BridgeCommand` |
| 7 | A／C | `AstronomyEngineProvider` 未設定 `provenance`、`coverage()`、`aliases`、`precision`（契約已定義） | UI 退回 `provider.id === 'astronomy-engine'` 的標示與 1850–2150 驗證區間（常數取自 C 的 `VALIDATED_RANGE_JD_TDB`）；欄位提供後自動改用 |
| 8 | C | 目錄的質量、逆行旗標放在延伸欄位（`massKg`、`rotationRetrograde`） | UI 以型別防護讀取；缺值顯示「暫無資料」；質量不存在時由 GM／G 推導並註明 |
| 9 | A | 超出驗證範圍（Issue #8 D6）尚未定案；C 目前 `extrapolate` | UI 顯示橫幅與資訊面板警告「未經驗證的外推」，頁面維持可操作 |
| 10 | A | CI 的 e2e job 以 Chromium 執行 `web/e2e`；Phase 1 的正式資料／場景 E2E 在未整合時明確 skip（17 項） | 整合後自動啟用 |
