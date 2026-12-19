// 等待時限的慢速係數。E2E 在軟體渲染（SwiftShader）上執行，GitHub 的 2 vCPU runner 比開發機慢約 1.5–2 倍，
// 以開發機校準的 20–30 秒等待時限在那裡會逾時。E2E_TIME_SCALE 只放大「最多等多久」，
// 不改任何斷言的內容或門檻；本機預設為 1（時限不變）。CI 的設定值見 .github/workflows/ci.yml。
const raw = Number(process.env.E2E_TIME_SCALE ?? 1);
export const TIME_SCALE = Number.isFinite(raw) && raw >= 1 && raw <= 10 ? raw : 1;
export const ms = (n) => Math.round(n * TIME_SCALE);
