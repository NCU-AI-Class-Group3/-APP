# 2026-12-22 輪：兩個 P0 修復與 E–L 推進報告

狀態字只用 PASS／PARTIAL／FAIL／NOT_RUN／BLOCKED。整體維持 **RELEASE_BLOCKED**（條件見第 8 節，本輪沒有解除）。

## 1. 範圍與環境

| 項目 | 值 |
|---|---|
| 起始 SHA | `dcfc7fcaf5326c3ee8c84790b12baf9066c337a5`（＝當時的 `origin/main`） |
| 受測程式碼 SHA | `77159e791473be1215324f793fd349b134bc4cca`（之後只有文件） |
| 分支 | `claude/peaceful-edison-6cy3bw` |
| 執行環境 | Linux 雲端容器，4 核、15 GB；Node 22.24、Python 3.13、Chromium 159；**沒有 GPU**，所有畫面都是 SwiftShader 軟體渲染 |
| 沒有的東西 | Ollama、Gemini 金鑰、RTX 4050／5070、原開發者的 Windows 路徑與素材資料夾 |

## 2. 兩個 P0

### BUG-01 搜尋不到擴充天體：PASS（`e7b7d80`）

- **重現**：冷啟動後在搜尋框輸入「木衛二」或 Europa，顯示找不到，清單只有 10 個天體。
- **根因**：擴充目錄（40 個）由延遲載入的世界模組補進同一個 `provider` 物件。UI 以 `useMemo(…, [provider])` 快取清單，物件參考沒變，清單就永遠不更新。目錄載入失敗也沒有重試。
- **修復**：`provider.subscribe` 通知目錄變更，清單、搜尋、導航訂閱同一份；載入中與失敗有說明，失敗自動重試（2→30 秒）。
- **驗收**：`catalogSync.test.tsx`、`e2e/catalog.spec.mjs`（冷啟動先輸入、第一次載入失敗後恢復、別名）。

### BUG-02 切換展示↔真實尺度後相機跑掉：PASS（`c82b69f`）

- **重現**：木星近景切到真實尺度，環繞時木星突然變大一倍；自由飛行時直接貼到木星表面（1,398 km），畫面只剩一片橘色。
- **根因**：相機距離以場景單位保存。兩種尺度的半徑公式不同（展示為對數、衛星距離 ×40），切換後同一個數字代表完全不同的位置，也沒有換算錨點。
- **修復**：切換的同一幀換算相機。環繞以焦點天體為錨，保留半徑倍數距離；自由飛行以畫面上最大的天體為錨，方向不變。沒有改任何物理數值，也沒有放大真實尺度的天體。策略見 `docs/ARCHITECTURE.md` §3。
- **驗收**：`scaleSwitch.test.ts`（含隨機機位往返）、`e2e/scale.spec.mjs`。同視角對照：`evidence-1222/bug02-scale-before-after.jpg`（每組左為展示、右為真實）。

## 3. E–L 進度

| 批次 | 狀態 | 本輪完成 | 沒做／限制 |
|---|---|---|---|
| E 探索與導航 | PASS（軟體渲染） | 單一導航狀態（預覽／執行中／抵達／取消／失敗）；改道時舊航程標示已取消並說明改去哪裡（EL-32）；返回與書籤還原確切機位；煞停不宣稱抵達 | 沒有真人長時間操作 |
| F 太陽與行星外觀 | PARTIAL | 修好低畫質 Hα／EUV 的規則網點（疊加球細分不足，穿到表面底下）；巡看 18 個天體／波段 | V-01～V-05 日冕紋理沒有動；天體外觀沒有獨立評分 |
| G 天體目錄 | PARTIAL | 冥衛二～五的軌道錯誤（下方說明）；泰坦、凱倫、海衛八補同步自轉 | 鬩神星、妊神星、鳥神星半徑仍為示意；衛星貼圖仍為程序化 |
| H 日地事件 | PASS（軟體渲染） | 主世界事件時間軸：定位、播放／暫停、倒轉；與實驗頁共用同一事件、參數與時間 | 粒子尺度動畫仍只在實驗頁 |
| I 行星環境 | PARTIAL | **火星沙塵暴**一個完整模組：強度、開始／暫停／倒轉、時間軸、讀值與公式說明、畫面同步 | 地球大氣日夜、木星雲帶、其他環境都沒有做；助教不讀沙塵狀態 |
| J 課程 | PASS（軟體渲染） | 15 個課程實驗可帶到主世界對應的天體、視角、事件階段；返回後步驟與預測保留 | 沒有新增觀測資料 |
| K 助教 | PARTIAL | 多步驟計畫（預覽／確認／取消／復原）、指代、預測題不動實驗、物理量計算、操作宣稱查核（EL-23） | K3 語義品質 **NOT_EVALUATED**：本機沒有模型；規則式測試不能代表 LLM 品質 |
| L 效能與穩定 | PARTIAL | 整頁蓋住場景時停止繪製；資源釋放測試；真 GPU 量測腳本 | GPU 數字 NOT_RUN（第 6 節） |

