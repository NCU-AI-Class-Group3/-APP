# 04 — 最小資料管線 PoC

```
官方來源 ─► 擷取（重試/逾時） ─► 欄位驗證 ─► 單位標準化 ─► 統一 JSON（Schema 驗證） ─► 本機快取
NAIF PCK/GM          naif.py                     pipeline.py          units.py          schemas/*.json          .cache/
JPL Table 1          fetch_approx_elements.py
JPL Horizons         horizons.py（解析 $$SOE）
Exoplanet Archive    exoplanets.py（TAP）
```

執行：`python scripts/run_pipeline.py` → `data/samples/bodies.sample.json`（約 84 KB）

## 實際結果（2026-12-01 執行）

- 天體 15 個：太陽、八大行星、月球、5 顆系外行星（TRAPPIST-1 e、Proxima Cen b、51 Peg b、HD 209458 b、Kepler-452 b）
- Schema 錯誤：**0**；找不到的系外行星：0
- 自動標記的資料限制（例）：
  - Proxima Cen b：質量為最小質量（M sin i）；半徑為 Archive 計算值
  - 51 Peg b：半徑為 Archive 計算值（非凌日行星）
  - Kepler-452 b：質量由質量－半徑關係推得
  - Earth：軌道要素為地月質心；Moon：無平均軌道要素（`missing_fields: ["orbit"]`）

## 欄位驗證

- Horizons：檢查 `signature.version`、單位必須為 KM-S、參考座標必須可辨識、每列 8 欄、數值必須有限、速度 < 1000 km/s（防單位錯誤）
- Exoplanet：`pl_name`、`hostname` 必填，否則拒絕；其他缺值列入 `missing_fields`，**不補猜測值**
- 統一 JSON：JSON Schema 驗證（單位白名單、ID 格式、必填來源）、ID 不可重複

## 快取與故障處理（pytest 已測）

| 狀況 | 行為 | 測試 |
|---|---|---|
| 快取在 TTL 內 | 直接回傳，不打 API | `test_cache_fresh_hit_does_not_refetch` |
| 快取過期＋來源離線 | 回傳舊資料並標記 `stale: true` | `test_cache_expired_and_source_down_returns_stale`、`test_offline_falls_back_to_stale_cache` |
| 無快取＋來源離線 | 拋 `SourceUnavailable`（呼叫端可改用近似模型並標示） | `test_no_cache_and_source_down_raises` |
| 逾時 / 503 | 指數退避重試 2 次 | `test_fetch_retries_then_succeeds` |
| 格式異常回應 | 拒絕且**不寫入快取** | `test_malformed_response_is_not_cached` |
| 快取檔損毀 | 視為不存在並重抓 | `test_corrupt_cache_file_is_ignored` |
| Horizons 錯誤訊息、缺區塊、單位錯、欄數錯、NaN、未知版本 | 拋 `HorizonsError` / 警告 | `test_parse_*` |

TTL 提案：Horizons 30 天（過去日期星曆不變，TTL 只為吸收 DE 版本更新）、Exoplanet Archive 7 天（更新頻率未驗證）、NAIF 核心永久（檔名即版本）。

## 離線範例資料

只保存小型、可重建的檔案：
- `data/samples/bodies.sample.json`（衍生 JSON，含來源與授權欄位）
- `data/samples/jpl_approx_elements_table1.json`（16 列數字＋引用）
- `tests/fixtures/horizons_mars_*_20261201.json`（2 個 Horizons 回應，約 5 KB）

`de440s.bsp`（31 MB）與其他 NAIF 核心**不進 Git**，由 `astrocore.naif.ensure_kernel()` 下載。
