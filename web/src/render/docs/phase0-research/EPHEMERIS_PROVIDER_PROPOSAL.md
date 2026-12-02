# EPHEMERIS_PROVIDER_PROPOSAL — 雙層星曆介面提案

> **僅為架構提案，沒有正式開發。** 介面需由 A、B、C 共同確認後才成為共用規格。PoC 的 `kepler.js` 只是 KeplerProvider 的雛形。

## 1. 目標
- `SceneController` **不依賴任何特定 NASA API**，只依賴 `EphemerisProvider` 抽象。
- 離線／即時近似 → `KeplerProvider`（B 維護）；高精度星曆 → `HorizonsProvider`（C 維護，可由 JPL Horizons API、SPICE kernel 或預先烘焙的資料實作）。
- 可替換、可疊加：高精度資料缺漏時自動回退到近似解。

## 2. 介面草案（TypeScript 風格）
```ts
type FrameId = 'ecliptic-J2000';           // 日心黃道、平春分點 J2000
type Origin  = 'sun-center' | 'ssb';       // 太陽中心或太陽系質心（必須明示，見 KNOWN_LIMITATIONS §1.2）
interface StateRequest { bodyId: string; time: Date | number /* JD_TDB */; frame?: FrameId; origin?: Origin }
interface BodyState {
  bodyId: string; jdTdb: number; frame: FrameId; origin: Origin;
  positionKm: [number, number, number];     // float64
  velocityKmS?: [number, number, number];
  target: 'body-center' | 'system-barycenter';   // 地球=EMB 或地球本體，必須明示
  provenance: { provider: string; source: string; retrievedAt?: string; validFrom?: string; validTo?: string };
  accuracy?: { class: 'approx' | 'high'; nominalVecKm?: number; note?: string };
}
interface EphemerisProvider {
  readonly id: string;
  coverage(bodyId: string): { from: number; to: number } | null;   // JD_TDB；null＝不支援
  getState(req: StateRequest): BodyState | Promise<BodyState>;      // 離線同步，線上非同步
  getStates?(reqs: StateRequest[]): Promise<BodyState[]>;           // 批次（軌道取樣、時間軸）
  dispose?(): void;
}
```
- `KeplerProvider implements EphemerisProvider`：資料＝官方 JPL Table 1（`src/data/jplTable1.json`，由工具從官方頁面產生）；同步、無網路、有效 1800–2050；`accuracy.class='approx'`，`target` 對地球＝`system-barycenter`。
- `HorizonsProvider implements EphemerisProvider`（**C 負責**）：高精度；可以是即時 API、快取或離線烘焙；負責速率限制、快取、錯誤與網路逾時。**B 不呼叫 NASA API。**
- `CompositeProvider([high, approx])`：先問高精度，`coverage` 不含或失敗時回退；回傳的 `provenance`／`accuracy` 讓 UI 能顯示「近似」或「高精度」。

## 3. SceneController 的使用方式
```ts
new SceneController({ ephemeris: provider, bodies: BodyData[] })
scene.setEphemerisProvider(provider)          // 可於執行期切換
```
- 每幀不呼叫非同步 API：Scene 以「時間視窗預取＋內插」或僅用同步 Provider（Kepler）；非同步 Provider 回填快取，快取未命中時暫用 KeplerProvider。
- 軌道線：向 Provider 取一整圈樣本（或用 orbit 參數），頂點以 float64 保存。
- 座標一律以 `BodyState` 標明的 frame／origin／target 進入；**Scene 在邊界檢查 frame 與 origin，不符則報錯，不默默轉換**。

## 4. 待 A、B、C 共同決定
1. `origin` 預設值：太陽中心或 SSB（外行星精度結果顯示此為真實問題）。
2. 地球 ＝ 地球本體或地月質心；月球如何表達。
3. 時間輸入：JD_TDB 或 UTC `Date`（誰負責 UTC→TDB 轉換）。
4. Provider 是否同步；預取／內插策略；快取與離線烘焙格式。
5. 精度等級與 UI 呈現（是否標示「近似位置」）。
6. 語言與型別檔位置（A 決定）；介面名稱以 A 的規格為準。
7. 授權與資料來源紀錄（JPL 資料公開，仍需保留出處與取得日期）。

## 5. 風險
- Provider 回傳不同 origin／target 而被默默混用，會造成最大約 1.27×10⁶ km（太陽–SSB）的系統性偏差（【實測】）。
- 即時 API 的速率／網路失敗：由 C 的 Provider 處理，Scene 只看 `BodyState`。
