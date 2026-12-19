// 從本機參考影片（ESO 4K、NASA SDO／Coronal Loops）擷取固定時間點的畫面，僅供視覺比較（參考不入庫）。
// 影片以本機 http 服務（python -m http.server 8765，工作目錄＝參考資料夾）載入。
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const OUT = process.argv[2]; fs.mkdirSync(OUT, { recursive: true });
const items = [['ESO-4K/ESO-Sun-4K.mp4', 'eso'], ['NASA-SDO/NASA-SDO-Decade-4K.mp4', 'sdo'], ['NASA-Coronal-Loops/NASA-Coronal-Loops.mp4', 'loops']];
const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await (await b.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
for (const [f, tag] of items) {
  await page.setContent(`<body style="margin:0;background:#000"><video id=v muted style="width:1600px;height:900px;object-fit:contain" src="http://127.0.0.1:8765/${f}"></video></body>`);
  const dur = await page.evaluate(() => new Promise((res) => { const v = document.getElementById('v'); v.onloadedmetadata = () => res([v.duration, v.videoWidth, v.videoHeight]); v.onerror = () => res(null); setTimeout(() => res(null), 20000); }));
  console.log(tag, dur); if (!dur) continue;
  for (const k of [0.1, 0.3, 0.5, 0.7]) {
    await page.evaluate((t) => new Promise((res) => { const v = document.getElementById('v'); v.onseeked = () => res(); v.currentTime = t; }), dur[0] * k);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/${tag}-${Math.round(k * 100)}.jpg`, type: 'jpeg', quality: 88 });
  }
}
await b.close();
