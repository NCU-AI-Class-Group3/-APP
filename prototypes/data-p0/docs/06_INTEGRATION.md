# 06 — 跨模組整合待確認事項

> 共同 repo 目前只有 `main` 與 `feature/ui-p0`，尚無 `development/all`、`development/data`，也沒有 ARCHITECTURE.md / CLAUDE.md / AGENTS.md。以下皆為 C 的**提案**，不自行決定後端或資料庫框架。

## 需要 A 確認

| 項目 | C 的提案 |
|---|---|
| 共用資料格式 | 採用 `schemas/*.schema.json` / `types.ts`（DRAFT 0.1）或由 A 改寫後成為正式版 |
| 後端資料服務 | `GET /api/bodies`、`GET /api/bodies/{id}`、`GET /api/ephemeris?body=mars&center=sun&utc=2026-12-01T00:00:00Z&frame=ICRF`（回傳 EphemerisState） |
| 外部 API 呼叫位置 | 一律後端（Horizons、Exoplanet Archive、NAIF 實測無 CORS；NASA API Key 不可外洩） |
| 快取與更新 | 見 04：Horizons 30 天、Exoplanet 7 天、NAIF 永久；過期失敗回傳 stale |
| API Key 管理 | 環境變數（見 `.env.example`），不進 Git |
| 技術棧 | C 的科學運算目前是 Python（Astropy/Skyfield/spiceypy 生態最完整）。若後端為 Node，建議：Python 產生靜態 JSON／小型 Python 服務，或把輕量函式（單位、時間、Kepler）移植為 TS |
| RAG 介面 | 見 05 §8 `search()` |
| 新增依賴 | astropy、skyfield、spiceypy、jplephem、numpy、requests、jsonschema、pytest（皆開源免費） |

## 需要 B 確認

- 天體 ID：`sun`, `mercury`…`neptune`, `moon`, `exoplanet:*`
- 位置／速度：`position_km`、`velocity_km_s`，**未縮放**；B 自行在渲染層做 log 或線性縮放
- 座標系：ICRF（赤道）或 ECLIPJ2000（黃道）；建議 3D 場景用 ECLIPJ2000（行星大致在 XY 平面）。注意 three.js 為 Y-up，需 B 決定軸對應
- 時間：`epoch.jd_tdb` 為準
- 天體半徑：`radius_equatorial / radius_polar`（km），可做扁球
- 自轉：`rotation_period_sidereal`（d）＋`rotation_retrograde`；自轉軸方向（IAU 極軸 RA/Dec）Phase 1 補
- 貼圖／地形：Phase 0 **尚無已驗證授權**的貼圖，B 先用占位素材並標示

## 需要 D 確認

- 資訊面板欄位：中英名、分類、平均半徑、質量、表面重力、自轉、公轉、距太陽距離、來源、資料日期、精度等級
- 搜尋／篩選：`names.zh_TW / en / aliases`、`category`、`system_id`
- 資料來源顯示：`sources[].title + url + retrieved_at`
- 精度標示：`precision_class` → 建議徽章「高精度星曆／目錄值／推導值／近似模型」
- 錯誤狀態：`stale: true`（離線舊資料）、`missing_fields`（顯示「無資料」而非 0）、`quality.notes`（如「最小質量」）
- D 的 mock 中 `distAU` 是固定值；真實距離會隨時間變，建議改由 EphemerisState 計算
