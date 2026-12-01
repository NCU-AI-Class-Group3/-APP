# 3.5 整合需求（**建議稿，待 A 統一確認；B 不修改任何共用型別**）

## 對 C：資料交換
| 欄位 | 型別 | 單位／說明 |
|---|---|---|
| `id` | string | 穩定 ID（如 `earth`；小行星/衛星同規則） |
| `name`, `nameZh` | string | |
| `type` | enum | star / planet / dwarf / moon / … |
| `radiusKm` | number | 平均半徑 km |
| `massKg` | number | |
| `positionKm` | [x,y,z] float64 | **日心黃道 J2000** km（科學座標；B 負責轉渲染座標） |
| `orbit` | {a(AU), e, I, Ω, ϖ 或 ω, L 或 M0, epoch} | 度；B 以此畫軌道線與推算位置 |
| `rotation` | {periodHours, axialTiltDeg, poleRA/Dec?} | 負值＝逆行 |
| `timestamp` | ISO8601 UTC（或 JD） | 位置對應時刻；B 以時間倍率推進 |
| `frame` | string | 例如 `ecliptic-J2000` |
| `parent` | id? | 衛星的母行星 |
| `texture` | {url, source, license} | 貼圖來源與授權（優先 NASA/公有領域、Solar System Scope CC-BY 需標示） |
- 需 C 確認：提供「軌道參數＋時間」（B 本地推算）或「逐時刻位置」兩種中的哪一種；PoC 使用前者（JPL 近似軌道要素，1800–2050 有效，精度約數百至上千 km，僅作展示）。

## 對 D：介面事件（B 暫依 D 的 UI_SPEC 假設）
B 提供（PoC 的 `window.sceneApi`，正式版將為 `SceneController`）：
`selectBody(id)`、`flyTo(id)`、`setTimeRate(daysPerSec)`、`setDate(Date)`、`setScale('real'|'display')`、`setMode('space'|'surface')`、`showOrbits(bool)`、`toggleFly()`、`getStats()`。
B 需發出事件（建議）：`bodySelected {id|null}`、`cameraChanged {positionKm, mode}`、`timeChanged {date, rate}`、`sceneState {loading|ready|error, message}`、`scaleChanged`。
- D 的「飛行速度」「地表模式」目前僅 UI；B 在 Phase 2/4 才連動。
- Loading／Error：B 暴露 `sceneState` 事件，D 負責顯示。

## 對 A
1. 確認前端框架與渲染引擎（B 建議 Three.js，3D 核心框架無關）。
2. 建立 `development/all` 與 B 的目錄（例如 `frontend/src/3d/`）。
3. 固定共用型別：座標系（`ecliptic-J2000`）、單位（km、AU、度）、`SceneController` 介面。
4. 若 B 需新增依賴（three、vite、vitest），由 A 統一加入 package.json。
