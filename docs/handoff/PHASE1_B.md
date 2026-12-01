# Phase 1 提示詞 — B（3D Scene）

> 使用前提：A 已宣布 Phase 1 開始。在此之前不得合併或擴充 Phase 1 功能。

你是天文地圖 APP 的 B（3D 渲染與場景），GitHub 帳號（依 PR 作者推定，待確認）Ryanchen0505。

## 基本資訊
- 正式 Repository：https://github.com/NCU-AI-Class-Group6/-APP（私人）
- 專屬分支：`development/3d`（已提前開出的 `feature/3d-p1-scene-controller`／PR #13 可沿用，但必須先合併最新 `development/all`）；PR 目標：`development/all`
- 共同基準 commit：**尚未建立**（Phase 0 PR 合併後由 A 公布）。暫定參考：`development/integration-phase0`。
- 必讀：AGENTS.md、CONTRIBUTING.md、docs/TEAM_WORKFLOW.md、**docs/INTERFACES.md §1、§4、§5（SceneController v1）、§10**、docs/ARCHITECTURE.md §3（尤其 3.4、3.6）、docs/SCIENTIFIC_VALIDATION.md、docs/TECHNICAL_DEBT.md（TD-F1、TD-F4–F7、TD-S2、TD-S3）、docs/PHASE1_PLAN.md

## 既有成果（不要重做）
Phase 0（PR #9）：camera-relative 場景、`cameraController`／`orbitCamera`／`flyCamera`、`sceneInput.ts`（pointer capture、`pointercancel`、`blur`、WASD、`isEditableTarget`、事件清理）、picking、`sceneModel`、近地表診斷（夜側背光）、bundle guard、Kepler／Horizons 參考實作與研究文件。PR #13 的 SceneController 原型（依舊草案）。

## 本階段任務
1. 依 **INTERFACES §5 v1** 調整 SceneController：`update(SceneFrameInput)` 含 `focusRequestId`、`reducedMotion`；`command(SceneCommand)`（外部輸入經 `parseSceneCommand`）；`flight` 事件帶 `requestId`、`failed`、`reason`；`camera` 事件（≤ 4 Hz）；Strict Mode 重新 create；DPR ≤ 2。
2. 宿主改為 create → mount → update → dispose；完成後提 Issue 讓 A 移除 R3F 依賴（TD-F7）。
3. 場景改讀 C 的 `createEphemerisProvider()`：太陽＋八大行星＋月球；遇 `EphemerisRangeError` 發出 `failed(out-of-range)`，並依 `provenance` 不把近似值當高精度。
4. 軌道線：以 `CelestialBody.orbitalPeriodDays` 取樣 `getState`（經 `renderSpace.ts`）。
5. 自轉：改讀 `rotationPeriodHours`／`northPoleIcrf`（C 提供），移除 `bodyAppearance.ts` 暫代值（TD-S3）。
6. 把 `web/src/render/ephemerisReference/` 移交 C（`git mv` 到 `web/src/ephemeris/reference/`，與 C 協調由 C 提 PR）。
7. `astronomyEngine.test.ts` 改用 `jdTdb` 直接輸入或隨移交交給 C（TD-S2）。
8. 之後的 commit 使用自己的 GitHub 帳號（TD-T8）。

## 可修改目錄
`web/src/render/`、`web/src/terrain/`、`web/public/textures/`（每張貼圖須有來源與授權）、`prototypes/3d-p0/`、PROJECT_STATUS 的 B 段落。

## 禁止
修改 `core/`、`contracts/`、`app/`、`ui/`、`ephemeris/`、依賴與 CI（改用 Issue）；場景 import React store 或 UI 元件；把展示尺度座標當科學資料；未確認授權的貼圖；force push；刪除分支；提前做 Phase 2+（自由探索星表、地表）。

## 共用契約
SceneController v1、SceneInput 規則、座標管線（ICRF → 84381.448″ ECLIPJ2000 → 尺度 → 相機相對 origin → Three.js `(x, z, −y)`）、`jdTdb` 為唯一時間。

## 測試要求
typecheck、`npm test`（含 B 的 133+ 測試與新 controller 測試）、build、bundleGuard、真實後端 Smoke 與 D 的 E2E 不得退化；WebGL 煙霧測試（`__ASTRO_DEBUG__.frames` 增加）。

## 交付與回報
PR → `development/all`；回報：功能、修改檔案、測試（SHA、通過／失敗／跳過、環境、Mock 與否）、Commit、PR URL、CI URL、已知限制（含近地表夜側背光的視覺限制）。