**冥王星小衛星**：目錄原本以冥王星本體為中心取單一曆元的吻切要素，但它們繞的是冥王星—凱倫質心，冥王星自己的擺動污染了結果。

| 衛星 | 修正前週期（日） | 修正後 | 文獻 |
|---|---|---|---|
| 冥衛五 Styx | 69.02 | 20.162 | 20.162 |
| 冥衛二 Nix | 27.05 | 24.855 | 24.855 |
| 冥衛四 Kerberos | 32.64 | 32.168 | 32.168 |
| 冥衛三 Hydra | 28.80 | 38.202 | 38.202 |

新值由 JPL Horizons 2000 日的質心向量擬合（`server/scripts/build_world_bodies.py`）。用擬合區間以外的兩個日期對照 Horizons 位置，8 組誤差都小於 3%。

**三個指定反例**（無 Ollama、無 Gemini 金鑰、雲端關閉）：木衛二→母行星→回原位、先不要改實驗預測 Bz、切真實尺度後問日地距離，都有自動測試（`assistant/plan.test.ts`、`e2e/navigation.spec.mjs`、`server/tests/test_tutor_k_autonomous.py`）且 PASS。

## 4. 測試結果（最終程式碼）

| 項目 | 結果 |
|---|---|
| `npm run typecheck` | PASS |
| Vitest 全套 | PASS：81 檔、1029 項通過，0 失敗 |
| production build | PASS；首屏 `index` 275.26 kB gzip（上限 276.9，沒有調整） |
| pytest | PASS：572 項通過，0 失敗 |
| Playwright 完整 E2E | PASS：140／140，0 失敗、0 略過、沒有重試（9.7 分鐘） |
| 真實後端 Smoke | PASS：9／9 |
| Docker 建置＋容器 HTTP Smoke | PASS（本機 dockerd）。單 worker、32 併發上限、BM25、雲端關閉、`/api/health` 正常；啟動後約 46 MB；64 個聊天請求、16 併發全部 200，p95 32 ms |
| GitHub CI | PASS：`3b8e306` 的 11 項全部通過（前端、pytest、安全掃描、E2E 6 個分片、Smoke、Docker），[run 51009593827](https://github.com/NCU-AI-Class-Group3/-APP/actions/runs/51009593827) |
| 真 GPU 效能 | **NOT_RUN** |
| 人工體驗與視覺評分 | **NOT_RUN** |

- E2E 以 `E2E_TIME_SCALE=3`、2 個 worker 執行：4 核軟體渲染較慢，只放大等待時限，不改斷言。CI 用的係數在 `.github/workflows/ci.yml`。
- Docker Hub 對這個共用 IP 回 429，基底映像改由 `mirror.gcr.io` 取得，並在本機基底映像加入沙箱代理的 CA。專案的 `Dockerfile` 沒有修改。

### 測試檔的變動

- 刪除 `web/src/assistant/flightNotes.ts` 與它的測試：功能由 `world/navigation.ts` 取代，對應情境改由 `navigation.test.ts` 涵蓋。
- `phase1.spec.mjs`「設定面板顯示已接線」：原本點「設定」後讀的是另一個**關閉中**對話框的隱藏文字。參考資料改為點開才載入後讀不到；改為真的開啟並要求可見。
- `phase1`／`ui`／`world` spec 與 Smoke 中寫死的「10 個天體」改為與目前目錄一致。

## 5. EL-25／EL-29／EL-31

- **EL-25（axe 偶發逾時）**：主要負載來源已找到。來源、課程、設定等頁不透明地蓋住整個畫面，但 3D 仍全速繪製，與 axe 搶主執行緒。改為蓋住時停止繪製（時間與事件照走）。同一頁交替量測：蓋住時不停 1524／1043 ms，停止後 698／630 ms。原本的逾時沒有在本輪重現，所以列為「已改善、持續觀察」。
- **EL-29（頁面崩潰）**：沒有重現。6 圈 × 12 次天體與尺度切換，加上開關整頁後，幾何 35、貼圖 39、著色器 33 都不變，JS heap 每圈約 +0.1 MB。沒有找到根因，維持 OPEN。
- **EL-31（AI＋3D 的 P99）**：需要 GPU 與本機模型，NOT_RUN。

## 6. GPU 量測：給有 RTX 5070 的電腦

本輪在雲端執行，連不到開發電腦，所以沒有任何 5070 數字。腳本已備妥，軟體渲染空跑過流程；偵測到軟體渲染會直接停止。

```bash
cd web
npm ci
npm run dev
```

另開一個終端機：

```bash
cd web/e2e
npm ci
node gpu-bench.mjs --soak=600
```

約 16 分鐘，涵蓋太陽、EUV、土星環、地球大氣、火星沙塵、磁層、尺度反覆切換、六自由度，High 與 Ultra，加 10 分鐘持續執行。結果檔記錄顯示卡、解析度、FPS、P95／P99、長幀與 GPU 資源數。5070 的結果只代表 5070，**不能**當作 RTX 4050 Laptop 的驗收；最低需求沒有提高，四級畫質都保留。

## 7. 交付狀態

- 分支已推送，Draft PR：[NCU-AI-Class-Group3/-APP#34](https://github.com/NCU-AI-Class-Group3/-APP/pull/34)（對 `main`）。遠端 CI 通過；沒有合併。
- PR 目標建議 `main`：`development/all`（`d3ec9c9`）缺少 `main` 的 53 個 commit，而本分支由 `main` 開出；對 `development/all` 開 PR 會混入整個 SpaceLab。沒有自行合併、沒有部署、沒有動 Render。

## 8. 仍擋住發布的事項

1. PR 尚未經成員審查與負責人核准。
2. RTX 4050 Laptop 沒有驗收本輪程式碼。
3. 沒有獨立人工體驗與視覺評分（A5）；V-01～V-05 未修。
4. K3 語義評分 NOT_EVALUATED。
5. EL-29、EL-31 未解。

## 9. 新對話接手摘要（可直接貼上）

```text
專案 NCU-AI-Class-Group3/-APP（AstroMap SpaceLab），分支 claude/peaceful-edison-6cy3bw，由 main dcfc7fc 開出。
先讀 docs/spacelab/autonomous/1222_BUGFIX_AND_E_TO_L_REPORT.md 與 REMAINING_WORK.md 最上面的表。
已完成：BUG-01、BUG-02、EL-23（規則層）、EL-32～35、事件時間軸、課程對應視角、火星沙塵暴、冥王星小衛星軌道。
已驗證（軟體渲染）：typecheck、Vitest 1029、pytest 572、E2E 140/140、Smoke 9/9、Docker 建置與 Smoke、首屏 275.26 kB（上限 276.9）。
GitHub CI 11 項也全部通過（3b8e306）。Draft PR：https://github.com/NCU-AI-Class-Group3/-APP/pull/34
未驗證：任何真 GPU 數字、人工體驗、K3 語義。維持 RELEASE_BLOCKED。
下一步依序：1) PR #34 的審查；2) 在 RTX 5070 與 4050 執行 web/e2e/gpu-bench.mjs；3) I：地球大氣日夜或木星雲帶；4) F：V-01～V-05。
限制：不推 main、不強制推送、不合併、不部署、不放寬門檻、不用付費 API、不公開教師題庫。
```
