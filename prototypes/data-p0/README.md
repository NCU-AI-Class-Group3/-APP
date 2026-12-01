# prototypes/data-p0 — C 的 Phase 0 原型（天文資料、天文運算、RAG 檢索）

> 依 `docs/TEAM_WORKFLOW.md` §6.2 步驟 1 封存於此，**不進正式建置**（不在 `web/`、`server/` 的建置與 CI 範圍內）。
> 原始位置：本機隔離資料夾 `C-phase0-research`（commit `4ed646d`，作者 geoffreysugs）。
> 正式實作將於 Phase 1 起依 A 的介面寫入 `web/src/ephemeris/`、`server/app/astro/`、`server/app/rag/`。
> 本原型的依賴（astropy、skyfield、spiceypy、jplephem…）**未**加入 `server/requirements*.txt`；正式需要時開 Issue 給 A。

## 與正式介面（docs/INTERFACES.md）的對應

`schemas/` 是 Phase 0 開工前（尚無 A 的共同架構時）寫的提案，命名為 snake_case。正式介面以 A 的 `CelestialBody`／`StateVector`（camelCase）為準，對應如下：

| 原型欄位 | 正式介面 | 備註 |
|---|---|---|
| `names.zh_TW` / `names.en` | `name.zhTW` / `name.en` | |
| `category` | `kind`（`dwarf-planet` 用連字號） | 原型多了 `exoplanet`、`barycenter`，需 A 決定 |
| `external_ids.naif_id` | `naifId` | |
| `physical.radius_mean.value`（km） | `meanRadiusKm` | |
| `physical.gm.value`（km³/s²） | `gmKm3S2` | |
| `state.position_km` / `velocity_km_s` | `positionKm` / `velocityKmS`（`{x,y,z}`） | 原型為陣列 |
| `state.epoch.jd_tdb` | `epochJdTdb` | |
| `state.center_id` / `frame` | `centerId` / `frame` | 正式標準為日心 ICRF |
| `sources[]` | 尚無（TEAM_WORKFLOW §6.2-6：以 Issue 申請 `sources`） | |
| `precision_class`、`quality.missing_fields` | 尚無 | 建議一併以 Issue 提出 |
| RAG 結果 `metadata.sources[0].url` | `KnowledgePassage.sourceUrl` | |

## 原型內容

> 注意：`docs/06_INTEGRATION.md` 與部分文件撰寫時，C 誤以為正式 repo 是 `Midterm-Thematic-Proposal`（該處尚無分支），
> 因此提到「尚無 development/all」。正式 repo 為 `-APP`，分支與介面以 A 的 `docs/` 為準；06 的 API 提案已被 `docs/INTERFACES.md` §6 取代。

| 路徑 | 說明 |
|---|---|
| `docs/01_DATA_SOURCES.md` | 資料來源實測（端點、Key、CORS、格式、授權） |
| `docs/02_DATA_MODEL.md` + `schemas/` | 統一資料模型草案（JSON Schema + TypeScript） |
| `docs/03_COMPUTATION.md` | 單位、時間尺度、座標、Kepler vs Horizons、DE440s 驗證數據 |
| `docs/04_PIPELINE_POC.md` | 資料管線 PoC 與故障／快取處理 |
| `docs/05_RAG_PLAN.md` | RAG 架構與檢索 PoC 評估 |
| `docs/06_INTEGRATION.md` | 需要 A / B / D 確認的事項 |
| `docs/08_PROVIDER_MIGRATION_PLAN.md` | 正式 EphemerisProvider 移植計畫、與 B（PR #9）的科學資料相容性、八大行星整合條件 |
| `docs/07_REBUILD_LIMITS_LICENSES.md` | 不進 Git 資料的重建與完整性驗證、Kepler 未解誤差、授權確認狀態 |
| `data/kernels.manifest.json` + `scripts/verify_kernels.py` | NAIF 核心（含 de440s）下載來源、版本、雜湊與涵蓋期間；一鍵重建並驗證 |
| `astrocore/` | Python 原型套件 |
| `scripts/` | 探測、擷取、驗證、管線、RAG 評估腳本 |
| `tests/` | 離線 pytest（76 項） |
| `data/samples/` | 小型離線範例（可由腳本重建） |
| `data/reports/` | 實測報告 JSON |

## 使用

```powershell
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
$env:PYTHONUTF8 = "1"
.venv\Scripts\python -m pytest                       # 離線測試
.venv\Scripts\python scripts\probe_sources.py         # 需網路：探測資料來源
.venv\Scripts\python scripts\fetch_approx_elements.py # 需網路：JPL Table 1
.venv\Scripts\python scripts\validate_computation.py  # 需網路：數值驗證（會下載 de440s.bsp ~31 MB 到 .cache）
.venv\Scripts\python scripts\run_pipeline.py          # 需網路：產生 bodies.sample.json
.venv\Scripts\python scripts\eval_rag_poc.py          # 離線：RAG 檢索評估
```

## 科學原則

- 不捏造數據；每個數值帶單位、來源、精度等級。
- 近似 Kepler 軌道（`approximate_model`）只供展示，**不是**科學級星曆。
- 科學座標（km）不做任何展示縮放。
- 未確認授權的素材不納入。

## 致謝

NASA/JPL Solar System Dynamics（Horizons、Approximate Positions）；NASA NAIF（SPICE kernels）；
This research has made use of the NASA Exoplanet Archive, which is operated by the California Institute of Technology,
under contract with the National Aeronautics and Space Administration under the Exoplanet Exploration Program.
