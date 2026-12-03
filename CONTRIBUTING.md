# CONTRIBUTING — 分支、提交與 PR 規範

**正式 Repository**：<https://github.com/NCU-AI-Class-Group6/-APP>（私人；本機資料夾建議命名 `astronomy-map`）。`Midterm-Thematic-Proposal` 只放期中提案，不放程式碼。分工與目錄權限見 [docs/TEAM_WORKFLOW.md](docs/TEAM_WORKFLOW.md)，介面見 [docs/INTERFACES.md](docs/INTERFACES.md)。

## 1. 分支模型

```
main ............................ 穩定版本（每個 Phase 驗收後由 development/all 合併）
└─ development/all .............. 共同整合分支
   ├─ development/core .......... A：架構、後端、AI、共用介面
   ├─ development/3d ............ B：3D 渲染、太陽系、飛行、地形
   ├─ development/data .......... C：NASA/JPL 資料、天文運算、RAG 知識庫
   └─ development/ui ............ D：UI/UX、操作介面、品質測試
      └─ feature/<模組>-pN-<主題>  （選用）短期分支，從自己的 development/<模組> 分出
```

所有分支都從同一個基準 commit 建立（見 [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md) §3）。

| 分支 | 誰可以推送 | 如何合併進來 |
| --- | --- | --- |
| `main` | 無人直接推送 | **只接受** `development/all` → `main` 的 PR（每個 Phase 驗收時由 A 建立） |
| `development/all` | 無人直接推送 | PR：`development/<模組>` → `development/all` |
| `development/<模組>` | 該模組負責人 | 直接推送，或從 `feature/<模組>-pN-*` 合併 |

PR 合併規則：

- CI 綠燈 + 至少 1 位其他成員 review + **管理員（LYQjimmy）核准**後才合併；成員與其 AI Agent 不得自行合併。
- 一律使用 **Create a merge commit**，不要 Squash 或 Rebase（保留共同基準與作者歷史）。
- **有依賴關係的 PR 依序合併**：被依賴的 PR（例如契約或接線）先合併；後合併的 PR 須先更新到最新目標分支並等 CI 綠燈再合併（Phase 1 曾因 #14 先於 #15 合併而使 `development/all` 建置失敗）。
- 模組分支不得直接開 PR 到 `main`；誤開的 PR 請關閉後改開到 `development/all`。
- 免費組織的私人 repo 無法設定分支保護，以上規則靠自律與 review 維持。

## 2. 第一次設定

```powershell
git clone https://github.com/NCU-AI-Class-Group6/-APP.git astronomy-map
cd astronomy-map
git config user.name "你的名字"
git config user.email "你的 GitHub noreply 信箱"
git switch development/3d        # 換成自己的：core / 3d / data / ui

cd web; npm ci; Copy-Item .env.example .env.local; cd ..
cd server; python -m venv .venv; .\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt; Copy-Item .env.example .env; cd ..
```

沒有 GitHub CLI 也能開發：clone／push 用 Git 即可（第一次 push 會跳出瀏覽器登入）；PR 可在 GitHub 網頁建立。

## 3. 每個 Phase 的流程

```powershell
# 1. 取得最新整合成果（Phase 開始時、以及有新 PR 合併進 development/all 時）
git fetch origin
git switch development/3d
git merge --ff-only origin/development/3d
git merge origin/development/all          # 不要 rebase 已推送的分支

# 2. 開發、測試（見 §4）、提交
git add web/src/render                    # 只加入自己負責的檔案
git commit -m "feat(3d): 加入行星軌道線"
git push origin development/3d

# 3. 建立 PR（二擇一）
gh pr create --base development/all --head development/3d --fill
#   或在 GitHub 網頁：Pull requests → New → base: development/all ← compare: development/3d
```

## 4. 提交前必須通過

```powershell
cd web; npm run typecheck; npm test; npm run build; cd ..
cd server; .\.venv\Scripts\python.exe -m pytest -q; cd ..
```

PR 描述依範本貼上實際結果；CI 失敗的 PR 不會被合併。

CI（`.github/workflows/ci.yml`）注意事項：

- 觸發：`main`、`development/**` 的 push 與 PR，以及 Actions 頁面的 **Run workflow**（手動，不需空 commit）。
- 一次 push 超過 3 個分支時 GitHub 不產生 push 事件，請逐一推送。
- 環境：ubuntu-24.04、Node 24、Python 3.13；依賴以 `web/package-lock.json`、`server/requirements*.txt` 為準。
- 私人 repo 在免費組織每月有 2,000 分鐘 Actions 額度，一次 CI 約 2–3 分鐘。

## 5. 跨模組變更

1. 在 GitHub 開 Issue → 範本「介面／跨模組變更申請」→ 指派 A。
2. 等待期間在自己的模組內用 adapter 或 Mock 繼續開發，PR 中註明 `Refs #<issue>`。
3. A 在 `development/core` 修改並合併進 `development/all` 後，各成員 `git merge origin/development/all` 取得更新。

需要經 A 的變更：`web/src/{core,contracts,app,services,mocks}/`、`App.tsx`、`server/app/{main,config,schemas,fixtures}.py`、`server/app/ai/`、依賴套件（`package.json`、`requirements*.txt`）、建置與 CI 設定、`shared/fixtures/` 的欄位結構。

## 6. Commit 與 PR 格式

- Commit：`<type>(<scope>): <摘要>`
  - type：`feat` `fix` `docs` `test` `refactor` `chore`
  - scope：`core` `3d` `data` `ui`
- 一個 PR 只做一件事，建議 < 500 行；標題與 commit 格式相同。

## 7. 禁止事項

- 直接推送 `main`、`development/all`；`git push --force`；自行合併到 `development/all` 或 `main`（A 除外，且需 review 與 CI 通過）。
- 修改不屬於自己的目錄；修改他人程式碼。
- 提交 `.env`、API Key、憑證、`node_modules/`、`.venv/`、`dist/`、`*.bsp` 或其他大型資料。
- 重新初始化專案、擅自進入下一個 Phase、虛構測試結果。

## 8. 使用 AI Agent（Claude、Codex 等）開發

- 讓 Agent 先讀 `AGENTS.md`（Claude Code 會自動讀 `CLAUDE.md`）。
- 開場指令範例：「你是 B 的開發 Agent，目前 Phase 1，分支 `development/3d`，只能修改 `web/src/render/`、`web/src/terrain/`。」
- 個人的 Claude／Gemini／OpenAI 金鑰只放在自己電腦的環境變數，不寫進任何檔案。
