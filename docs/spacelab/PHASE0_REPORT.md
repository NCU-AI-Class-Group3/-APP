# PHASE0_REPORT — AstroMap SpaceLab Phase 0

日期：2026-12-17｜工作分支：`docs/spacelab-p0`（本機 worktree `C:\Users\user\Desktop\AstroMap-SpaceLab`，自 `origin/release/v0.2.0-beta` `e1339c2` 建立）｜代表成員：D。**本階段只做研究、量測與規劃，未改任何正式程式碼；未 push、未合併、未部署、未進入 Phase 1。**

## 1. 結論：Phase 1 判定 = **CONDITIONAL GO**

可行性高（現有架構乾淨、RTX 4050 對程序化太陽有餘裕），但以下條件滿足後才開工：
1. 負責人確認基準分支（見 §2）與 SpaceLab／主 ROADMAP 的 Phase 編號對映；
2. 負責人或授課者對照中文講義內文，核對 CURRICULUM 的「待核」項（本次無法讀取中文內文，見 §3）；
3. 同意 Phase 1「零新相依、零外部素材」的範圍與 ROADMAP §3.6 的驗收定義（含主觀畫質評分需人工覆核）；
4. 未能分析的參考（3 個 Rendering 展示頁、Asteria 互動示範、未抽樣影片）若負責人認為關鍵，需另行檢視。

## 2. Git／PR／CI／版本基準
| 項目 | 事實（2026-12-17 讀自 `git`／`gh`） |
| --- | --- |
| 正式 repo | **`NCU-AI-Class-Group3/-APP`**（P0.1：組織由 Group6 改名為 Group3，僅更名；本機 clone 的 remote 仍顯示舊名 `Group6`，GitHub 會轉址，不在本次修改範圍；repo 內 `AGENTS.md` 等仍寫舊名，屬正式檔案，本輪不動） |
| 分支結構 | `main`（226e008）← `development/all`（d3ec9c9）← 模組分支；符合 AGENTS §5 |
| 最新整合 | PR #30「release: Astro Map v0.2.0-beta candidate」，**OPEN**，目標 `development/all`，`MERGEABLE`，4 個 CI job（web、server、docker＋HTTP smoke、e2e）**全 SUCCESS**；`release/v0.2.0-beta`＝`e1339c2`，領先 `development/all` 48 commit |
| 其他開啟 PR | #22、#25、#26、#27（3D P1.1，CI 綠）、#23／#21／#28／#29（Draft） |
| 已合併 | #31（UI 參考資料面板）進 release；#24、#18 進 development/all |
| 本次基準 | 選 `release/v0.2.0-beta`（含最多已通過 CI 的功能）。**這是我的判斷，需負責人確認**：若 #30 尚未合併，SpaceLab 的 PR 目標應是 `development/all`，並在 #30 合併後 rebase |
| 本機現況 | 桌面有 5 個 AstroMap 工作樹，分支各異（`scratch/ui-p2a-plan`、`feature/3d-p1.1-fixes`、`trial/p2a-qa-round2`…）；本次不動它們，另開 worktree。`astronomy-map` 有一份未追蹤的 `docs/ui/PHASE2A_AI_UI_PLAN.md`（他人工作，未碰） |
| 規範讀取 | 讀了 AstroMap 的 `AGENTS.md`（A/B/C/D 分工、目錄權限、不得改共用契約、不得 push／合併）。**注意**：本任務訊息夾帶的 `CLAUDE.md`／`AGENTS.md` 內容屬於另一個專案（CampusFlow 校園智食，Phase 結束要更新 `VALIDATION.md`／`HANDOFF.md` 等），與 AstroMap 的文件結構不符；我以 AstroMap repo 內的規範為準，該 CampusFlow 規範的共通精神（不捏造、不 push、停在 Phase 邊界）一併遵守 |

