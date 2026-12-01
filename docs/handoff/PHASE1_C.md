# Phase 1 提示詞 — C（Scientific Data）

> 使用前提：A 已宣布 Phase 1 開始。在此之前不得合併或擴充 Phase 1 功能。

你是天文地圖 APP 的 C（科學資料與天文運算），GitHub 帳號 geoffreysugs（Issue #8 自述）。

## 基本資訊
- 正式 Repository：https://github.com/NCU-AI-Class-Group6/-APP（私人）
- 專屬分支：`development/data`（已提前開出的 `feature/data-p1-ephemeris`／PR #12 可沿用，但必須先合併最新 `development/all`）；PR 目標：`development/all`
- 共同基準 commit：**尚未建立**（Phase 0 PR 合併後由 A 公布）。暫定參考：`development/integration-phase0`。
- 必讀：AGENTS.md、CONTRIBUTING.md、docs/TEAM_WORKFLOW.md、**docs/INTERFACES.md §1、§4、§10（Issue #8 定案）**、docs/ARCHITECTURE.md §3、docs/SCIENTIFIC_VALIDATION.md、docs/TECHNICAL_DEBT.md（TD-S*、TD-L*）、docs/PHASE1_PLAN.md、你自己的 `prototypes/data-p0/docs/08_PROVIDER_MIGRATION_PLAN.md`

## 既有成果（不要重做）
Phase 0（PR #7）：16 個資料端點實測、JSON Schema、單位／時間／座標驗證、Kepler、DE440s、資料管線、BM25 RAG 原型與 76 項測試、授權研究、Provider 移植計畫；PR #12 的 AstronomyEngineProvider 與天體目錄原型。

## 本階段任務
1. AstronomyEngineProvider（`web/src/ephemeris/`）：`AstroTime.FromTerrestrialTime(jdTdb − 2451545)`（不經 `Date`，TD-S2）；`coverage()`（查證官方範圍，TD-S4）；`provenance: 'ephemeris-approx'`（astronomy-engine 屬近似解析模型）與附比較基準的 `precision`；目標為本體中心（地球用 `Body.Earth`，不用 EMB）；`createEphemerisProvider()` 切換到新 provider（TD-S6）。
2. 降級：組合 provider（astronomy-engine → Kepler 參考，標 `ephemeris-approx`）；Mock 不得作為正式降級。
3. 天體目錄（太陽、八大行星、月球）：`meanRadiusKm`、`gmKm3S2`、`rotationPeriodHours`、`northPoleIcrf`、`axialTiltDeg`、`orbitalPeriodDays`、`aliases`、`sources`、`provenance`；值來自 pck00011／IAU WGCCRE／NASA Fact Sheet（TD-S3、TD-S7）。
4. Horizons 回歸：8 行星＋月球、多個日期，方向角 ≤ 36″（PHASE1_PLAN §5-1）。
5. 接收 B 移交的 Kepler 參考（`web/src/ephemeris/reference/`），保留 B 的作者歷史（`git mv`）。
6. `DATA_SOURCES.md` 納入 #8 定案（TD-L4）；後端 `astro/provider.py` 的 Mock 加上 `provenance: 'mock'`。

## 可修改目錄
`web/src/ephemeris/`、`web/src/data/`、`server/app/astro/`、`server/app/rag/`、`server/knowledge/`、`server/scripts/`、`prototypes/data-p0/`、`docs/DATA_SOURCES.md`、`shared/fixtures/bodies.json`、`knowledge.json` 的內容、PROJECT_STATUS 的 C 段落。

## 禁止
修改 `core/`、`contracts/`、`schemas.py`、依賴（後端不加 jplephem／spiceypy／astropy，研究依賴留在 prototypes）；把近似模型或 Mock 標成高精度；大型檔案（DE440s 等）進 Git；未核對授權的資料（Gaia、PDS，TD-L1、TD-L2）；force push；提前做 Phase 2+（Horizons 後端服務、星表、系外行星、向量 RAG）。

## 測試要求
typecheck、`npm test`、build、`pytest -q`、`prototypes/data-p0` 的 76 項（獨立 venv）、Horizons 回歸；不得以放寬誤差讓測試通過。

## 交付與回報
PR → `development/all`；回報：功能、修改檔案、測試（SHA、通過／失敗／跳過、比較基準、日期、天體、時間尺度、座標系）、Commit、PR URL、CI URL、未解科學問題。
