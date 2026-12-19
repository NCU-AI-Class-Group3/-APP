/**
 * 離線課程助手（規則式檢索；不呼叫任何雲端或後端服務）。
 * 只從白名單教材（詞彙、公式、模組概念、迷思、實驗）檢索並原文引用；找不到就明說找不到，不生成推測內容。
 * 評估集（ai_eval_*.jsonl）完全不在前端，也未用於本檔的規則或資料。
 */
import type { ScienceLevel } from '../../science';
import type { EduContent, LearningLevel } from './content';
import { bindingFor, type PageId } from './registry';

export interface TutorBlock {
  readonly kind: 'term' | 'equation' | 'concept' | 'misconception' | 'experiment' | 'level';
  readonly title: string;
  readonly text: string;
  readonly level: ScienceLevel;
  readonly sourceIds: readonly string[];
  readonly moduleId: string;
}

export interface TutorAction {
  readonly label: string;
  readonly page: PageId;
  readonly anchor: string;
  readonly status: 'available' | 'partial' | 'unavailable';
}

export interface TutorAnswer {
  readonly matched: boolean;
  readonly blocks: readonly TutorBlock[];
  readonly actions: readonly TutorAction[];
  /** 不確定性／限制說明（一定顯示）。 */
  readonly caveat: string;
}

const UNSUPPORTED = /(預報|預測明天|即時|現在的?\s*kp|今天.*極光|會不會.*磁暴|下載|真實影像|衛星影像)/i;

/** 取出查詢的比對單位：ASCII 單字（≥2 字元）與中文雙字組。 */
export function tokens(q: string): string[] {
  const s = q.toLowerCase();
  const out = new Set<string>();
  for (const w of s.match(/[a-z0-9α-ωΑ-Ω]{2,}/g) ?? []) out.add(w);
  const han = s.replace(/[^一-鿿]/g, ' ');
  for (const seg of han.split(/\s+/)) for (let i = 0; i + 2 <= seg.length; i += 1) out.add(seg.slice(i, i + 2));
  return [...out];
}

function score(text: string, toks: readonly string[]): number {
  const t = text.toLowerCase();
  let n = 0;
  for (const k of toks) if (t.includes(k)) n += 1;
  return n;
}

export function answer(question: string, content: EduContent, level: LearningLevel): TutorAnswer {
  const q = question.trim();
  const toks = tokens(q);
  if (q === '' || toks.length === 0) {
    return { matched: false, blocks: [], actions: [], caveat: '請輸入與八個課程模組相關的問題（例如「什麼是損失錐？」「Parker 螺旋角怎麼算？」）。' };
  }
  const blocks: { b: TutorBlock; s: number }[] = [];
  const ql = q.toLowerCase();
  for (const t of content.glossary) {
    const exact = ql.includes(t.zh.toLowerCase()) || ql.includes(t.en.toLowerCase());
    const s = (exact ? 10 : 0) + score(`${t.zh} ${t.en} ${t.definition}`, toks);
    if (exact || s >= 3) blocks.push({ s, b: { kind: 'term', title: `${t.zh}（${t.en}）`, text: t.definition, level: t.science_level, sourceIds: t.source_ids, moduleId: t.module_id } });
  }
  for (const e of content.equations) {
    const hay = `${e.display} ${e.derivation} ${e.variables.map((v) => v.description).join(' ')} ${e.output.symbol}`;
    const s = score(hay, toks) + (/公式|怎麼算|計算|推導|等於/.test(q) ? 1 : 0);
    if (s >= 3) {
      const vars = e.variables.map((v) => `${v.symbol}：${v.description}（${v.unit}）`).join('；');
      blocks.push({ s, b: { kind: 'equation', title: `公式 ${e.display}`, text: `${e.derivation}　變數：${vars}。輸出 ${e.output.symbol}（${e.output.unit}）。假設：${e.assumptions.join('；')}`, level: e.science_level, sourceIds: e.source_ids, moduleId: e.module_id } });
    }
  }
  const actions: TutorAction[] = [];
  for (const m of content.modules) {
    for (const mis of m.misconceptions) {
      const s = score(`${mis.claim} ${mis.correction}`, toks);
      if (s >= 3) blocks.push({ s: s + 2, b: { kind: 'misconception', title: `常見迷思：「${mis.claim}」`, text: `更正：${mis.correction}`, level: m.science_level, sourceIds: m.source_ids, moduleId: m.id } });
    }
    m.core_concepts.forEach((c) => {
      const s = score(c, toks);
      if (s >= 3) blocks.push({ s, b: { kind: 'concept', title: `${m.id} ${m.title}`, text: c, level: m.science_level, sourceIds: m.source_ids, moduleId: m.id } });
    });
    const lv = m.levels.find((l) => l.level === level);
    if (lv && (ql.includes(m.title.toLowerCase()) || score(`${m.title} ${m.summary}`, toks) >= 3)) {
      blocks.push({ s: 4, b: { kind: 'level', title: `${m.id} ${m.title}（依目前學習層級）`, text: lv.text, level: m.science_level, sourceIds: m.source_ids, moduleId: m.id } });
    }
  }
  for (const x of content.experiments) {
    const s = score(`${x.title} ${x.steps.join(' ')} ${x.expected_result}`, toks);
    const wantsOp = /實驗|操作|怎麼做|示範|模擬|看看|打開|帶我/.test(q);
    if (s >= 3 || (wantsOp && s >= 2)) {
      const b = bindingFor(x.id);
      if (b) actions.push({ label: x.title, page: b.page, anchor: b.anchor, status: b.status });
      blocks.push({ s: s + (wantsOp ? 2 : 0), b: { kind: 'experiment', title: `實驗：${x.title}`, text: `步驟：${x.steps.join('→')}。預期：${x.expected_result}${b && b.gaps.length ? `　限制：${b.gaps.join('；')}` : ''}`, level: x.science_level, sourceIds: [], moduleId: x.module_id } });
    }
  }
  blocks.sort((a, b) => b.s - a.s);
  const top = blocks.slice(0, 5).map((x) => x.b);
  const unsupported = UNSUPPORTED.test(q);
  if (top.length === 0) {
    return {
      matched: false,
      blocks: [],
      actions: [],
      caveat: unsupported
        ? '本平台沒有即時資料與預報功能，無法回答目前或未來的太空天氣狀況；請查閱官方預報機構。可改問原理、公式或實驗操作。'
        : '在課程教材中找不到足夠相關的內容，因此不提供推測性的答案。可換個說法、使用課程詞彙，或到主畫面的「AI 助手」詢問一般天文問題（該助手需要後端服務）。',
    };
  }
  const uniqueActions = actions.filter((a, i) => actions.findIndex((o) => o.anchor === a.anchor) === i).slice(0, 3);
  return {
    matched: true,
    blocks: top,
    actions: uniqueActions,
    caveat: `${unsupported ? '注意：本平台沒有即時資料與預報功能，以下只是教材中的相關原理。' : ''}以上為教材內容的關鍵字檢索結果（離線、規則式），可能未完整回答你的問題；每段都標示科學層級與來源，「概念示意」與「近似模型」不等於觀測事實。`,
  };
}
