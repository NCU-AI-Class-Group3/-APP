# 整合說明

## 來源與分支
- 渲染基準 P1C.1：`87e202672d7b191272a650360708c05994f3f666`（`feature/spacelab-p1a-sun`）
- 科學基準 P1D：`56cdd7de5ef326bb86d232112d2391d295749006`（`feature/spacelab-p1d-science`）
- 共同祖先：`76a6b26b8af6d43a8fe18317fe003df40c21c98f`
- 候選分支：`feature/spacelab-autonomous-full`，工作樹 `C:\Users\user\Desktop\AstroMap-SpaceLab-Integrated`
- 合併提交：`32b8da7`（無衝突）。原兩個工作樹與分支未被修改。未 push。

## 架構
```
App.tsx ── SpaceLabHost（首屏；routeStore、pageIds）
             └─ lazy: SpaceLabShell ── pages/* ── science/*（純函式）
                                   └─ education/*（教材 JSON、registry、tutor）
                                   └─ scene.controller（既有 RenderSceneController）
pages/ExplorePage ── lazy: sunwardOverlay（磁層／Parker／CME 線框，掛場景根節點）
SunVisual ── lazy: sunAtmosphere（P1C.1）
          └─ lazy: sunFieldLines（本輪；由 controller.setSunFieldLines 驅動）
```
- 路由：`#/lab/<page>`；沒有第二套 Router、Clock 或 Scene Controller。
- 狀態：模擬時間、焦點等仍走既有 `dispatch(Command)`；SpaceLab 自己的 store 只管頁面與本機進度。
- 樣式前綴 `.sl-`；`html[data-spacelab]` 為 `docked`（側欄，3D 可見）或 `full`。

## 對既有檔案的修改（其餘皆為新增）
| 檔案 | 修改 |
|---|---|
| `web/src/science/sources.ts` | 追加來源條目 |
| `web/src/science/index.ts` | 追加命名空間匯出 |
| `web/src/render/visuals/sunVisual.ts` | 磁力線子圖層（動態載入、過期請求防護、釋放） |
| `web/src/render/sceneController.ts` | `setSunFieldLines`、`getSunActiveRegions`、`getBodyGroup` |
| `web/src/App.tsx` | 掛載 `SpaceLabHost` |
| `web/src/styles.css` | 入口按鈕與側欄模式樣式 |
| `web/e2e/.gitignore` | 忽略新的結果檔 |

## 原型與參考實作的處理
- UI 原型、磁層原型：只作設計與公式對照；**未匯入**其 React 16、vendor、獨立 Router／Clock、Mock Provider（有測試檢查）。
- P1D formal-minimal Patch 已含於 `56cdd7d`，未重複套用。
- 教材包：經 `SpaceLab-Resources/scripts/export_edu.py` 匯出允許清單（見 DECISIONS D-09）。

## QA 工具用法
工具與每次 run 的證據放在儲存庫外（`SpaceLab-Resources/qa-run/`）：
```powershell
$kit = 'C:\Users\user\Desktop\SpaceLab-Resources\qa-run\toolkit-x\SpaceLab-QA-Toolkit'
$py  = 'C:\Users\user\Desktop\SpaceLab-Resources\qa-run\qa-venv\Scripts\python.exe'
& $py "$kit\qa.py" git --repo C:\Users\user\Desktop\AstroMap-SpaceLab-Integrated
```
`git`／`seal`／`schema` 的 exit 0 只代表該操作成功，不代表驗收通過；正式 `verify` 需要負責人核定的 policy 與完整證據。

## 復原
- 回到整合前：`git switch feature/spacelab-p1a-sun`（或 P1D 分支）；候選分支可整支捨棄，不影響其他分支。
- 只移除 SpaceLab UI：還原 `App.tsx` 的 `SpaceLabHost` 掛載即可（其餘為未被引用的 lazy chunk）。
- 只移除磁力線圖層：還原 `sunVisual.ts`、`sceneController.ts` 兩處追加。
- 只移除 3D 概念圖層：刪除 `ExplorePage` 的三張圖層卡片即可（`sunwardOverlay` 不再被載入）。
- 從中斷續作：讀 `CHECKPOINT.json` → `git status` 確認乾淨 → 重跑 `VALIDATION_REPORT.md` 列的指令。
