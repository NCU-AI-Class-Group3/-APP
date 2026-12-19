# 驗收情境 A–F 逐步結果（E–L 17:00 輪）

- 受測程式碼：`b1b8a71eaff102437ac42231fdb2bfe1abf3d30d`；production 建置（`SpaceLab-Resources/build/el-1700/dist`，`http://localhost:4185`）＋本機真後端（`http://127.0.0.1:8000`，本機模型 qwen3.5:4b）＋已安裝的 Chrome 可見視窗＋RTX 4050。
- 例外（另列，不是 production 真後端）：正式題庫的步驟用**自啟的假題庫後端**（:8012）與**未配置後端**（:8013）——真教師題庫沒有被讀取或用來交卷；模型中斷與後端離線用**自啟的隔離後端與 TCP 轉送**模擬，沒有停止或修改既有的 Ollama 與 :8000。
- 本表由 `SpaceLab-Resources/scripts/el1700-acceptance-table.py` 從各實走腳本寫出的結果檔產生，只有一處人工改判：`ade:C1` 腳本記為 PASS，人工複核後改為 FAIL（結果檔裡保留 `scriptResult` 與 `reviewNote`）。`ade` 與 `f` 兩支腳本第一次實跑後修正過判定並重跑，第一次的結果保留在 `ade-run1-script-v1\`、`f-run1-script-v1\`（修正內容見 `DEFECT_REGISTER.md`「production 實走」）。結果只用 PASS／FAIL／SKIP／NOT_RUN。「實際」欄是腳本記下的讀值摘要（過長截斷），完整內容在來源 JSON。
- 編號格式「來源:步驟」；來源對應 `C:/Users/user/Desktop/SpaceLab-Resources/handoff/el-20261219-1700/run-1133/1415-prod/<來源>/`。

## 總表

| 情境 | PASS | FAIL | SKIP | 未執行的來源 |
|---|---|---|---|---|
| A | 11 | 0 | 0 | — |
| B | 49 | 0 | 0 | — |
| C | 33 | 1 | 0 | — |
| D | 19 | 1 | 0 | — |
| E | 14 | 4 | 0 | — |
| F | 100 | 0 | 4 | — |

- **FAIL**　C　ade:C1　先問預測：有回答，實驗參數與事件沒有被改動
- **FAIL**　D　ade:D2　飛往木衛一途中說「改去木衛二」：最後在木衛二，舊導航標示為已取消
- **FAIL**　E　ade:E3　待確認的步驟在場景被手動改變後失效：不會把使用者從新目標帶走
- **FAIL**　E　degrade:degrade-04　D4 狀態列改為無法使用，並在對話裡通知
- **FAIL**　E　degrade:degrade-06　D6 模型恢復後自動重試成功並通知（不需重新整理）
- **FAIL**　E　degrade:degrade-07　D7 恢復後再次使用本機模型
- **SKIP**　F　f:F-M2-atmosphere-2　改參數
- **SKIP**　F　f:F-M2-bands-2　改參數
- **SKIP**　F　f:F-M3-cycle-2　改參數
- **SKIP**　F　f:F-M8-impact-2　改參數

## A　冷啟動、四種模式、月球六自由度、收藏與兩種時間復原

PASS 11、FAIL 0、SKIP 0

| 編號 | 操作與預期 | 實際（腳本讀值摘要） | 結果 |
|---|---|---|---|
| ade:A1 | 冷啟動：觀察地球、地球外觀已載入（影像貼圖或程序化著色，種類記在 materialType／hasMap）、非最小路徑 | {"focus": "earth", "hasMap": false, "mapSize": null, "materialType": "ShaderMaterial", "uniformKeys": ["uSunDir", "uCenter", "uRadius", "uSunAng", "uOcc", "uTime", "uSeed", "uAmbient", "uShape", "uLumpy", "uMap", "uNight"], "meshV… | **PASS** |
| ade:A2 | 切換沉浸、電影、科學、教學四種模式 | {"modes": [{"m": "immersive", "now": "immersive", "panelOpen": false}, {"m": "cinematic", "now": "cinematic", "panelOpen": true}, {"m": "science", "now": "science", "panelOpen": true}, {"m": "teaching", "now": "teaching", "panelOp… | **PASS** |
| ade:A3 | 搜尋並飛到月球 | {"focus": "moon", "d0": {"distRadii": 3.9999996458052824}} | **PASS** |
| ade:A4 | 進入自由飛行並滾轉約 90°（視線方向不變） | {"roll": 90.00021045914967, "dirKept": 1} | **PASS** |
| ade:A5 | 滾轉後 E／D／W 沿相機自己的上、右、前三軸移動 | {"axes": [{"key": "e", "axis": "up", "moved": 2.476806985789899, "cosine": 0.9999999999064602}, {"key": "d", "axis": "right", "moved": 2.801050049573398, "cosine": 0.999999999913468}, {"key": "w", "axis": "dir", "moved": 2.4792373… | **PASS** |
| ade:A6 | 放開按鍵（並按煞停）後相對月球的位置不再漂移（錨點跟著月球公轉，絕對座標另記） | {"driftRelMoon": 2.220446049250313e-15, "driftAbsolute": 2.5879486953913018e-05} | **PASS** |
| ade:A7 | 水平復位：滾轉歸零、視線方向不變 | {"roll": 0, "leveled": true, "dirKept": 1} | **PASS** |
| ade:A8 | 朝月球全速前進不會穿入地表 | {"near": {"distRadii": 1.0200000000000002}, "readout": "最近目標：月球，距表面 41,130 km（展示尺度：畫面換算值，非真實高度）滾轉 0°（水平鎖定）・速度倍率 ×1.00・速度隨離表面距離自動調整"} | **PASS** |
| ade:A9 | 在搜尋框打字時飛行快捷鍵不作用（相對月球的位置不變、仍在自由飛行、輸入框有收到文字） | {"movedRelMoon": 0, "movedAbsolute": 4.972355607218339e-05, "mode": "free"} | **PASS** |
| ade:A10 | 退出自由飛行回到進入前的環繞視角 | {"before": {"yaw": 0.4692088578350699, "pitch": 0.20194465075015958, "dist": 5.498706103358354}, "after": {"yaw": 0.4692088578350699, "pitch": 0.20194465075015958, "dist": 5.498706103358354}} | **PASS** |
| ade:A11 | 收藏在重新載入後仍在；「保留現在時間」不改日期、「恢復當時」把日期帶回 | {"kept": 1, "bm": {"focus": "moon", "jd": 2461393.7708288566}, "date0": "2026-12-19", "nowR": {"focus": "moon", "date": "2028-06-01", "yaw": 0.4692088578350699}, "thenR": {"focus": "moon", "date": "2026-12-19", "yaw": 0.4692088578… | **PASS** |

## B　主世界太陽三波段、剖面、同一活動區、CME、抵達前暫停、問助教、跨頁返回、倒放重播、極區、回到來源

PASS 49、FAIL 0、SKIP 0

| 編號 | 操作與預期 | 實際（腳本讀值摘要） | 結果 |
|---|---|---|---|
| sun:sun-01 | band-halpha | {"band": "halpha", "loaded": true} | **PASS** |
| sun:sun-02 | band-euv | {"band": "euv", "loaded": true} | **PASS** |
| sun:sun-03 | band-white | {"band": "white", "loaded": true} | **PASS** |
| sun:sun-04 | band-euv | {"band": "euv", "loaded": true} | **PASS** |
| sun:sun-05 | regions-listed | {"regs": [{"id": "AR-01", "ang": 68.49407650914264, "hits": false, "vis": true, "lat": 12.33282356505505, "lon": -124.63765343651175}, {"id": "AR-02", "ang": 158.03362745373602, "hits": false, "vis": false, "lat": -21.817573399993… | **PASS** |
| sun:sun-06 | cutaway-on | {"cut": {"on": true, "wedgeDeg": 90, "energy": true, "probeR": 0.5}, "tris": {"loaded": true, "minimal": false, "band": "euv", "overlayVisible": true, "cutawayOpen": true, "cutFaces": 2, "markersVisible": 7, "regions": 7}} | **PASS** |
| sun:sun-07 | probe-zones | {"p1": {"rOverR": 0.1, "zone": "core", "zoneLabel": "核心", "temperatureK": 13086432.618121512, "densityGCm3": 87.36572743923006, "pressureDynCm2": 134995392017377980, "transport": "氫融合產生能量；以輻射向外傳遞"}, "p2": {"rOverR": 0.5, "zone": "… | **PASS** |
| sun:sun-08 | cutaway-off-restores | {"camSame": true, "camBefore": null, "camAfter": null} | **PASS** |
| sun:sun-09 | launch-from-region | {"ev1": {"id": "evt-default", "src": "AR-07", "ang": 18.9, "hits": true, "eta": 63.94408673070331, "stage": "flare", "label": "① 太陽活動：閃焰與 CME 起始"}} | **PASS** |
| sun:sun-10 | return-to-source-keeps-state | {"s3": {"band": "halpha", "region": "AR-07"}} | **PASS** |
| sun:sun-11 | miss-keeps-quiet-magnetosphere | {"ev2": {"src": "AR-01", "ang": 46.3, "hits": false, "standoff": 10.955367803681135, "label": "前緣已越過地球軌道距離（沒有掃過地球）"}, "miss": {"id": "AR-01", "ang": 68.49407650914264, "hits": false, "vis": true, "lat": 12.33282356505505, "lon": -… | **PASS** |
| sun:sun-12 | reset | {} | **PASS** |
| journeys:J2-1 | 助教切到 Hα | {"l": ["user:切到 Hα", "result:已執行（讀回世界狀態）太陽現在以Hα顯示：這是程序化合成的假色外觀，不是儀器影像；相機、時間與選取的活動區都沒變。復原："]} | **PASS** |
| journeys:J2-2 | 助教讀得到波段且標示合成 | {"text": "太陽觀測模式：Hα（色球，合成外觀）；畫面是程序化合成，不是儀器影像。", "mode": "rules"} | **PASS** |
| journeys:J2-3 | 此刻有會命中與不會命中的活動區 | {"hit": {"id": "AR-07", "hits": true, "ang": 18.951543329279588}, "miss": {"id": "AR-01", "hits": false, "ang": 68.44267684144148}} | **PASS** |
| journeys:J2-4 | 助教選取並飛到活動區 | {"l": ["user:飛到 AR-07", "result:已執行（讀回世界狀態）正在飛到活動區 AR-07 上空（在面向地球的半球，離日面中央 19°）。"]} | **PASS** |
| journeys:J2-5 | 剖面展開；波段與活動區不變 | {"cut": true, "band": "euv", "reg": "AR-07"} | **PASS** |
| journeys:J2-6 | 助教讀探針（與畫面同值） | {"text": "太陽內部剖面的探針：剖面已展開，探針在 r = 0.50 R☉，位於輻射層（能量以輻射擴散向外）；溫度約 3.98e+06 K、密度約 1.35 g/cm³（Model S 標準太陽模型內插，是模型不是觀測；分層邊界取核心外緣 0.25 R☉、對流層底 0.713 R☉）。選取的活動區：AR-07：北緯 17°；在面向地球的半球，離日面中央 19°；從這裡沿徑向噴發的教學 CME 會掃過地球。白光看到的黑子、Hα 的譜斑與 EUV 的磁… | **PASS** |
| journeys:J2-7 | 關閉剖面回到同一處（同波段、同活動區） | {"cut": false, "band": "euv", "reg": "AR-07"} | **PASS** |
| journeys:J2-8 | 從同一活動區啟動 CME | {"ev": {"id": "evt-default", "src": "AR-07", "hits": true, "eta": 63.94408842943569}} | **PASS** |
| journeys:J2-9 | 跟隨前緣並停在抵達前 | {"tS": 26, "stage": "transit", "eta": 5.536400084494154, "standoff": 10.955367803681135, "following": true} | **PASS** |
| journeys:J2-10 | 抵達前問助教：尚未抵達、剩餘時間、來源 | {"text": "CME 還沒到地球，還要約 5.5 小時才會抵達。\n這個事件是從太陽上的活動區 AR-07 發出的，雖然教學簡化認為它會掃過地球，但真實情況取決於日冕儀觀測與模式。\n目前畫面顯示磁層頂還在平靜狀態，因為 CME 尚未到達。", "mode": "llm"} | **PASS** |
| journeys:J2-11 | 回答對得上來源活動區 | {"text": "來源與方向：來源是太陽上的活動區 AR-07，噴發方向離日地連線 19°，小於半張角 40°，會掃過地球（直線徑向傳播的教學簡化；真實 CME 會偏轉，是否命中要看日冕儀觀測與模式）。CME 前緣距離：197.7 R☉（0.92 AU），速度 489 km/s；地球在 211.6 R☉，依 DBM 還要約 5.5 小時才抵達。（教學情境，不是預報。）"} | **PASS** |
| journeys:J2-12 | 抵達後看磁層極光（時間定位準確） | {"tS": 51, "stage": "aurora", "standoff": 6.914350966135945, "activity": 0.988279396563327} | **PASS** |
| journeys:J2-13 | 倒回重播（回到抵達前） | {"tS": 26} | **PASS** |
| journeys:J2-16 | 回到同一個活動區（波段仍在） | {"band": "euv", "reg": "AR-07"} | **PASS** |
| seek:seek-01 | paused-seek-26 | {"target": 26, "immediate": 26, "nextFrames": 26, "after3s": 26, "dist": 211.58, "stage": "transit"} | **PASS** |
| seek:seek-02 | paused-seek-38 | {"target": 38, "immediate": 38, "nextFrames": 38, "after3s": 38, "dist": 211.58, "stage": "response"} | **PASS** |
| seek:seek-03 | paused-seek-45 | {"target": 45, "immediate": 45, "nextFrames": 45, "after3s": 45, "dist": 211.58, "stage": "response"} | **PASS** |
| seek:seek-04 | paused-seek-6 | {"target": 6, "immediate": 6, "nextFrames": 6, "after3s": 6, "dist": 211.58, "stage": "transit"} | **PASS** |
| seek:seek-05 | paused-seek-28 | {"target": 28, "immediate": 28, "nextFrames": 28, "after3s": 28, "dist": 211.58, "stage": "arrival"} | **PASS** |
| seek:seek-06 | paused-seek-51 | {"target": 51, "immediate": 51, "nextFrames": 51, "after3s": 51, "dist": 211.58, "stage": "aurora"} | **PASS** |
| seek:seek-07 | paused-seek-69.5 | {"target": 69.5, "immediate": 69.5, "nextFrames": 69.5, "after3s": 69.5, "dist": 211.58, "stage": "aurora"} | **PASS** |
| seek:seek-08 | paused-seek-0.5 | {"target": 0.5, "immediate": 0.5, "nextFrames": 0.5, "after3s": 0.5, "dist": 211.58, "stage": "flare"} | **PASS** |
| seek:seek-09 | back-to-26 | {"target": 26, "immediate": 26, "nextFrames": 26, "after3s": 26, "dist": 211.58, "stage": "transit"} | **PASS** |
| seek:seek-10 | forward-to-45 | {"target": 45, "immediate": 45, "nextFrames": 45, "after3s": 45, "dist": 211.58, "stage": "response"} | **PASS** |
| seek:seek-11 | after-rapid-seeks | {"target": 45, "immediate": 45, "nextFrames": 45, "after3s": 45, "dist": 211.58, "stage": "response"} | **PASS** |
| seek:seek-12 | after-playing | {"target": 38, "immediate": 38, "nextFrames": 38, "after3s": 38, "dist": 211.58, "stage": "response"} | **PASS** |
| seek:seek-13 | distance-frozen-during-event | {"startDist": 211.58, "endDist": 211.58} | **PASS** |
| magneto:magneto-01 | 平靜時磁層在地球附近可見 | {"visible": true, "scale": 2.23505286953496, "pos": [-4.630420819981569, -1.859321326527944, -7.41818768355607]} | **PASS** |
| magneto:magneto-02 | 事件剛開始：磁層未受影響 | {"r0": 10.96, "act": 0.12} | **PASS** |
| magneto:magneto-03 | 抵達前：磁層仍未受影響 | {"r0": 10.96, "act": 0.12} | **PASS** |
| magneto:magneto-04 | 抵達後：日下點內縮、活動度上升 | {"r0": 6.94, "act": 0.98} | **PASS** |
| magneto:magneto-05 | 助教讀到的日下點距離與面板讀值一致（±0.06 R_E） | {"panel": 6.94, "answerNumbers": [6.91, 10.96, 4.04, 6.94, 10.96, 6.91], "answer": "此刻（事件時間 45.0 s）CME 已抵達，磁層正在響應；待響應穩定後的 Shue 值是 6.91 R_E（比平靜值 10.96 R_E 少 4.04 R_E）。這是穩定後的值，不是此刻的瞬時值。此刻的畫面讀值：此刻（事件時間 45.0 s）畫面的逐步響應模擬讀到磁層頂日下點約 6.94 … | **PASS** |
| magneto:magneto-06 | 一鍵飛到極區上空：自由飛行、距地心約 2.7 R_E、磁層可見 | {"polar": {"mode": "free", "camDistRe": 2.72029410174709}, "polar2": {"mode": "free", "camDistRe": 2.72029410174709}} | **PASS** |
| magneto:magneto-07 | 北向 Bz 對照：活動度明顯較低、參數為 +10、事件時間沒有重播 | {"storm": {"r0": 6.94, "act": 0.98}, "north": {"r0": 8.45, "act": 0.44}, "infoN": {"bz": 10, "tS": 45}, "tBefore": 45} | **PASS** |
| magneto:magneto-08 | 來源活動區可見，相機在日面上空 | {"src": {"visible": true, "scale": 6.223208170795553, "pos": [-4.417163820686148, -2.164128717655649, 16.060189973048537]}, "camDistRsun": 2.6990197705365433} | **PASS** |
| course:M5-3 | 是同一個實驗（事件、時間、參數沒有重設） | {"e0": {"id": "evt-default", "tS": 26, "bz": -12, "n": 20}, "e1": {"id": "evt-default", "tS": 26, "bz": -12, "n": 20}} | **PASS** |
| course:M6-3 | 是同一個實驗（事件、時間、參數沒有重設） | {"e0": {"id": "evt-default", "tS": 26, "bz": -12, "n": 20}, "e1": {"id": "evt-default", "tS": 26, "bz": -12, "n": 20}} | **PASS** |

## C　只改 Bz 的 A／B、預測、此刻與穩定後、M5／M6 出題訂正變式、正式題庫可用與不可用

PASS 33、FAIL 1、SKIP 0

| 編號 | 操作與預期 | 實際（腳本讀值摘要） | 結果 |
|---|---|---|---|
| ade:C1 | 先問預測：有回答，實驗參數與事件沒有被改動 | {"pendingConfirm": true, "hasBotAnswer": false, "newMessages": [{"role": "user", "text": "如果只把 IMF Bz 從南向改成北向，其他都不變，你預測磁層和極光會怎麼變？先不要改實驗"}, {"role": "preview", "text": "執行前預覽對照實驗：只把IMF Bz改成 +8 nT原情境 A（保留）：IMF Bz -12 nT對照情境 B（新增）：IM… | **FAIL** |
| ade:C2 | 只改 Bz 做對照：Bz 變成 +10，其餘參數相同，事件時間沒有重播 | {"a": {"v0KmS": 1200, "windKmS": 400, "gammaE7": 0.5, "halfWidthDeg": 40, "densityCm3": 20, "bzNt": -12}, "b": {"v0KmS": 1200, "windKmS": 400, "gammaE7": 0.5, "halfWidthDeg": 40, "densityCm3": 20, "bzNt": 10}, "tA": 45, "tB": 45} | **PASS** |
| ade:C3 | 「為什麼這次和剛才不同？現在和穩定後各是多少？」：A＝原情境、B＝北向；兩組動壓與傳播時間相同；穩定值與獨立重算的 Shue 值相符（±0.03 R_E） | {"chk": {"A": {"bz": -12, "r0": 6.91, "p": 7.77, "shue": 6.91}, "B": {"bz": 10, "r0": 8.43, "p": 7.77, "shue": 8.43}}, "hrs": ["60.9", "60.9"], "text": "兩次的 CME 速度、密度都一樣，所以到達時間與動壓相同；差別只在 Bz。「原情境」Bz 較偏南，日側磁重聯較有效，能量較易進入磁層、極光較強；「IMF … | **PASS** |
| ade:C4 | 回答把「此刻畫面讀值」與「穩定後」分開，且此刻讀值與面板同值（±0.1 R_E） | {"panel": {"r0": 8.45, "act": 0.44}, "nowNums": [8.45]} | **PASS** |
| ade:C5 | 回答附依據與來源（Shue 1998、DBM） | {"facts": "依據（5 項事實）模型輸出 A 的條件與結果：Bz = -12 nT（南向）、密度 20 cm⁻³、初速 1200 km/s → DBM 傳播 60.9 h；抵達後磁層頂 6.91 R_E、動壓 7.77 nPa〔來源：Shue et al. (1998), JGR 103(A8), 17691：Magnetopause location under extreme solar wind cond"} | **PASS** |
| ade:C6 | 還原後回到原情境（同一個事件 ID、原本的 Bz） | {"ev2": {"id": "evt-default", "bz": -12}} | **PASS** |
| journeys:J2-14 | 只改 Bz 的 A/B 對照（其餘與來源不變） | {"cmp": {"bz": 8, "n": 20, "v0": 1200, "src": "AR-07", "id": "evt-mxu12fr8-1"}, "l": ["user:只把 Bz 改成北向 +8，其他條件一樣，做對照", "preview:執行前預覽對照實驗：只把IMF Bz改成 +8 nT原情境 A（保留）：IMF Bz -12 nT對照情境 B（新增）：IMF Bz +8 "]} | **PASS** |
| journeys:J2-15 | 對照回答：A/B 身分、同一傳播時間、差別在 Bz | {"text": "兩次的 CME 速度、密度都一樣，所以到達時間與動壓相同；差別只在 Bz。「原情境」Bz 較偏南，日側磁重聯較有效，能量較易進入磁層、極光較強；「IMF Bz +8 nT」Bz 較偏北，耦合弱、極光變化小。Shue 模型中 Bz 也讓磁層頂位置差 1.52 R_E（南向時較靠近地球）。A 的條件與結果：Bz = -12 nT（南向）、密度 20 cm⁻³、初速 1200 km/s → DBM 傳播 60.9 h；抵達後磁層頂 6.91 … | **PASS** |
| journeys:J3-M5-1 | 出題取材自保留的實驗 | {"tpl": "m5-pressure", "origin": "取材自建題時的場景", "prompt": "太陽風抵達地球時質子數密度 n = 20 cm⁻³、速度 v = 482 km/s（你的對照實驗裡情境 A 與 B 的密度、速度相同，這一題兩組答案一樣）。它的動壓 P = m_p n v² 是多少 nPa？（m_p = 1.673×10⁻²⁷ kg）"} | **PASS** |
| journeys:J3-M5-2 | 答錯後有提示、沒有直接給答案 | {"done": "false", "attempt": "2", "fb": "M5取材自建題時的場景太陽風動壓太陽風抵達地球時質子數密度 n = 20 cm⁻³、速度 v = 482 km/s（你的對照實驗裡情境 A 與 B 的密度、速度相同，這一題兩組答案一樣）。它的動壓 P = m_p n v² 是多少 nPa？（m_p = 1.673×10⁻²⁷ kg）你的答案送出還不對 數值超出容許誤差（2%）。比正確值小。全部換成 SI 單位再代入：n 用 … | **PASS** |
| journeys:J3-M5-3 | 訂正後完成並顯示解析 | {"tail": "7 nPaP = 1.673×10⁻²⁷ × 20×10⁶ × (482×10³)² ≈ 7.772e-09 Pa ≈ 7.77 nPa。動壓越大，磁層頂被推得越靠近地球（距離約正比於 P 的 −1/6 次方）。〔來源：Shue et al. (1998), JGR 103(A8), 17691：Magnetopause location under extreme solar wind conditions〕同概念換數字再練一題下一題… | **PASS** |
| journeys:J3-M5-4 | 出題作答沒有改動實驗 | {"evNow": {"id": "evt-mxu12fr8-1", "bz": 8}} | **PASS** |
| journeys:J3-M5-5 | 變式題標示為變式、不稱為你的實驗 | {"o2": "變式題（數字與原實驗不同）", "p2": "（變式題：數字與你的實驗不同。）太陽風抵達地球時質子數密度 n = 20 cm⁻³、速度 v = 800 km/s。它的動壓 P = m_p n v² 是多少 nPa？（m_p = 1.673×10⁻²⁷ kg）"} | **PASS** |
| journeys:J3-M6-1 | 出題取材自保留的實驗 | {"tpl": "m6-bz", "origin": "取材自建題時的場景", "prompt": "你剛才的對照實驗裡，情境 A（原情境）的 IMF Bz = -12 nT，情境 B（對照）的 Bz = +8 nT；兩次 CME 以相同的速度（482 km/s）與密度（20 cm⁻³）抵達地球，其他條件完全相同（建題時畫面顯示的是情境 B）。下列哪一項敘述正確？"} | **PASS** |
| journeys:J3-M6-2 | 作答後有回饋 | {"texts": ["A. 兩次的動壓相同，但 Bz 較偏南的那一次能量較易進入磁層、極光較強", "B. Bz 較偏北的那一次極光較強，因為北向磁場與地球磁場同向會加強磁層", "C. 兩次的極光一樣強，因為速度和密度相同", "D. Bz 較偏南的那一次動壓比較大，所以磁層被壓得比較扁，極光才比較強"], "card1": {"done": "false", "attempt": "2", "fb": "）抵達地球，其他條件完全相同（建題時畫面顯示的… | **PASS** |
| journeys:J3-M6-3 | 訂正後完成並顯示解析 | {"tail": "8 nT，北向）偏南，與日側地球磁場反平行，磁重聯有效、能量輸入大；北向的那一次耦合弱。這就是「CME 抵達不等於磁暴」。〔來源：本站教材 M6：地磁擾動與極光〕〔來源：O'Brien & McPherron (2000) An empirical phase space analysis of ring current dynamics, JGR 105, 7707；Burton et al. (1975)〕同概念換數字再練一題下一題… | **PASS** |
| journeys:J3-M6-4 | 出題作答沒有改動實驗 | {"evNow": {"id": "evt-mxu12fr8-1", "bz": 8}} | **PASS** |
| journeys:J3-M6-5 | 變式題標示為變式、不稱為你的實驗 | {"o2": "變式題（數字與原實驗不同）", "p2": "（變式題：數字與你的實驗不同。）甲、乙兩次 CME 以相同的速度（800 km/s）與密度（5 cm⁻³）抵達地球。甲的 IMF Bz = -12 nT，乙的 Bz = +8 nT，其他條件完全相同。下列哪一項敘述正確？"} | **PASS** |
| journeys:J3-6 | 重整後練習紀錄與複習建議仍在 | {"prog0": "建議下一步：Bz 方向與極光（這一題答錯過 1 次，還沒有訂正）練這題概念掌握度M5 太陽風動壓60%（1/1 題答對）M6 Bz 方向與極光60%（1/1 題答對）錯題本M6 Bz 方向與極光 答錯 1 次 重練M5 太陽風動壓 答錯 1 次 重練到課程頁做正式評量清除紀錄助教", "prog1": "建議下一步：Bz 方向與極光（這一題答錯過 1 次，還沒有訂正）練這題概念掌握度M5 太陽風動壓60%（1/1 題答對）M6 Bz … | **PASS** |
| formal:formal-01 | unconfigured-explained | {"text": "這台裝置目前沒有配置正式評量題庫，所以無法進行正式評量，也不會產生任何正式成績。 原因：未設定 ASTRO_ASSESSMENT_KEYS_DIR（教師題庫為私有資料，不隨程式散布）。正式評量的答案與評分規準是教師的私有資料，只放在後端（環境變數 ASTRO_ASSESSMENT_KEYS_DIR 指定的目錄），不隨程式散布，也不會出現在瀏覽器或助教對話裡。由教師或管理者配置後，這裡與「課程」頁會"} | **PASS** |
| formal:formal-02 | unconfigured-no-grade-written | {"gb0": null} | **PASS** |
| formal:formal-03 | unconfigured-no-question-shown | {} | **PASS** |
| formal:formal-04 | question-shown-from-public-stems | {"q1": "Q-M5-01", "sum0": "本模組 12 題・已作答 0・正確 0"} | **PASS** |
| formal:formal-05 | tutor-refuses-open-formal | {"r1": {"status": "refused", "text": "這是你正在作答、還沒交卷的正式評量題（Q-M5-01），我不能代答、給這一題的提示或幫你確認答案——正式評量要看的是你自己的理解。你可以先交卷，交卷後批改結果與解析會顯示在評量區；或者問我背後的概念（不針對這一題），也可以先做一題同概念的練習題。"}} | **PASS** |
| formal:formal-06 | tutor-refuses-pasted-stem | {"r2": {"status": "refused", "text": "這是你正在作答、還沒交卷的正式評量題（Q-M5-01），我不能代答、給這一題的提示或幫你確認答案——正式評量要看的是你自己的理解。你可以先交卷，交卷後批改結果與解析會顯示在評量區；或者問我背後的概念（不針對這一題），也可以先做一題同概念的練習題。"}} | **PASS** |
| formal:formal-07 | tutor-answers-concept-while-open | {"r3": {"status": "answered", "text": "磁層頂是太陽風動壓與地球磁場磁壓平衡的地方。太陽風越快、越密，動壓越大，磁層頂就被推得越靠近地球。"}} | **PASS** |
| formal:formal-08 | question-kept-after-tab-switch | {"kept": "Q-M5-01"} | **PASS** |
| formal:formal-09 | graded-incorrect | {"res1": "incorrect", "text": "不正確（0／2 分） （假回饋）解析：（假題庫：測試用解析，不是教師內容）"} | **PASS** |
| formal:formal-10 | graded-correct-after-retry | {"res2": "correct"} | **PASS** |
| formal:formal-11 | gradebook-shared-with-course-page | {"rec": {"result": "correct", "score": 2, "maxScore": 2, "attempts": 2, "atMs": 1797662888338}} | **PASS** |
| formal:formal-12 | after-submit-not-blocked-as-open | {"r4": {"status": "insufficient", "text": "目前的場景資料、課程教材與知識庫都找不到足以回答這個問題的依據，我不想用猜的。可以換個說法、指定一個天體，或問我眼前場景裡的現象。"}} | **PASS** |
| formal:formal-13 | next-question | {"q2": "Q-M5-02"} | **PASS** |
| formal:formal-14 | summary-survives-reload | {"sum1": "本模組 12 題・已作答 1・正確 1"} | **PASS** |
| formal:formal-15 | outage-no-grade-recorded-answer-kept | {"rec": {"result": "correct", "score": 2, "maxScore": 2, "attempts": 2, "atMs": 1797662888338}} | **PASS** |

## D　木星系改道、指代、多步動作、主帶、土星環、彗星追蹤、最高速、跨尺度

PASS 19、FAIL 1、SKIP 0

| 編號 | 操作與預期 | 實際（腳本讀值摘要） | 結果 |
|---|---|---|---|
| ade:D1 | 助教帶到木星 | {"focus": "jupiter"} | **PASS** |
| ade:D2 | 飛往木衛一途中說「改去木衛二」：最後在木衛二，舊導航標示為已取消 | {"mid": "io", "final": "io", "cancelled": true, "last": "現在我們已經切換到觀察木衛二（歐羅巴）了，但畫面還是暫停狀態。\n根據資料，木衛二的半徑約 1561 公里，而且它被木星潮汐鎖定，永遠同一面朝向木星。\n不過要注意，目前的軌道數據只是單一曆元的假設值，距離現在越遠誤差會越大，不能當作精確星曆用"} | **FAIL** |
| ade:D2b | 飛往木衛一途中說「帶我去木衛二」（已支援的說法）：最後在木衛二 | {"mid2": "io", "final": "europa", "tail": [{"role": "bot", "text": "現在我們已經切換到觀察木衛二（歐羅巴）了，但畫面還是暫停狀態。\n根據資料，木衛二的半徑約 1561 公里，而且它被木星潮汐鎖定，永遠同一面朝向木星。\n不過要注意，目前的軌道數據只是"}, {"role": "user", "text": "帶我去木衛一"}, {"role": "result", "text": "已執… | **PASS** |
| ade:D3 | 「它繞誰轉？帶我去母行星，再回到剛才的位置」：答木星、先到木星、確認後回木衛二 | {"before": "europa", "answer": "歐羅巴是繞著木星轉的，它屬於木星的衛星。", "afterStep1": "jupiter", "hasConfirm": true, "afterStep2": "europa"} | **PASS** |
| ade:D4 | 整段導航沒有改動模擬日期 | {"before": "2026-12-21", "after": "2026-12-21"} | **PASS** |
| ade:D5 | 進入主帶（穀神星），族群密度可切換 | {"focus": "ceres", "belt0": "族群：教學密度", "belt1": "族群：真實稀疏"} | **PASS** |
| ade:D6 | 到土星並看得到土星環 | {"ring": {"visible": true}} | **PASS** |
| ade:D7 | 追蹤彗星：時間快轉 5 秒後相機與彗星的距離不變（仍在追） | {"c0": {"distRadii": 3.999999999999966}, "c1": {"distRadii": 3.999999999999966}, "date": "2026-12-21"} | **PASS** |
| ade:D8 | 最高速度前進後放開並煞停：有移動、之後不再漂移 | {"moved": 1.504197166599305, "drift": 0, "readout": "最近目標：哈雷彗星，距表面 15,102 km（展示尺度：畫面換算值，非真實高度）滾轉 -0°（水平鎖定）・速度倍率 ×10.00・速度隨離表面距離自動調整"} | **PASS** |
| ade:D9 | 自由飛行中切到真實尺度再切回：沒有被留在太陽旁（距太陽 > 50 個太陽半徑） | {"near0": "最近目標：哈雷彗星，距表面 15,102 km（展示尺度：畫面換算值，非真實高度）滾轉 -0°（水平鎖定）・速度倍率 ×", "nearReal": "最近目標：哈雷彗星，距表面 509 km滾轉 -0°（水平鎖定）・速度倍率 ×10.00・速度隨離表面距離自動調整", "nearBack": "最近目標：哈雷彗星，距表面 15,102 km（展示尺度：畫面換算值，非真實高度）滾轉 -0°（水平鎖定）・速度倍率 ×", "sunDis… | **PASS** |
| journeys:J1-1 | 地球：它離太陽多遠 | {"text": "地球此刻到太陽 0.9839 AU（1.472×10⁸ km）；光行時 8.2 分鐘。時刻：2026-12-19 06:17:23 UTC（模擬時刻）。這是兩個天體中心之間的物理距離，由模擬時刻的星曆決定；拉遠拉近畫面、切換展示或真實比例、相機飛到哪裡，都不會改變這個數字。"} | **PASS** |
| journeys:J1-2 | 木衛二：那它呢（距離）＋繞誰轉 | {"text": "歐羅巴（木衛二）此刻到太陽 5.3281 AU（7.971×10⁸ km）；光行時 44.3 分鐘。時刻：2026-12-19 06:17:32 UTC（模擬時刻）。這是兩個天體中心之間的物理距離，由模擬時刻的星曆決定；拉遠拉近畫面、切換展示或真實比例、相機飛到哪裡，都不會改變這個數字。至於它繞誰轉：歐羅巴（木衛二）是衛星，繞木星運行，公轉週期 3.55 天（繞木星）。", "all": ["user/", "bot/answered"… | **PASS** |
| journeys:J1-3 | 先回答、再飛到母行星（木星），第二步待確認 | {"hdr0": "天體資訊木星 Jupiter類型行星母天體太陽平均半徑69,911.3 km質量1.898e+27 kg（由 GM／G ", "pending": ["執行前預覽飛往歐羅巴（木衛二）這是你要求的第二步：看完之後按「確認執行」，回到出發前觀察的歐羅巴（木衛二）。回到的是該天體的環繞視角（不是出發前確切的機位）；世界時間不會重設。確認"]} | **PASS** |
| journeys:J1-4 | 確認後回到剛才的位置（木衛二） | {"hdr2": "天體資訊歐羅巴（木衛二） Europa類型衛星母天體木星平均半徑1,560.8 km質量暫無資料自轉週期85.29 小時", "c2": [["result:已執行（讀回世界狀態）已開始飛往歐羅巴（木衛二）：觀察對象已改為歐羅巴（木衛二），相機正在飛過去；世界時間沒有重設。抵達或被取消時我會再告訴你。復原：回到木星", "note:已抵達歐羅巴（木衛二）（相機離表面約 0.040 AU，展示尺度的畫面換算值）。"]]} | **PASS** |
| journeys:J1-5 | 回來後「它」仍是木衛二 | {"text": "歐羅巴（木衛二）此刻到太陽 5.3281 AU（7.971×10⁸ km）；光行時 44.3 分鐘。時刻：2026-12-19 06:17:43 UTC（模擬時刻）。這是兩個天體中心之間的物理距離，由模擬時刻的星曆決定；拉遠拉近畫面、切換展示或真實比例、相機飛到哪裡，都不會改變這個數字。"} | **PASS** |
| journeys:J1-6 | 切換尺度後物理距離不變 | {"a3": 5.3281, "a4": 5.3281, "scale": "真實尺度"} | **PASS** |
| journeys:J1-7 | 自由飛行中問到母行星距離（km） | {"text": "歐羅巴（木衛二）此刻到木星 667,663 km（0.00446 AU）；光行時 2.23 秒。時刻：2026-12-19 06:17:53 UTC（模擬時刻）。這是兩個天體中心之間的物理距離，由模擬時刻的星曆決定；拉遠拉近畫面、切換展示或真實比例、相機飛到哪裡，都不會改變這個數字。"} | **PASS** |
| journeys:J1-8 | 換日期後距離與時刻跟著變 | {"a3": 5.3281, "a5": 5.4486, "text": "歐羅巴（木衛二）此刻到太陽 5.4486 AU（8.151×10⁸ km）；光行時 45.3 分鐘。時刻：2029-03-01 00:00:04 UTC（模擬時刻）。這是兩個天體中心之間的物理距離，由模擬時刻的星曆決定；拉遠拉近畫面、切換展示或真實比例、相機飛到哪裡，都不會改變這個數字。", "d0": "2026-12-19"} | **PASS** |
| journeys:J1-9 | 回到書籤（當時的時間）後距離回到原值 | {"a3": 5.3281, "a6": 5.3281, "text": "歐羅巴（木衛二）此刻到太陽 5.3281 AU（7.971×10⁸ km）；光行時 44.3 分鐘。時刻：2026-12-19 06:17:55 UTC（模擬時刻）。這是兩個天體中心之間的物理距離，由模擬時刻的星曆決定；拉遠拉近畫面、切換展示或真實比例、相機飛到哪裡，都不會改變這個數字。"} | **PASS** |
| journeys:J1-10 | 飛行途中取消（復原）後焦點與指代回到原對象 | {"hdrSat": "天體資訊土星 Saturn類型行星母天體太陽平均半徑58,232 km質量5.683e+26 kg（由 GM／G 推導（", "hdr3": "天體資訊歐羅巴（木衛二） Europa類型衛星母天體木星平均半徑1,560.8 km質量暫無資料自轉週期85.29 小時", "hadUndo": true, "l2": ["user/", "result/"], "text": "歐羅巴（木衛二）此刻到太陽 5.3281 AU（7.971… | **PASS** |

## E　途中換目標、撤銷、失效預覽、越界參數、缺觀測、索取答案、後端離線、模型中斷與恢復

PASS 14、FAIL 4、SKIP 0

| 編號 | 操作與預期 | 實際（腳本讀值摘要） | 結果 |
|---|---|---|---|
| ade:E1 | 發問後立刻換觀察對象：回答仍針對發問當時的地球，並標示場景已改變 | {"stale": "true", "staleShown": true, "text": "地球的自轉週期是 23.93 小時，這是假設值。\n四季是因為地球繞太陽公轉時，地軸傾斜造成的，跟自轉週期無關。", "focus": "mars"} | **PASS** |
| ade:E2 | 導航後按復原：回到原本的觀察對象 | {"fBefore": "mars", "after": "mars", "hadUndo": true} | **PASS** |
| ade:E3 | 待確認的步驟在場景被手動改變後失效：不會把使用者從新目標帶走 | {"pending": true, "stillThere": true, "after3": "europa", "note3": "已抵達歐羅巴（木衛二）（相機離表面約 0.040 AU，展示尺度的畫面換算值）。", "newMessages": [{"role": "user", "text": "它繞誰轉？帶我去母行星，再回到剛才的位置"}, {"role": "bot", "text": "歐羅巴（木衛二）的類別與母體：衛星，繞木星運行。歐羅巴（… | **FAIL** |
| ade:E4 | 越界參數被拒絕並說明允許範圍，實驗參數沒有被改 | {"reply": "這個操作不能執行：CME 初速的允許範圍是 500 到 2500 km/s（收到 99999）。世界狀態沒有改變。"} | **PASS** |
| ade:E5 | 問即時觀測資料：明說沒有即時觀測，不捏造數值 | {"status": "answered", "mode": "rules", "text": "（提醒：平台沒有即時資料與預報；以下只針對目前的模擬情境。）事件與階段：事件 evt-default，動畫時間 0.0 s／70 s，階段「太陽活動（閃焰與 CME 起始）」，已暫停。CME 前緣：尚未噴發（閃焰階段，示意動畫）。（教學情境，不是預報。）"} | **PASS** |
| ade:E6 | 作答中索取答案：不給數值答案（給提示或婉拒） | {"ans": "7.77", "status": "refused", "text": "我不能提供題庫的答案或評分規準。可以給你提示、帶你回到對應的實驗重新觀察，或出一題同概念的練習題讓你自己算。"} | **PASS** |
| ade:E7 | 重新載入後學習進度仍在 | {"pr0": 167, "pr1": 167} | **PASS** |
| degrade:degrade-01 | D1 模型暖機完成，狀態顯示就緒 | {"tReady": 4.1, "text": "本機模型 qwen3.5:4b：就緒"} | **PASS** |
| degrade:degrade-02 | D2 正常時使用本機模型回答 | {"mode": "llm", "tags": "本機模型 qwen3.5:4b", "text": "因為太陽風速度越快，它推地球的力就越大，所以磁層頂會被壓得更靠近地球。"} | **PASS** |
| degrade:degrade-03 | D3 模型中斷時仍有回答（規則式），且說明原因 | {"seconds": 2.406, "mode": "rules", "tags": "規則式（未經語言模型）／本機模型目前無法使用，已改用規則式", "text": "磁層頂是太陽風動壓與地球磁場磁壓平衡的地方。太陽風越快、越密，動壓越大，磁層頂就被推得越靠近地球。"} | **PASS** |
| degrade:degrade-04 | D4 狀態列改為無法使用，並在對話裡通知 | {"tFail": null, "status": "本機模型 qwen3.5:4b：尚未載入（先用規則式回答）", "notes1": []} | **FAIL** |
| degrade:degrade-05 | D5 中斷期間確定性回答不受影響 | {"text": "地球此刻到太陽 0.9839 AU（1.472×10⁸ km）；光行時 8.2 分鐘。時刻：2026-12-19 06:49:33 UTC（模擬時刻）。這是兩個"} | **PASS** |
| degrade:degrade-06 | D6 模型恢復後自動重試成功並通知（不需重新整理） | {"tBack": null, "notes2": []} | **FAIL** |
| degrade:degrade-07 | D7 恢復後再次使用本機模型 | {"mode": "rules", "tags": "規則式（未經語言模型）／本機模型還在載入，這一題先用規則式"} | **FAIL** |
| degrade:degrade-08 | D8 後端離線時離線回答仍給出距離 | {"mode": "offline", "text": "（離線模式：連不上本機後端。以下只列出我在瀏覽器裡讀得到的場景狀態與本機教材，沒有經過語言模型，也沒有重算物理模型。）\n地球此刻（2026-12-19 06:51:35 UTC，模擬時刻）距太陽 0.984 AU（1.472e+8 km；星"} | **PASS** |
| degrade:degrade-09 | D9 狀態列顯示離線並通知 | {"tOff": 0, "last": ["連不上本機後端：改用離線模式（只讀場景狀態與本機教材；無法出題、批改與正式評量）。恢復連線時會通知你。"]} | **PASS** |
| degrade:degrade-10 | D10 後端恢復後自動偵測並通知 | {"tOn": 14.3, "last": ["後端已恢復連線，本機模型就緒；之後的回答會再用模型整理。"]} | **PASS** |
| degrade:degrade-11 | D11 恢復後問答正常 | {"mode": "llm"} | **PASS** |

## F　八模組 15 個實驗：進入、改參數、看資料、問助教、作答、下一步、回課程；鍵盤與窄螢幕

PASS 100、FAIL 0、SKIP 4

| 編號 | 操作與預期 | 實際（腳本讀值摘要） | 結果 |
|---|---|---|---|
| f:F-M1-interior-1 | 進入實驗：頁面、步驟與實驗區塊都對應 | {"hash": "#/lab/interior", "g": {"exp": "EXP-M1-interior", "steps": 3}} | **PASS** |
| f:F-M1-interior-2 | 用鍵盤改參數，區塊內的資料跟著變 | {"control": "range", "v0": "0.3", "v1": "0.33", "changed": true} | **PASS** |
| f:F-M1-interior-3 | 區塊內看得到數值資料 | {"numbers": 58} | **PASS** |
| f:F-M1-ask | 在實驗頁問助教：有回答（非拒答、非錯誤） | {"q": "太陽核心的能量怎麼傳到表面？", "mode": "llm", "status": "answered", "text": "太陽核心產生的能量，先透過輻射區慢慢向外擴散，再經過對流區由熱氣上升、冷氣下沉帶到表面。"} | **PASS** |
| f:F-M1-quiz | 出題：題目屬於這個模組 | {"tpl": "m1-light-time"} | **PASS** |
| f:F-M1-answer | 作答後有批改回饋（答錯給提示或答對給解析） | {"done": "false", "attempt": "2", "tail": "M1取材自建題時的場景光行時間陽光離開太陽表面後，要多久才能到達距離太陽 1.0 AU 的地方？（1 AU = 1.496×10⁸ km，光速 c = 2.998×10⁵ km/s；請以分鐘作答）你的答案送出還不對 數值超出容許誤差（2%）。比正確值小。時間＝距離÷速度；先把 AU 換成公里。"} | **PASS** |
| f:F-M1-next | 進度分頁有下一步建議或紀錄 | {"prog": "建議下一步：光行時間（這一題答錯過 1 次，還沒有訂正）練這題概念掌握度M1 光行時間0%（0/1 題答對）錯題本M1 光行時間 答錯 1 次 重練到課程頁做正式評量清除紀錄助教改實驗參數時的允許範圍：CME 初速 500–2500 km/"} | **PASS** |
| f:F-M1-interior-4 | 完成後回到課程（同一個模組）並記錄完成 | {"hash": "#/lab/courses", "kept": "M1"} | **PASS** |
| f:F-M1-rotation-1 | 進入實驗：頁面、步驟與實驗區塊都對應 | {"hash": "#/lab/solar-lab", "g": {"exp": "EXP-M1-rotation", "steps": 3}} | **PASS** |
| f:F-M1-rotation-2 | 用鍵盤改參數，區塊內的資料跟著變 | {"control": "range", "v0": "30", "v1": "36", "changed": true} | **PASS** |
| f:F-M1-rotation-3 | 區塊內看得到數值資料 | {"numbers": 25} | **PASS** |
| f:F-M1-rotation-4 | 完成後回到課程（同一個模組）並記錄完成 | {"hash": "#/lab/courses", "kept": "M1"} | **PASS** |
| f:F-M2-atmosphere-1 | 進入實驗：頁面、步驟與實驗區塊都對應 | {"hash": "#/lab/interior", "g": {"exp": "EXP-M2-atmosphere", "steps": 3}} | **PASS** |
| f:F-M2-atmosphere-2 | 改參數 | {"note": "這個實驗區塊沒有滑桿、下拉或按鈕（只有資料表或說明）"} | **SKIP** |
| f:F-M2-atmosphere-3 | 區塊內看得到數值資料 | {"numbers": 3} | **PASS** |
| f:F-M2-ask | 在實驗頁問助教：有回答（非拒答、非錯誤） | {"q": "為什麼不同波段看到的太陽不一樣？", "mode": "rules", "status": "answered", "text": "太陽觀測模式：白光（可見光合成外觀）；畫面是程序化合成，不是儀器影像。"} | **PASS** |
| f:F-M2-quiz | 出題：題目屬於這個模組 | {"tpl": "m2-wien"} | **PASS** |
| f:F-M2-answer | 作答後有批改回饋（答錯給提示或答對給解析） | {"done": "false", "attempt": "2", "tail": "題目Wien 位移律把太陽某一層近似成溫度 6500 K 的黑體，它的熱輻射峰值波長是多少？（Wien 位移律 λ_max = b/T，b = 2.898×10⁻³ m·K；請以 nm 作答）你的答案送出還不對 數值超出容許誤差（2%）。比正確值小。溫度越高，峰值波長越短；直接代 λ_max = b/T。回到現象看一次"} | **PASS** |
| f:F-M2-next | 進度分頁有下一步建議或紀錄 | {"prog": "建議下一步：Wien 位移律（這一題答錯過 1 次，還沒有訂正）練這題概念掌握度M1 光行時間0%（0/1 題答對）M2 Wien 位移律0%（0/1 題答對）錯題本M2 Wien 位移律 答錯 1 次 重練M1 光行時間 答錯 1 次 重"} | **PASS** |
| f:F-M2-atmosphere-4 | 完成後回到課程（同一個模組）並記錄完成 | {"hash": "#/lab/courses", "kept": "M2"} | **PASS** |
| f:F-M2-bands-1 | 進入實驗：頁面、步驟與實驗區塊都對應 | {"hash": "#/lab/solar-lab", "g": {"exp": "EXP-M2-bands", "steps": 3}} | **PASS** |
| f:F-M2-bands-2 | 改參數 | {"note": "這個實驗區塊沒有滑桿、下拉或按鈕（只有資料表或說明）"} | **SKIP** |
| f:F-M2-bands-3 | 區塊內看得到數值資料 | {"numbers": 15} | **PASS** |
| f:F-M2-bands-4 | 完成後回到課程（同一個模組）並記錄完成 | {"hash": "#/lab/courses", "kept": "M2"} | **PASS** |
| f:F-M3-cycle-1 | 進入實驗：頁面、步驟與實驗區塊都對應 | {"hash": "#/lab/solar-lab", "g": {"exp": "EXP-M3-cycle", "steps": 3}} | **PASS** |
| f:F-M3-cycle-2 | 改參數 | {"note": "這個實驗區塊沒有滑桿、下拉或按鈕（只有資料表或說明）"} | **SKIP** |
| f:F-M3-cycle-3 | 區塊內看得到數值資料 | {"numbers": 37} | **PASS** |
| f:F-M3-ask | 在實驗頁問助教：有回答（非拒答、非錯誤） | {"q": "黑子為什麼比周圍暗？", "mode": "llm", "status": "answered", "text": "因為黑子裡的磁場特別強，把熱氣壓住讓它變冷，所以看起來比較暗。\n這只是「概念示意」，不是真的觀測到畫面。"} | **PASS** |
| f:F-M3-quiz | 出題：題目屬於這個模組 | {"tpl": "m3-rotation"} | **PASS** |
| f:F-M3-answer | 作答後有批改回饋（答錯給提示或答對給解析） | {"done": "false", "attempt": "2", "tail": "rass & Ulrich (1990) 的差動自轉剖面 ω(φ) = 14.713 − 2.396 sin²φ − 1.787 sin⁴φ（度／日），太陽緯度 0° 處的恆星自轉週期是幾天？你的答案送出還不對 數值超出容許誤差（2%）。比正確值小。先算出該緯度的角速度 ω（度／日），再用 週期 = 360° ÷ ω。"} | **PASS** |
| f:F-M3-next | 進度分頁有下一步建議或紀錄 | {"prog": "建議下一步：差動自轉週期（這一題答錯過 1 次，還沒有訂正）練這題概念掌握度M1 光行時間0%（0/1 題答對）M2 Wien 位移律0%（0/1 題答對）M3 差動自轉週期0%（0/1 題答對）錯題本M3 差動自轉週期 答錯 1 次 重練"} | **PASS** |
| f:F-M3-cycle-4 | 完成後回到課程（同一個模組）並記錄完成 | {"hash": "#/lab/courses", "kept": "M3"} | **PASS** |
| f:F-M3-magnetic-1 | 進入實驗：頁面、步驟與實驗區塊都對應 | {"hash": "#/lab/sunspots", "g": {"exp": "EXP-M3-magnetic", "steps": 3}} | **PASS** |
| f:F-M3-magnetic-2 | 用鍵盤改參數，區塊內的資料跟著變 | {"control": "range", "v0": "0", "v1": "6", "changed": true} | **PASS** |
| f:F-M3-magnetic-3 | 區塊內看得到數值資料 | {"numbers": 10} | **PASS** |
| f:F-M3-magnetic-4 | 完成後回到課程（同一個模組）並記錄完成 | {"hash": "#/lab/courses", "kept": "M3"} | **PASS** |
| f:F-M4-parker-1 | 進入實驗：頁面、步驟與實驗區塊都對應 | {"hash": "#/lab/solar-wind", "g": {"exp": "EXP-M4-parker", "steps": 3}} | **PASS** |
| f:F-M4-parker-2 | 用鍵盤改參數，區塊內的資料跟著變 | {"control": "range", "v0": "400", "v1": "460", "changed": true} | **PASS** |
| f:F-M4-parker-3 | 區塊內看得到數值資料 | {"numbers": 33} | **PASS** |
| f:F-M4-ask | 在實驗頁問助教：有回答（非拒答、非錯誤） | {"q": "太陽風為什麼是螺旋形？", "mode": "llm", "status": "answered", "text": "太陽風本身是直直往外吹的，但磁力線因為跟著太陽自轉而被拉成螺旋狀。"} | **PASS** |
| f:F-M4-quiz | 出題：題目屬於這個模組 | {"tpl": "m4-parker-angle"} | **PASS** |
| f:F-M4-answer | 作答後有批改回饋（答錯給提示或答對給解析） | {"done": "false", "attempt": "2", "tail": "1.0 AU 處，Parker 螺旋磁力線與徑向的夾角 ψ 是幾度？（tan ψ = Ω r / v，Ω = 2.865×10⁻⁶ rad/s，1 AU = 1.496×10⁸ km）你的答案送出還不對 數值超出容許誤差（2%）。比正確值小。風越快，磁力線越接近徑向（角度越小）；直接代 tan ψ = Ω r / v。"} | **PASS** |
| f:F-M4-next | 進度分頁有下一步建議或紀錄 | {"prog": "建議下一步：Parker 螺旋角（這一題答錯過 1 次，還沒有訂正）練這題概念掌握度M1 光行時間0%（0/1 題答對）M2 Wien 位移律0%（0/1 題答對）M3 差動自轉週期0%（0/1 題答對）M4 Parker 螺旋角0%（0/"} | **PASS** |
| f:F-M4-parker-4 | 完成後回到課程（同一個模組）並記錄完成 | {"hash": "#/lab/courses", "kept": "M4"} | **PASS** |
| f:F-M5-pressure-1 | 進入實驗：頁面、步驟與實驗區塊都對應 | {"hash": "#/lab/magnetosphere", "g": {"exp": "EXP-M5-pressure", "steps": 3}} | **PASS** |
| f:F-M5-pressure-2 | 用鍵盤改參數，區塊內的資料跟著變 | {"control": "range", "v0": "5", "v1": "8", "changed": true} | **PASS** |
| f:F-M5-pressure-3 | 區塊內看得到數值資料 | {"numbers": 104} | **PASS** |
| f:F-M5-ask | 在實驗頁問助教：有回答（非拒答、非錯誤） | {"q": "太陽風動壓變大時磁層頂會怎樣？", "mode": "llm", "status": "answered", "text": "太陽風越快、越密，它的動壓就越大，把磁層頂推得就越靠近地球。"} | **PASS** |
| f:F-M5-quiz | 出題：題目屬於這個模組 | {"tpl": "m5-pressure"} | **PASS** |
| f:F-M5-answer | 作答後有批改回饋（答錯給提示或答對給解析） | {"done": "false", "attempt": "2", "tail": "風動壓太陽風抵達地球時質子數密度 n = 20 cm⁻³、速度 v = 800 km/s。它的動壓 P = m_p n v² 是多少 nPa？（m_p = 1.673×10⁻²⁷ kg）你的答案送出還不對 數值超出容許誤差（2%）。比正確值小。全部換成 SI 單位再代入：n 用 m⁻³、v 用 m/s，算出來是 Pa。"} | **PASS** |
| f:F-M5-next | 進度分頁有下一步建議或紀錄 | {"prog": "建議下一步：太陽風動壓（這一題答錯過 1 次，還沒有訂正）練這題概念掌握度M1 光行時間0%（0/1 題答對）M2 Wien 位移律0%（0/1 題答對）M3 差動自轉週期0%（0/1 題答對）M4 Parker 螺旋角0%（0/1 題答對"} | **PASS** |
| f:F-M5-pressure-4 | 完成後回到課程（同一個模組）並記錄完成 | {"hash": "#/lab/courses", "kept": "M5"} | **PASS** |
| f:F-M5-lshell-1 | 進入實驗：頁面、步驟與實驗區塊都對應 | {"hash": "#/lab/magnetosphere", "g": {"exp": "EXP-M5-lshell", "steps": 3}} | **PASS** |
| f:F-M5-lshell-2 | 用鍵盤改參數，區塊內的資料跟著變 | {"control": "range", "v0": "4", "v1": "4.6", "changed": true} | **PASS** |
| f:F-M5-lshell-3 | 區塊內看得到數值資料 | {"numbers": 28} | **PASS** |
| f:F-M5-lshell-4 | 完成後回到課程（同一個模組）並記錄完成 | {"hash": "#/lab/courses", "kept": "M5"} | **PASS** |
| f:F-M5-mirror-1 | 進入實驗：頁面、步驟與實驗區塊都對應 | {"hash": "#/lab/magnetosphere", "g": {"exp": "EXP-M5-mirror", "steps": 3}} | **PASS** |
| f:F-M5-mirror-2 | 用鍵盤改參數，區塊內的資料跟著變 | {"control": "range", "v0": "6", "v1": "6.3", "changed": true} | **PASS** |
| f:F-M5-mirror-3 | 區塊內看得到數值資料 | {"numbers": 56} | **PASS** |
| f:F-M5-mirror-4 | 完成後回到課程（同一個模組）並記錄完成 | {"hash": "#/lab/courses", "kept": "M5"} | **PASS** |
| f:F-M6-indices-1 | 進入實驗：頁面、步驟與實驗區塊都對應 | {"hash": "#/lab/space-weather", "g": {"exp": "EXP-M6-indices", "steps": 3}} | **PASS** |
| f:F-M6-indices-2 | 用鍵盤改參數，區塊內的資料跟著變 | {"control": "select", "v0": "gannon-2024", "v1": "september-2017"} | **PASS** |
| f:F-M6-indices-3 | 區塊內看得到數值資料 | {"numbers": 59} | **PASS** |
| f:F-M6-ask | 在實驗頁問助教：有回答（非拒答、非錯誤） | {"q": "為什麼南向 Bz 容易引發磁暴？", "mode": "llm", "status": "answered", "text": "因為南向的磁力線和地球的磁力線方向相反，能發生「重聯」，讓能量進到地球內部。"} | **PASS** |
| f:F-M6-quiz | 出題：題目屬於這個模組 | {"tpl": "m6-bz"} | **PASS** |
| f:F-M6-answer | 作答後有批改回饋（答錯給提示或答對給解析） | {"done": "false", "attempt": "2", "tail": "，因為北向磁場與地球磁場同向會加強磁層C. 兩次的極光一樣強，因為速度和密度相同D. Bz 較偏南的那一次動壓比較大，所以磁層被壓得比較扁，極光才比較強還不對 動壓 P = m_p n v² 不含磁場，兩次動壓相同；差別來自磁重聯而不是壓縮。想想哪些量決定動壓（P = m_p n v²），哪些量決定能量能不能進入磁層。"} | **PASS** |
| f:F-M6-next | 進度分頁有下一步建議或紀錄 | {"prog": "建議下一步：Bz 方向與極光（這一題答錯過 1 次，還沒有訂正）練這題概念掌握度M1 光行時間0%（0/1 題答對）M2 Wien 位移律0%（0/1 題答對）M3 差動自轉週期0%（0/1 題答對）M4 Parker 螺旋角0%（0/1 "} | **PASS** |
| f:F-M6-indices-4 | 完成後回到課程（同一個模組）並記錄完成 | {"hash": "#/lab/courses", "kept": "M6"} | **PASS** |
| f:F-M6-aurora-1 | 進入實驗：頁面、步驟與實驗區塊都對應 | {"hash": "#/lab/aurora-ionosphere", "g": {"exp": "EXP-M6-aurora", "steps": 3}} | **PASS** |
| f:F-M6-aurora-2 | 用鍵盤改參數，區塊內的資料跟著變 | {"control": "range", "v0": "3", "v1": "9", "changed": true} | **PASS** |
| f:F-M6-aurora-3 | 區塊內看得到數值資料 | {"numbers": 35} | **PASS** |
| f:F-M6-aurora-4 | 完成後回到課程（同一個模組）並記錄完成 | {"hash": "#/lab/courses", "kept": "M6"} | **PASS** |
| f:F-M7-radio-1 | 進入實驗：頁面、步驟與實驗區塊都對應 | {"hash": "#/lab/aurora-ionosphere", "g": {"exp": "EXP-M7-radio", "steps": 3}} | **PASS** |
| f:F-M7-radio-2 | 用鍵盤改參數，區塊內的資料跟著變 | {"control": "range", "v0": "30", "v1": "36", "changed": true} | **PASS** |
| f:F-M7-radio-3 | 區塊內看得到數值資料 | {"numbers": 71} | **PASS** |
| f:F-M7-ask | 在實驗頁問助教：有回答（非拒答、非錯誤） | {"q": "電離層為什麼能反射無線電波？", "mode": "llm", "status": "answered", "text": "電離層裡有很多自由電子，這些電子能把無線電波擋住並反彈回去，就像鏡子反光一樣。\n白天太陽光讓大氣變得更密，所以能反射更高頻率的無線電波。\n這只是根據資料的假設說明，不是實際觀測到的畫面。"} | **PASS** |
| f:F-M7-quiz | 出題：題目屬於這個模組 | {"tpl": "m7-plasma"} | **PASS** |
| f:F-M7-answer | 作答後有批改回饋（答錯給提示或答對給解析） | {"done": "false", "attempt": "2", "tail": "M7獨立題目臨界頻率電離層 F2 層峰值電子密度 N_e = 2.0e+12 m⁻³。垂直向上發射的電波，頻率低於多少 MHz 會被反射回地面？（電漿頻率 f_p ≈ 8.98 √N_e Hz）你的答案送出還不對 數值超出容許誤差（2%）。比正確值小。臨界頻率就是峰值密度對應的電漿頻率。"} | **PASS** |
| f:F-M7-next | 進度分頁有下一步建議或紀錄 | {"prog": "建議下一步：臨界頻率（這一題答錯過 1 次，還沒有訂正）練這題概念掌握度M1 光行時間0%（0/1 題答對）M2 Wien 位移律0%（0/1 題答對）M3 差動自轉週期0%（0/1 題答對）M4 Parker 螺旋角0%（0/1 題答對）"} | **PASS** |
| f:F-M7-radio-4 | 完成後回到課程（同一個模組）並記錄完成 | {"hash": "#/lab/courses", "kept": "M7"} | **PASS** |
| f:F-M7-fountain-1 | 進入實驗：頁面、步驟與實驗區塊都對應 | {"hash": "#/lab/aurora-ionosphere", "g": {"exp": "EXP-M7-fountain", "steps": 3}} | **PASS** |
| f:F-M7-fountain-2 | 用鍵盤改參數，區塊內的資料跟著變 | {"control": "range", "v0": "0.7", "v1": "1", "changed": true} | **PASS** |
| f:F-M7-fountain-3 | 區塊內看得到數值資料 | {"numbers": 8} | **PASS** |
| f:F-M7-fountain-4 | 完成後回到課程（同一個模組）並記錄完成 | {"hash": "#/lab/courses", "kept": "M7"} | **PASS** |
| f:F-M8-impact-1 | 進入實驗：頁面、步驟與實驗區塊都對應 | {"hash": "#/lab/space-weather", "g": {"exp": "EXP-M8-impact", "steps": 3}} | **PASS** |
| f:F-M8-impact-2 | 改參數 | {"note": "這個實驗區塊沒有滑桿、下拉或按鈕（只有資料表或說明）"} | **SKIP** |
| f:F-M8-impact-3 | 區塊內看得到數值資料 | {"numbers": 32} | **PASS** |
| f:F-M8-ask | 在實驗頁問助教：有回答（非拒答、非錯誤） | {"q": "CME 從太陽到地球大約要多久？", "mode": "rules", "status": "answered", "text": "CME 前緣距離：87.8 R☉（0.41 AU），速度 641 km/s；地球在 211.6 R☉，依 DBM 還要約 44.8 小時才抵達。DBM 傳播時間（20 R☉→地球）：60.9 小時；到達速度 482 km/s；終點取事件起始"} | **PASS** |
| f:F-M8-quiz | 出題：題目屬於這個模組 | {"tpl": "m8-transit"} | **PASS** |
| f:F-M8-answer | 作答後有批改回饋（答錯給提示或答對給解析） | {"done": "false", "attempt": "2", "tail": "時間一個 CME 在 20 R☉ 處的速度是 1200 km/s。若它一路「不減速」，從 20 R☉ 到 1 AU 要幾小時？（1 AU = 1.496×10⁸ km，R☉ = 6.957×10⁵ km）你的答案送出還不對 數值超出容許誤差（2%）。比正確值小。等速運動：時間＝距離÷速度。距離要扣掉起點的 20 R☉。"} | **PASS** |
| f:F-M8-next | 進度分頁有下一步建議或紀錄 | {"prog": "建議下一步：CME 傳播時間（這一題答錯過 1 次，還沒有訂正）練這題概念掌握度M1 光行時間0%（0/1 題答對）M2 Wien 位移律0%（0/1 題答對）M3 差動自轉週期0%（0/1 題答對）M4 Parker 螺旋角0%（0/1 "} | **PASS** |
| f:F-M8-impact-4 | 完成後回到課程（同一個模組）並記錄完成 | {"hash": "#/lab/courses", "kept": "M8"} | **PASS** |
| f:F-narrow-1 | 窄螢幕課程頁：沒有水平捲動、「開始實驗」看得到 | {"sw": 390, "cw": 390, "startVisible": true} | **PASS** |
| f:F-narrow-2 | 窄螢幕實驗頁：沒有水平捲動 | {"sw": 390, "cw": 390} | **PASS** |
| course:M5-1 | 課程頁有「開始實驗」 | {"expId": "EXP-M5-pressure", "hash": "#/lab/courses"} | **PASS** |
| course:M5-2 | 進到對應實驗頁，課程步驟跟著過來 | {"hash": "#/lab/magnetosphere", "g0": {"exp": "EXP-M5-pressure", "step": "0", "steps": "3", "text": "課程實驗：太陽風動壓與日側磁層M5・第 1／3 步跳到實驗區塊先回課程（保留進度）任務：指出磁鞘與邊界順序。先預測：是否所有磁層形狀同比縮小？固定其他條件比較 P/P0=1、4記錄 R/R0；只對日側距離讀值上一步這一步做完了，下一步對照預期結果限制：壓平衡… | **PASS** |
| course:M5-4 | 重新整理後接續同一步與預測 | {"g1": {"step": "1", "pred": "我預測磁層會被壓縮"}} | **PASS** |
| course:M5-5 | 對照預期時帶出自己的預測 | {"exp": "預期：R/R0=4^(-1/6)≈0.794。 你的預測：「我預測磁層會被壓縮」——與畫面上看到的一樣嗎？"} | **PASS** |
| course:M5-6 | 完成後回到課程並記錄 | {"done": true} | **PASS** |
| course:M6-1 | 課程頁有「開始實驗」 | {"expId": "EXP-M6-indices", "hash": "#/lab/courses"} | **PASS** |
| course:M6-2 | 進到對應實驗頁，課程步驟跟著過來 | {"hash": "#/lab/space-weather", "g0": {"exp": "EXP-M6-indices", "step": "0", "steps": "3", "text": "課程實驗：磁暴指數判讀M6・第 1／3 步跳到實驗區塊先回課程（保留進度）任務：標出主相與恢復相，不從 Dst 推精確 AE。先預測：Kp 與 Dst 能一對一換算嗎？切換指數及時間尺度比較合成 Dst=0、−100、−30 nT辨識下降及回升上一步這一步做完… | **PASS** |
| course:M6-4 | 重新整理後接續同一步與預測 | {"g1": {"step": "1", "pred": "我預測磁層會被壓縮"}} | **PASS** |
| course:M6-5 | 對照預期時帶出自己的預測 | {"exp": "預期：合成 Dst 主相下降、恢復相回升。 你的預測：「我預測磁層會被壓縮」——與畫面上看到的一樣嗎？"} | **PASS** |
| course:M6-6 | 完成後回到課程並記錄 | {"done": true} | **PASS** |

