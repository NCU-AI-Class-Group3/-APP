# 3.1 渲染引擎評估（B / Phase 0）

> 說明：Three.js 為本 PoC 實測；Babylon.js、CesiumJS、R3F **未實作比較原型**，下表是依各專案公開文件與一般認知的定性評估，數字與版本請在 A 決定前再核對。最終框架由 A 決定。

| 項目 | Three.js | Babylon.js | CesiumJS | React Three Fiber (R3F) |
|---|---|---|---|---|
| 本質 | 輕量 3D 函式庫 | 完整遊戲／3D 引擎 | 地球／地理空間引擎（WGS84、3D Tiles） | Three.js 的 React 宣告式封裝 |
| WebGL/WebGPU | WebGL2 成熟；WebGPU renderer 持續成熟中 | WebGL2 成熟；WebGPU 支援較完整 | WebGL（以地球為中心） | 同 Three.js |
| 大尺度宇宙 | 需自行處理（Floating Origin、log depth）；彈性高 | 內建 floating origin 選項，仍需自行處理尺度 | 地球尺度極佳，**不適合太陽系／星際尺度** | 同 Three.js |
| 效能 | 高、體積小 | 高，功能多體積較大 | 地球地形佳，非通用 | 多一層 React reconcile，動畫迴圈需謹慎 |
| 行動裝置 | 良好 | 良好 | 偏重，低階手機吃力 | 同 Three.js |
| 地形／貼圖 | 無內建地形系統；可用 heightmap/自製 LOD | 有地形工具 | 地球地形／影像圖磚完整，但僅限地球 | 同 Three.js + drei 工具 |
| 開發難度 | 中；資料與範例最多 | 中高；API 大 | 中；偏 GIS | 低（已會 React 時），但 3D 迴圈需理解 |
| 授權 | MIT | Apache-2.0 | Apache-2.0（部分資料服務如 Cesium ion 另有條款） | MIT |
| 成本 | 免費 | 免費 | 引擎免費；ion 資料有免費額度/付費 | 免費 |
| 與共同前端相容 | 框架無關，任何前端可用 | 框架無關 | 框架無關 | **僅限 React** |

## 建議（供 A 決策）
1. **首選 Three.js（vanilla 模組，包成 `SceneController`）**：免費、MIT、太陽系與月/火星表面都能自行控制尺度與 LOD，且不綁前端框架；PoC 已驗證可行。
2. 若 A 選 React：可用 R3F，但 3D 核心（座標、Floating Origin、相機、LOD）仍應寫成與 React 無關的純模組（本 PoC 的 `src/*.js` 即如此），再由 R3F 薄封裝，避免鎖死。
3. Babylon.js：可行的替代，內建功能多，但體積大、團隊需另學；無明顯優勢時不建議。
4. CesiumJS：**不建議作主引擎**（地球中心），僅在要做精確地球地形時才評估局部使用。
5. WebGPU：Phase 0 不採用，維持 WebGL2 以確保一般筆電與瀏覽器相容；Phase 5 再評估。