## 3. 架構審查摘要（詳見 TECHNICAL_DESIGN §1）
**可沿用**：`core/`（float64、儒略日、單位後綴）、`ephemeris/`、`renderSpace.ts`、`sceneLogic.ts`、契約與 store。**可擴充**：`sceneController.ts`（加 `BodyVisual` 註冊點）、`visualTextures.ts`（保留為降級）。**可重構（Phase 2）**：單一 916 KB chunk 的動態 import 拆分。無需重寫。目前太陽只是單色球＋光暈，與目標差距很大（截圖在 `screenshots/`）。

## 4. 教材需求（詳見 CURRICULUM）
四份講義 94 頁（31＋19＋20＋24，頁數與任務描述相符）對應八大模組：太陽內部、大氣、磁場、太陽風與日球層、地球磁層、地磁擾動與極光、電離層、太空天氣；優先級 P0＝太陽三模組。每模組有頁碼、目標、互動、物理模型、驗收與 `concept／approx／observed／simulated` 標示。
**限制（如實）**：講義中文內文用嵌入字型，`pdftotext` 抽不出中文，也沒有 `pdftoppm` 可轉圖；只取得英文標籤、數值與圖說。故學習目標是依這些線索＋天文常識擬定，**未逐頁對照中文**，已列待核清單。`scientific-papers/` 目錄為空。

## 5. 技術選型（詳見 TECHNICAL_DESIGN §3）
主線：**Three.js＋WebGL2＋程序化 GLSL**，體積效果半解析度，Blender 只烘不可即時的靜態資產；WebGPU 延到 Phase 3 後評估。
視覺參考：8 個影片＋1 張圖＋12 個連結中，我目視了 **7 部影片各 1 張影格**（ESO 太陽 4K、SDO 十年、日冕環、快速太陽風、極光、CME、太空天氣）；**未看**慢速太陽風影片與日冕環 HD 圖；**未開啟** Abyss／Strata／Asteria，只讀了 Afterlight 技術文章的摘要。「GPT-6.3」是否為這些作品的名稱／版本我**無法驗證**，故不以其為驗收門檻。

## 6. 效能實測（詳見 PERFORMANCE_BASELINE）
- 機器：ASUS TUF A16、RTX 4050 Laptop 6 GB＋AMD 740M、AC 供電、Chrome 158。
- **重大發現**：Chrome 預設用 **AMD 內顯**。第一輪量測無效並已作廢（也因場景未真正飛到太陽）；修正後以 `--force_high_performance_gpu` 確認 renderer 為 RTX 4050 再測。登錄檔 GPU 偏好設定被自動模式拒絕，未更動系統設定。
- 結果：現況 1080p 約 490–610 FPS（幀時間 1.6–2.0 ms，P99 ≤ 4.2 ms）；4K 約 487–613 FPS，與 1080p 幾乎相同 → 現場景 CPU 端受限，對 Phase 1 無外推價值。
- 著色器微基準（RTX 4050）：全螢幕 8 octave fBm 1080p 1.3 ms／4K 3.6 ms；4 通道 1080p 3.6 ms／4K 13.4 ms。→ 程序化表面預算充裕，日冕體積步進是主要風險，需 Phase 1 實測。
- 未量測：GPU pass 時間、draw call、熱降頻、電池模式、多次重複的信賴區間。

## 7. 文件成果
`docs/spacelab/`：PHASE0_REPORT.md、CURRICULUM.md、TECHNICAL_DESIGN.md、PERFORMANCE_BASELINE.md、ROADMAP.md；另有 `screenshots/`（2 張 1080p 基準截圖）與 `data/`（量測原始 JSON、量測腳本、微基準 HTML；`…-INVALID-…` 為作廢輪，保留以示過程）。**均尚未 commit。**

## 8. 測試結果（實跑）
在 worktree（`e1339c2`）：`npm ci`；`npm run typecheck` 通過；`npm test` → **29 檔、334 測試全數通過**（25 s）；`npm run build`（含 typecheck）成功。未執行：server `pytest`、Playwright E2E、docker smoke（本階段未改程式，沿用 PR #30 的 CI 全綠結果，那是 GitHub 上的結果，非我本機重跑）。

