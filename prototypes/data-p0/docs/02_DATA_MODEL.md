# 02 — 天文資料模型草案（DRAFT 0.1，待 A 確認）

檔案：`schemas/celestial-body.schema.json`、`schemas/ephemeris-state.schema.json`（JSON Schema 2020-12）、`schemas/types.ts`（TypeScript 對應）。
範例：`data/samples/bodies.sample.json`（15 個天體，全部通過 Schema 驗證）。

## 設計原則

1. **ID**：小寫 slug，與 D 原型 mock 相容（`sun`、`earth`、`moon`）；其他恆星系統加前綴（`exoplanet:trappist-1-e`、`star:trappist-1`）。外部 ID 另存於 `external_ids`（NAIF ID、Horizons command、Exoplanet Archive 名稱、Gaia source_id）。Gaia source_id 以**字串**保存（超過 JS 安全整數 2^53）。
2. **每個數值都是 Quantity**：`{value, unit, source_ref, precision_class, method?, uncertainty_*?}`——單位明確、可追溯來源。
3. **精度等級**（`precision_class`）強制標示：
   - `high_precision_ephemeris`：JPL Horizons / DE440 / SPICE
   - `catalog_value`：官方目錄量測值
   - `derived`：由其他值計算（例：質量 = GM / G）
   - `approximate_model`：近似 Kepler 軌道，**僅能展示**
   - `display_only`：純視覺
4. **科學座標與展示比例分離**：`position_km` 永遠是 km、未縮放；模型中沒有任何 scene/scale 欄位（測試會檢查）。縮放由 B 的渲染層負責。
5. **標準曆元**：`epoch.jd_tdb`（TDB 儒略日）；同時提供 `utc_iso`、`jd_utc`、`jd_tt` 方便顯示。
6. **座標系**：`ICRF`（J2000 平赤道）或 `ECLIPJ2000`（J2000 平黃道，交角 84381.448″）。系外行星軌道為 `SKY_PLANE`（觀測者天球平面）。
7. **來源與授權**：`sources[]` 必填，含 `url / retrieved_at / license / citation`。
8. **缺值**：不填 0 或猜測值；欄位直接省略並列入 `quality.missing_fields`；資料限制寫入 `quality.notes`（例：「質量為 M sin i 最小質量」「Earth 軌道要素其實是地月質心」）。
9. **貼圖／地形**：`media.textures/terrain[]` 每筆必須有 `license` 與 `license_verified`。

## 欄位對照（需求 → 模型）

| 需求 | 欄位 |
|---|---|
| 天體唯一 ID | `id`, `external_ids` |
| 中英文名稱 | `names.zh_TW`, `names.en`, `names.aliases` |
| 分類 | `category`, `subcategory` |
| 所屬恆星系統／母天體 | `system_id`, `parent_id` |
| 質量、半徑、表面重力 | `physical.mass / gm / radius_mean / radius_equatorial / radius_polar / surface_gravity` |
| 自轉週期 | `physical.rotation_period_sidereal`（d）+ `rotation_retrograde` |
| 公轉週期、軌道參數 | `orbit.*`（model、frame、center、a、e、I、Ω、ϖ、L、rates、valid range） |
| 位置與速度 | `state.position_km`, `state.velocity_km_s` |
| 座標系統 | `state.frame`, `orbit.frame` |
| 資料單位 | 每個 Quantity 的 `unit` |
| 時間戳記 | `state.epoch`, `updated_at`, `sources[].retrieved_at` |
| 來源與引用 | `sources[]` |
| 貼圖／地形來源 | `media.textures`, `media.terrain` |

## 待 A 決定

- 正式 Schema 放置位置與命名（是否用 zod / pydantic 產生）
- `schema_version` 策略與破壞性變更流程
- 後端 API 形狀（建議見 06）
