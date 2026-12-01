# SCENE_API_SPEC — SceneController 介面提案

> **狀態：B 提出的建議稿，尚未經 A 確認，不是正式共用規格。** 型別以 TypeScript 風格示意；實際語言／型別由 A 決定。
> 現行 PoC 僅實作 `window.sceneApi` 中標註 ✅ 的方法，其餘為規劃（📝）。

## 1. 生命週期
```
new SceneController(options) → init(container) → [ready] → … → dispose()
                                  ↘ 失敗 → 'sceneState' {state:'error'}
```
| 狀態 | 說明 |
|---|---|
| `idle` | 已建構、未掛載 |
| `loading` | `init` 進行中（建立 WebGL context、載入貼圖） |
| `ready` | 可接受指令，渲染迴圈運行 |
| `error` | 無 WebGL / context lost / 資源失敗；附 `message`，可 `init` 重試 |
| `disposed` | 已銷毀，不可再用 |

- `init(container: HTMLElement): Promise<void>`：建立 renderer 與 canvas、綁定輸入、啟動迴圈。📝（PoC 於模組載入時自動初始化）
- `dispose(): void`：停止迴圈、解除所有事件監聽、`geometry/material/texture.dispose()`、`renderer.dispose()`、移除 canvas。📝 **A/D 的 UI 切頁、HMR 時必須呼叫，避免 WebGL context 洩漏。**
- `resize(w,h)`：容器尺寸變化（也可內部以 ResizeObserver 實作）。📝
- `pause()/resume()`：分頁隱藏或模式切換時停止渲染以省電。📝

## 2. 座標系統與單位（B 的建議，需 A/C 確認）
| 項目 | 約定 |
|---|---|
| 科學座標系 | **日心黃道 J2000**（`ecliptic-J2000`，X 指向 J2000 春分點，Z 指向黃道北極）；右手系 |
| 長度 | 科學座標 **km**（float64）；軌道半長軸 **AU**；1 AU = 149,597,870.7 km；半徑 km |
| 角度 | 對外介面一律 **度（deg）**；內部相機以弧度 |
| 時間 | **UTC 的 ISO‑8601 字串或 JS `Date`**；內部使用「自 J2000.0（JD 2451545.0）起算的日數」（TT/TDB 與 UTC 差約 69 秒，PoC 忽略，見 KNOWN_LIMITATIONS） |
| 參考曆元 | J2000.0 = 2000‑01‑01 12:00 TT；軌道要素需附 `epoch` |
| 渲染座標（B 內部，**不對外**） | three.js Y‑up：`(x, y, z)_render = (x_ecl, z_ecl, −y_ecl)`；真實比例 1 unit = 1000 km；展示比例為壓縮單位 |
| 旋轉週期 | 小時；負值＝逆行 |

## 3. 資料輸入（來自 C）
```ts
interface BodyData {
  id: string; name: string; nameZh?: string;
  type: 'star'|'planet'|'dwarf'|'moon'|'other';
  radiusKm: number; massKg?: number;
  parentId?: string;                         // 衛星的母天體
  orbit?: KeplerOrbit;                       // 與 ephemeris 擇一或並存
  ephemeris?: { epoch: string; positionKm: [number,number,number] }; // 指定時刻的日心黃道位置
  rotation?: { periodHours: number; axialTiltDeg?: number };
  texture?: { url: string; source: string; license: string };
  frame: 'ecliptic-J2000';
}
interface KeplerOrbit {   // 角度 deg、a 為 AU
  epoch: string; a: number; e: number; I: number; L?: number; M?: number;
  varpi?: number; omega?: number; node: number;
  rates?: Partial<Record<'a'|'e'|'I'|'L'|'varpi'|'node', number>>; // 每儒略世紀
}
```
- `scene.setBodies(bodies: BodyData[]): void` 📝（PoC 內建 `bodies.js` + `kepler.js` 的 mock）
- `scene.updateBodyPositions(epoch: string, positions: Record<id,[x,y,z]>): void` 📝（C 提供逐時刻位置時使用；優先於 orbit 本地推算）
- 資料缺漏時：B 以預設值繪製並於 console 警告，不丟例外；缺半徑則不渲染該天體。