## 9. API 成本
**無法可靠監控 USD 成本**：本環境走組織自有的 API 通道，用量工具回報「方案限額不適用」，且不提供金額。僅知本 session 目前 context 約 13.2 萬 token（400K 視窗的 33%）。我以控制範圍替代：只讀必要檔、講義只抽文字、影片只取 7 張縮圖與 1 張聯絡表、僅 1 次網頁抓取、未啟用子 agent。**我不能保證未超過 USD 4／5**，請以帳務後台為準。

## 10. 主要風險
1. 日冕體積渲染成本與畫質達標難以預判（最大不確定性）。
2. 雙 GPU 筆電預設走內顯——使用者端效能可能遠低於實測。
3. 講義中文未核對 → 教學內容可能偏離授課重點。
4. 畫質評分為主觀；需人工覆核。
5. 5 個桌面工作樹與多個開啟 PR，整合衝突與基準漂移風險。
6. 部分物理參數（IAU 自轉軸、肢體昏暗係數、Shue 模型參數、極光橢圓模型）尚待查證出處與授權。
7. 效能數字為單機、單次、解除垂直同步的結果。

## 11. 需負責人決策
(1) 基準分支與 PR 目標；(2) SpaceLab 與主 ROADMAP 的 Phase 編號；(3) 是否由 D 或授課者核對中文講義；(4) 是否使用查證後的 NASA／ESO 觀測資料；(5) 是否審查本階段文件並同意 commit 到 `docs/spacelab-p0`（目前未 commit）。

## 12. P0.1 審查修正紀錄（2026-12-17）
審查結論 CONDITIONAL GO；保留 commit `985d8d6`，在 `docs/spacelab-p0` 新增修正 commit。負責人決策已回填：基準 `e1339c2`（`release/v0.2.0-beta`）、SL-P 獨立編號、ChatGPT 協助核對中文講義（**核對結果尚未回填，CURRICULUM 待查證項仍有效**）、NASA／ESO 資料經來源與授權查證後可用、保留 Three.js＋WebGL2＋GLSL 並暫緩 WebGPU。
修改：①Repo 名稱與基準（本文件 §2）；②CURRICULUM：階段對應、Parker Solar Probe 日期與距離基準、Requirement ID 與補充內容（附錄 A）；③TECHNICAL_DESIGN §7：獨立 2D 降級、GPU 資源生命週期、動態解析度防震盪、體積渲染遮擋與混合、資料授權流程；④ROADMAP：畫質門檻提高（核心 ≥ 4、加權平均 ≥ 4、全項 ≥ 3）、新增連續動畫／360° 環繞／跨尺度縮放與人工覆核、P1 拆 P1A–P1E（$4／$4／$6／$3／$3，候選上限 $20）；⑤PERFORMANCE_BASELINE §6.1：≥ 3 輪×30 s、10 分鐘穩定性、完整記錄欄位，並聲明簡易場景數字不得外推。
**原始測試資料與歷史 commit 未更動；未重新量測、未做額外研究。**
**本輪成本**：無法自動取得 USD 金額（同 §9）；本輪僅改 Markdown、無影片／PDF 讀取與網頁抓取，範圍已縮小，但**無法保證**低於 USD 1 目標，請以帳務後台為準。
**剩餘風險**：中文講義核對未回填；物理參數仍待查證（TECHNICAL_DESIGN §7.6）；$20 預算為候選值且成本不可自動監控；日冕體積渲染成本仍是最大不確定性；Phase 0 的效能基線為單機單輪、缺 Draw Calls／Triangles／GPU pass 時間；本機 5 個工作樹與開啟中的 PR 有整合風險。

**Phase 0 與 P0.1 到此停止，等待驗收。**
