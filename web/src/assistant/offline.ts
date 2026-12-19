/**
 * 後端離線時的助教降級（Batch K；AGENTS §3.8：前端核心功能不得依賴後端）。
 *
 * 只用瀏覽器裡現成的東西回答：世界狀態快照（直接讀數，不重算模型）＋既有的本機教材檢索（education/tutor.ts）。
 * 沒有語言模型、沒有場景物理重算、不能出題批改——這些限制會明白寫在回覆裡，不假裝成完整回答。
 */
import { answer as searchMaterials } from '../spacelab/education/tutor';
import type { EduContent } from '../spacelab/education/content';
import { formatDistanceKm, type WorldSnapshot } from '../world/worldState';
import type { AskResponse, TutorFact, TutorPassage } from './tutorApi';

const STAGE: Readonly<Record<string, string>> = { flare: '閃焰與 CME 起始', transit: 'CME 行星際傳播中（尚未抵達地球）', arrival: 'CME 抵達地球附近', response: '磁層響應中', aurora: '粒子沉降與極光' };

export function offlineFacts(s: WorldSnapshot): TutorFact[] {
  const f: TutorFact[] = [];
  const add = (id: string, label: string, text: string, kind = 'state', kindLabel = '場景狀態'): void => void f.push({ id, label, text, kind, kindLabel, sourceId: 'scene' });
  add('S1', '模擬時間', `${s.utcIso ? `${s.utcIso.replace('T', ' ')} UTC` : `JD ${s.jdTdb.toFixed(4)}`}（${s.paused ? '已暫停' : `倍率 ${s.daysPerSecond} 日／秒`}；這是模擬時間，不是現在的真實時間）`);
  add('S2', '觀察對象', `${s.focusName}${s.page !== 'world' ? `；目前開啟「${s.page}」頁面` : ''}；${s.scaleMode === 'real' ? '真實比例' : '展示比例（大小與距離不同比例）'}`);
  if (s.focusSunDistanceKm !== null) add('B1', '與太陽的距離', `${s.focusName}此刻距太陽 ${formatDistanceKm(s.focusSunDistanceKm)}（星曆計算）`, 'model', '模型計算');
  if (s.focusParentDistanceKm !== null) add('B2', '與母天體的距離', `${s.focusName}此刻距母天體 ${formatDistanceKm(s.focusParentDistanceKm)}（星曆計算）`, 'model', '模型計算');
  if (s.event) {
    const e = s.event;
    add('E1', '日地事件', `教學事件 ${e.id}：CME 初速 ${e.params.v0KmS} km/s、太陽風 ${e.params.windKmS} km/s、抵達數密度 ${e.params.densityCm3} cm⁻³、IMF Bz ${e.params.bzNt} nT（假設值，不是觀測）`, 'assumption', '教學假設');
    add('E2', '事件時間位置', `t＝${e.tS.toFixed(1)} 動畫秒${e.clientStage ? `，階段：${STAGE[e.clientStage] ?? e.clientStage}` : ''}${e.playing ? '' : '（已暫停）'}`);
    if (e.clientStandoffRe !== null) add('E3', '磁層頂日下點距離', `畫面目前的模擬值約 ${e.clientStandoffRe.toFixed(1)} 地球半徑`, 'model', '模型計算');
  }
  if (s.comparison) add('C1', '對照實驗', `A「${s.comparison.a.label}」對 B「${s.comparison.b.label}」，只改了 ${s.comparison.changedKey}`, 'assumption', '教學假設');
  return f;
}

export function offlineAnswer(question: string, s: WorldSnapshot, edu: EduContent | null, reason: string): AskResponse {
  const facts = offlineFacts(s);
  const passages: TutorPassage[] = [];
  let caveat = '';
  if (edu) {
    const a = searchMaterials(question, edu, s.learningLevel);
    caveat = a.caveat;
    if (a.matched) for (const [i, b] of a.blocks.slice(0, 3).entries()) passages.push({ id: `L${i + 1}`, title: b.title, text: b.text, kind: b.kind, sourceIds: [...b.sourceIds] });
  }
  const lines = [`（離線模式：${reason}。以下只列出我在瀏覽器裡讀得到的場景狀態與本機教材，沒有經過語言模型，也沒有重算物理模型。）`];
  // 距離問題：離線時也先回答問的那件事（焦點到太陽／母體的星曆距離），而不是只列狀態
  const asksDistance = /多遠|多少公里|幾公里|距離/.test(question) && !/cme|前緣|磁層/i.test(question);
  let direct = false;
  if (asksDistance) {
    if (s.focusId === 'sun') lines.push('你現在觀察的就是太陽本身；請指定想問哪個天體到太陽的距離。');
    else if (/母(行星|體|星)/.test(question) && s.focusParentDistanceKm !== null) {
      lines.push(`${s.focusName}此刻（${s.utcIso.replace('T', ' ')} UTC，模擬時刻）距母天體 ${formatDistanceKm(s.focusParentDistanceKm)}（${s.focusParentDistanceKm.toExponential(3)} km；星曆計算的物理距離，與畫面縮放無關）。`);
      direct = true;
    } else if (s.focusSunDistanceKm !== null) {
      lines.push(`${s.focusName}此刻（${s.utcIso.replace('T', ' ')} UTC，模擬時刻）距太陽 ${formatDistanceKm(s.focusSunDistanceKm)}（${s.focusSunDistanceKm.toExponential(3)} km；星曆計算的物理距離，與畫面縮放無關）。離線模式只能回答目前觀察對象的距離。`);
      direct = true;
    } else lines.push('離線模式讀不到這個天體此刻的星曆距離，無法回答；我不會用猜的。');
  }
  lines.push(...facts.slice(0, 6).map((x) => `・${x.label}：${x.text}`));
  if (passages.length > 0) lines.push('本機教材中相關的段落：', ...passages.map((p) => `・${p.title}：${p.text}`));
  else lines.push('本機教材裡沒有找到與這個問題直接相關的段落；我不會憑印象補上答案。');
  return {
    reply: lines.join('\n'),
    status: direct || passages.length > 0 ? 'answered' : 'insufficient',
    mode: 'offline',
    model: { provider: 'offline', model: '' },
    facts,
    passages,
    usedIds: [...facts.slice(0, 6).map((x) => x.id), ...passages.map((p) => p.id)],
    suggestions: [],
    clarifyOptions: [],
    sceneStamp: { version: s.version, jdTdb: s.jdTdb, focusId: s.focusId, page: s.page, ...(s.event ? { eventId: s.event.id, eventTS: s.event.tS } : {}) },
    limits: ['離線模式不能出題、批改或做對照結果的模型重算；請啟動本機後端（server/scripts/run_local_ai.py）。', ...(caveat ? [caveat] : [])],
    latencyMs: 0,
  };
}