## 4. 相機與地圖控制
| 方法 | 狀態 | 說明 |
|---|---|---|
| `selectBody(id\|null)` | ✅ | 選取（高亮、軌道線變色）；觸發 `bodySelected` |
| `flyTo(id, opts?{distanceKm?, durationMs?})` | ✅（無 duration，指數趨近） | 飛往並追蹤 |
| `setScale('real'\|'display')` | ✅ | 切換比例；重設相機距離 |
| `setMode('space'\|'surface')` | ✅ 僅 `space`；`surface` 拋出 `NotImplemented` | Phase 4 |
| `showOrbits(boolean)` | ✅ | 全部軌道線顯示／隱藏；📝 規劃 `showOrbit(id)/hideOrbit(id)`（AI 工具 Phase 3） |
| `toggleFly()` → `setCameraMode('orbit'\|'free')` | ✅（toggle）／📝 | 軌道相機 ⇄ 自由飛行 |
| `rotateCamera(dYawDeg, dPitchDeg)` / `zoomCamera(factor)` / `panCamera(dx,dy)` | 📝 | 目前由滑鼠／滾輪輸入內部處理，需公開以供 D 的按鈕與 AI |
| `lookAt(id)` / `navigateTo(positionKm)` | 📝 | Phase 2/3 |
| `getCameraState()` | ✅（PoC `cameraState()`） | 見 5 |
| 輸入：左鍵拖曳旋轉、右鍵拖曳平移、滾輪縮放、點擊選取、F 自由飛行 WASD/QE（Shift 加速） | ✅ | 鍵位可由 D 覆寫；`enableInput(boolean)` 📝 供 UI 輸入框聚焦時停用 |

## 5. 時間控制
- `setTimeRate(daysPerRealSecond: number)` ✅（0 暫停，負值倒轉）。D 的「1×」可換算：1× = 1/86400 day/s。
- `setDate(date: Date|string)` ✅；`getDate(): Date` 📝（PoC 於 `getStats().days` 以 J2000 日數表示）。
- `pause()/play()` 以 `setTimeRate(0)` 實作；📝 事件 `timeChanged`。

## 6. 事件（建議）
```ts
scene.on(type, handler): unsubscribe
'sceneState'   { state:'loading'|'ready'|'error', message?:string }
'bodySelected' { id: string|null }
'cameraChanged'{ mode:'orbit'|'free'; positionKm:[x,y,z]; targetId?:string; distanceKm:number }  // 節流 ≤10 Hz
'timeChanged'  { date: string; rateDaysPerSec: number }                                          // 節流 ≤4 Hz
'scaleChanged' { scale:'real'|'display' }
'modeChanged'  { mode:'space'|'surface' }
'frameStats'   { fps:number; frameMs:number }                                                    // 選用，1 Hz
```
PoC 尚未實作事件匯流排（📝）。

## 7. 科學座標 ↔ 展示座標
1. 科學座標（float64 km，黃道 J2000）永遠是真值；API 的輸入輸出（`cameraChanged.positionKm`、`navigateTo`）都用它。
2. 渲染前映射（B 內部，`src/scale.js`）：
   - 真實：`p_world = p_km / 1000`
   - 展示：`p_world = p_km · f`, `f = k·ln(1 + r_AU/r0) / r`（k=30, r0=0.3）；半徑 `max(0.6, 0.012·√R_km)`
3. 每幀 float64 `p_world − camera_world` 後才交給 GPU（Floating Origin）。
4. **展示座標不可回寫、不可顯示為科學數值**；UI 要顯示距離時使用科學值（km/AU）。
5. 反向（螢幕點擊 → 科學位置）僅用於選取，以投影後的螢幕距離判定，不做反算。

## 8. 錯誤處理
- 同步參數錯誤（未知 id、`surface` 模式）：拋出具名 Error，或回傳 `{ok:false, reason}`（待 A 決定風格，AI 工具建議後者）。
- WebGL 不可用：`init` reject 並發出 `sceneState:error`。
- `webglcontextlost`：發出 error 事件並嘗試 `restore` 後回到 `ready`。📝

## 9. 修訂（Phase 0 封存）
- **星曆來源抽象**：位置資料經 `EphemerisProvider`（見 EPHEMERIS_PROVIDER_PROPOSAL.md）進入；Scene 不依賴 NASA API。每筆 `BodyState` 必須標明 `frame`（ecliptic-J2000）、`origin`（sun-center|ssb）、`target`（body-center|system-barycenter）、`provenance`。
- **曆元／時間**：`jdTdb` 為正式時間基準；`Date`(UTC) 輸入由誰轉 TDB 待 A/C 決定（PoC 以 UTC 代 TDB，約 69 s、地球約 2 km）。
- **地球定義**：JPL Table 1 的 Earth 列為**地月質心**（與地球本體約差 4.9×10³ km）。
- **精度分級**：`accuracy.class='approx'`（Kepler，1800–2050）或 `'high'`（Horizons/SPICE）。UI 可據此標示「近似位置」。
- 以上仍是**提案**，未經 A 確認。
