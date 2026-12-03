# 路線圖：長期開發階段與驗收標準

2026-12-02 起採用以下九個階段（取代先前的 Phase 0–6 編號）。每個 Phase 結束須更新 `PROJECT_STATUS.md`，並經使用者確認後才進入下一階段。**Phase 1 已結案；Phase 2 尚未開始。**

| Phase | 主題 | 狀態 |
| --- | --- | --- |
| 0 | 技術研究與共同框架 | ✅ 完成（共同基準 `ef8e362`，見 PHASE0_ACCEPTANCE） |
| 1 | 太陽系核心探索 | ✅ 完成（2026-12-02；驗收見 PROJECT_STATUS「Phase 1 結案」） |
| 2 | AI 助理與 RAG | ⏸ |
| 3 | 行星地表探索 | ⏸ |
| 4 | 恆星與星際探索 | ⏸ |
| 5 | 系外行星與適居帶 | ⏸ |
| 6 | 銀河系與深空探索 | ⏸ |
| 7 | 教育與互動功能 | ⏸ |
| 8 | 效能最佳化與正式部署 | ⏸ |

## 舊編號對照

既有文件（ARCHITECTURE、INTERFACES、TECHNICAL_DEBT、DATA_SOURCES 等）中的 Phase 編號依下表換算，逐步更新：

| 舊 | 內容 | 新 |
| --- | --- | --- |
| Phase 1 太陽系 MVP | 太陽系、時間、聚焦飛行、資訊面板 | **Phase 1** |
| Phase 2 自由探索與真實資料 | 自由飛行、Horizons／DE440s 後端、小天體 | Phase 1（自由飛行、搜尋）＋ Phase 4（星表）＋ Phase 8（後端快取部署） |
| Phase 3 AI | LLM、RAG、Tool Calling | **Phase 2** |
| Phase 4 地表 | 月球／火星地形、降落 | **Phase 3** |
| Phase 5 整合部署 | PWA、部署、E2E | **Phase 8** |
| Phase 6 生成式世界（選做） | — | Phase 6／7 視情況 |

## Phase 0：技術研究與共同框架 ✅

共同架構、契約 v1、Mock、CI、四人 Phase 0 成果整合。驗收見 [PHASE0_ACCEPTANCE.md](PHASE0_ACCEPTANCE.md)。

## Phase 1：太陽系核心探索 ✅

- **內容**：正式星曆（astronomy-engine）的太陽、八大行星、月球；正式 SceneController；FlyTo 與飛行事件；相機模式與速度；搜尋與選取；日期、時間倍率與星曆有效範圍；真實／展示尺度；資料來源與精度顯示；UI 與 AI 共用 Command 流程。
- **驗收**：見 [PHASE1_PLAN.md](PHASE1_PLAN.md) §5（Horizons 方向角 ≤ 36″、只有真實 `arrived` 才顯示完成、CI 全綠等）。

## Phase 2：AI 助理與 RAG（下一階段，尚未開始）

- **內容**：Gemini 免費額度／本機 Ollama 的 `LlmClient`；Tool Calling 產生 Command（帶 `requestId`）；RAG（C 的知識庫、embedding）；回答附來源；`ChatResponse.kind`、`suggestedCommands`。
- **驗收**：30 題問答測試集附正確來源 ≥ 80%；≥ 20 條自然語言指令成功率 ≥ 85%；沒有付費額度時規則式 fallback 可用。

## Phase 3：行星地表探索

- **內容**：月球或火星局部 DEM 地形、從軌道到地表的過渡、第一／第三人稱、地表座標、`setMode('space' | 'surface')`。
- **驗收**：降落 ≤ 10 秒、≥ 30 FPS；經緯度與 NASA Trek 對照誤差 < 0.1°；地形素材授權已確認。

## Phase 4：恆星與星際探索

- **內容**：真實星表（Hipparcos／Gaia 子集，授權確認後）、太陽系外的自由飛行、近鄰恆星系統。
- **擴充準備（Phase 1 已具備）**：`BodyKind` 含 `'star'`；`parentId` 可建立恆星系統階層；`StateVector.centerId` 可為任意天體（非日心時須標示）；科學座標為 float64 km，銀河尺度（10⁵ 光年 ≈ 9.5×10¹⁷ km）仍有約 100 m 解析度；渲染採相機相對 floating origin。新增天體種類時以選填欄位擴充，不破壞既有契約。

## Phase 5：系外行星與適居帶

- **內容**：NASA Exoplanet Archive 資料、代表性系外系統、適居帶計算與視覺化。
- **契約預留**：`BodyKind` 屆時新增 `'exoplanet'`（Issue #8 已登記）；資料必須標示 `provenance`（多為 catalog／derived／illustrative）。

## Phase 6：銀河系與深空探索

- **內容**：銀河結構、星團、星雲、深空天體；多尺度場景切換。

## Phase 7：教育與互動功能

- **內容**：任務、測驗（題庫＋AI 出題）、導覽路線、分級解說（GDD §5）。

## Phase 8：效能最佳化與正式部署

- **內容**：bundle 拆分與 lazy loading、資源分級載入、PWA、Cloudflare Pages 部署、後端（Horizons 快取、DE440s）部署、E2E 擴充（Firefox、WebKit、觸控、螢幕閱讀器）。
- **驗收**：首屏 < 5 秒；Lighthouse PWA 可安裝；主要流程 E2E 全綠。

## 建議分工（各 Phase 共通）

| 成員 | 主要負責 |
| --- | --- |
| A | 架構、共用契約、整合、後端、AI、CI |
| B | 3D 渲染、場景、相機、地形 |
| C | 科學資料、星曆、天文運算、知識庫 |
| D | UI/UX、操作介面、品質驗證 |
