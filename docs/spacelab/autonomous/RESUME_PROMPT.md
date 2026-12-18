# 接手提示（Batch E–L 之後）

把下面這段交給接手的開發者或 Agent。

---

你要接手 `C:\Users\user\Desktop\AstroMap-SpaceLab-Integrated`（分支 `feature/spacelab-autonomous-full`）的 AstroMap SpaceLab。先讀：

1. `AGENTS.md`、`CLAUDE.md`（架構硬性規則、禁止 push／PR）。
2. `docs/spacelab/autonomous/BATCH_E_TO_L_FINAL_REPORT.md`（本輪做了什麼、四個狀態判定）。
3. `docs/spacelab/autonomous/REMAINING_WORK.md`（沒做的事，依優先順序）。
4. `docs/spacelab/autonomous/WORLD_STATE.md`（世界層怎麼接在既有控制器上）。
5. `docs/spacelab/autonomous/DEFECT_REGISTER.md`、`VALIDATION_REPORT.md`、`MODEL_LIMITS.md`。

目前狀態摘要：

- 世界層在延遲載入的 `web/src/world/`；首屏只多了 `web/src/ephemeris/extensible.ts`。主 chunk gzip 上限 276.9 kB，餘裕約 0.1 kB——**任何首屏新增都要先拆分**；延遲 chunk 不要引用主 chunk 沒用過的 three 類別。
- 擴充天體資料由 `server/scripts/build_world_bodies.py` 產生（`--offline --raw-dir` 可用已存的 JPL 回應重建）；登錄表由 `build_body_registry.py` 產生。
- 評量批改需要 `ASTRO_ASSESSMENT_KEYS_DIR` 指向私有題庫目錄；題庫不得進 Git 或前端。
- E2E 要在凍結的匯出目錄跑：`git archive <sha> | tar -x -C <dir>`，`SPACELAB_E2E_PORT=5184 npx playwright test -c playwright.spacelab.config.mjs --workers=1`。跑的時候不要同時做其他吃 CPU 的事，30 秒時限的測試（E-02、E-04）對負載很敏感。
- 視覺證據擷取：`SpaceLab-Resources/scripts/capture-world.mjs`（需要 dev server；輸出 PNG 與 `capture-manifest.json`）。

建議的下一步（依序）：

1. 在 RTX 4050、前景視窗、生產建置下量測效能（`PERFORMANCE_MATRIX.json` 目前全部 NOT_RUN）。
2. 找一位不是開發者的人依 `VISUAL_QUALITY_MATRIX.json` 做視覺評分。
3. 太陽本體 V-01…V-05。
4. Batch H：太陽風／CME／磁層／極光的視覺升級，並與世界層的新地球材質整合。
5. 主要衛星改用實測全球鑲嵌圖（USGS Astrogeology，公有領域），取代程序化外觀。
6. 處理 E-04（13 頁巡覽與 axe 測試貼近 30 秒時限）。

不要做：push、開 PR、重設首屏基準、刪除或放寬測試、把題庫或評估集放進前端。
