# 3.4 PoC 實測結果

## 已驗證（實際執行）
| 功能 | 結果 |
|---|---|
| 太陽＋八大行星渲染（程序貼圖） | ✅ 截圖確認 |
| 公轉（Kepler 方程式、JPL 要素）／自轉 | ✅ 單元測試（軌道閉合、近日/遠日範圍、週期）；自轉為依週期的程式邏輯，**未以影片逐幀驗證** |
| 軌道線（8 條，每幀相機相對重算） | ✅ 截圖確認 |
| 相機旋轉／縮放／平移／追蹤 | ✅ 數學層單元測試；追蹤、`flyTo` 以截圖確認；**平移與拖曳旋轉未以真實滑鼠手動驗證** |
| 自由飛行（WASD/QE，速度隨距離縮放） | ✅ 數學單元測試；`toggleFly` 在 eval 中切換無錯誤；**鍵盤操作未人工實測** |
| 天體選取 | ✅ 單元測試＋瀏覽器以合成 pointer 事件點擊畫面中心選中 `sun` |
| 時間倍率 | ✅ 設 10 day/s 後 1 秒日期前進 10.00 天 |
| 真實／展示比例切換 | ✅ 兩種模式皆渲染；真實模式 flyTo 地球截圖確認 |
| `setMode('surface')` | ❌ 未實作（明確拋出錯誤，Phase 4） |
| LOD、真實貼圖、大氣、土星環、衛星 | ❌ 未實作 |

## 單元測試
`npm test`：2 檔 15 項全部通過（scale、floating origin、Kepler、FlyCamera、pick、OrbitCamera）。`npm run build` 成功（bundle 約 534 kB，gzip 約 133 kB，有 >500 kB 警告，Phase 5 再優化）。

## 效能（條件有限，請勿過度解讀）
- 環境：Claude 桌面 App 內嵌瀏覽器窗格，視窗 438×423 px、DPR 1.25，GPU：ANGLE Intel Graphics（Direct3D11），WebGL2。
- 方法：每場景穩定 3.5 秒後讀取 HUD 每秒幀數。
- 結果：展示比例軌道視角 120 FPS；真實比例 flyTo 地球 120 FPS；自由飛行 120 FPS。**120 很可能是顯示器更新率上限**，只代表此小視窗負載遠低於上限，非真實效能極限。
- **未測**：全螢幕 1080p、低階筆電、行動裝置、Chrome/Firefox/Safari 對照、記憶體、GPU 時間。留待 Phase 5。

## 已修正的問題
真實比例下 `flyTo` 曾用展示比例半徑計算目標距離，導致相機落入星球內（畫面全黑）；時間倍率高時追蹤有落後。已改為即時半徑並讓追蹤無延遲（僅切換瞬間平滑）。

## 補強更新（整合準備階段）
本檔上方的『未人工實測』『效能』描述已被 KNOWN_LIMITATIONS.md 第 3、4 節（1920×1080 實測與合成事件操作驗證）及 docs/accuracy-table.txt（JPL Horizons 交叉驗證）取代；以後者為準。Kepler 模型已加入 JPL 世紀速率（修正前誤差達數百萬 km）。

> 更新：Kepler 參數已改為官方 JPL Table 1 並重新驗證（3 個 varpi 變化率原本錯誤）；本檔不含最新精度，請見 KNOWN_LIMITATIONS.md §1 與 docs/accuracy-table.txt。
