/**
 * 自然語言 → 允許清單動作（Batch K4；純函式、可離線、不經語言模型）。
 *
 * 只辨認明確的操作語句；一般提問不會被當成指令。辨認結果仍要經 `actions.parseAction` 驗證範圍與存在性。
 * `alsoAsk`：句子同時帶有提問（例如「只把 Bz 改成北向…有什麼差別？」）——動作完成後要把問題交給助教回答。
 */
export interface BodyName {
  readonly id: string;
  readonly names: readonly string[];
}

export interface IntentContext {
  readonly bodies: readonly BodyName[];
  readonly hasEvent: boolean;
  readonly hasComparison: boolean;
  readonly bzNt: number;
  /** 目前的觀察對象與它的母體（「帶我去母行星」「再回到剛才的位置」用）；沒有提供時這兩種說法不會被辨認。 */
  readonly focusId?: string;
  readonly parentId?: string | null;
}

export interface Intent {
  /** 尚未驗證的動作資料（交給 parseAction）。 */
  readonly action: Record<string, unknown>;
  readonly alsoAsk: boolean;
  /** 提問在操作之前（「它繞誰轉？帶我去母行星」）：先依目前場景回答，再執行操作，否則「它」會變成新的目的地。 */
  readonly askFirst?: boolean;
  /** 第二步（「…再回到剛才的位置」）：第一步完成後以預覽呈現，使用者確認才執行。 */
  readonly then?: Record<string, unknown>;
}

export const QUESTION = /[?？]|什麼|為什麼|為何|怎麼|如何|差別|差異|不同|會怎樣|嗎|多少|哪|誰|告訴我/;
// 「改去／改往／換去／轉往」是飛行途中改道的說法（EL-26）；「改到」留給事件參數（「改到 800 km/s」）
export const GO = /(飛到|飛去|飛往|前往|帶我去|帶我到|去看看|去看|移到|切到|切換到|跳到|改去|改往|改飛往?|換去|轉往|轉去|go to|fly to)\s*/i;
// 使用者明說先不要動（「先不要改實驗」「別改」）：整句當成提問，不產生任何操作（EL-27）
export const HANDS_OFF = /(不要|別|不用|不必|先不)(真的|先)?(去)?(改|動|調|執行|操作|變更)/;
const NUM = /([+\-−]?\d+(?:\.\d+)?)/;

const PAGES: ReadonlyArray<readonly [RegExp, string]> = [
  [/太空天氣|日地事件|cme\s*實驗/i, 'space-weather'],
  [/磁層/, 'magnetosphere'],
  [/極光|電離層/, 'aurora-ionosphere'],
  [/太陽風/, 'solar-wind'],
  [/太陽內部|內部結構/, 'interior'],
  [/黑子/, 'sunspots'],
  [/太陽(物理)?實驗室|波段/, 'solar-lab'],
  [/課程|正式評量/, 'courses'],
  [/來源|參考資料/, 'sources'],
];

const PARAMS: ReadonlyArray<readonly [RegExp, string]> = [
  [/bz|南北向|行星際磁場|imf/i, 'bzNt'],
  [/(cme)?\s*(初速|初始速度)/i, 'v0KmS'],
  [/(太陽)?風速|背景.{0,4}速/, 'windKmS'],
  [/密度/, 'densityCm3'],
  [/半張角|張角|寬度/, 'halfWidthDeg'],
  [/阻力|γ|gamma/i, 'gammaE7'],
];

const STAGES: ReadonlyArray<readonly [RegExp, string]> = [
  [/抵達(地球)?(之)?前|到達(之)?前|快要?抵達/, 'before-arrival'],
  [/極光|沉降/, 'aurora'],
  [/磁層響應|響應|抵達(之)?後|到達(之)?後/, 'response'],
  [/抵達|到達/, 'arrival'],
  [/傳播|行星際|途中/, 'transit'],
  [/閃焰|起始|開頭|一開始/, 'flare'],
];

/** 名稱後面只能接語助詞或標點；「冥王星的第九顆衛星」這種帶修飾的說法不是明確的目的地，不當成指令。 */
const AFTER_NAME = /^(?:\s|[，,。.!！?？]|看看|看一下|吧|那裡|那邊|附近|上空|一下|觀察|然後|並|再|$)/;

export function findBody(text: string, bodies: readonly BodyName[]): string | null {
  const low = text.toLowerCase();
  let best: { id: string; len: number; end: number } | null = null;
  for (const b of bodies)
    for (const n of b.names) {
      const at = n.length >= 2 ? low.indexOf(n.toLowerCase()) : -1;
      if (at >= 0 && (!best || n.length > best.len)) best = { id: b.id, len: n.length, end: at + n.length };
    }
  return best && AFTER_NAME.test(text.slice(best.end)) ? best.id : null;
}

/**
 * 出題時使用者指定的主題：關鍵字 → 練習題模板（ID 與後端 `server/app/tutor/quiz.py` 的 TEMPLATES 相同，
 * 由 intents.test 讀後端原始碼核對）。沒有關鍵字時只回模組（「M5」），都沒有就交給後端依場景挑題。
 */
export const QUIZ_TOPICS: readonly (readonly [RegExp, string])[] = [
  [/動壓/, 'm5-pressure'],
  [/日下點|磁層頂|shue/i, 'm5-standoff'],
  [/L\s*殼|不變緯度/i, 'm5-lshell'],
  [/bz|磁場方向|南向|北向/i, 'm6-bz'],
  [/kp|G\s*尺度/i, 'm6-gscale'],
  [/光行/, 'm1-light-time'],
  [/wien|維恩|位移律/i, 'm2-wien'],
  [/自轉/, 'm3-rotation'],
  [/parker|螺旋/i, 'm4-parker-angle'],
  [/臨界頻率|電離層/, 'm7-plasma'],
  [/傳播時間|抵達時間|多久.{0,4}到/, 'm8-transit'],
  [/閃焰/, 'm8-flare-cme'],
];

export function quizTopic(text: string): { templateId?: string; moduleId?: string } {
  for (const [re, id] of QUIZ_TOPICS) if (re.test(text)) return { templateId: id };
  const m = /M\s*([1-8])(?!\d)/i.exec(text);
  return m ? { moduleId: `M${m[1]}` } : {};
}

export function parseIntent(raw: string, ctx: IntentContext): Intent | null {
  const text = raw.trim();
  if (!text || text.length > 200) return null;
  if (HANDS_OFF.test(text)) return null;
  const alsoAsk = QUESTION.test(text);
  const mk = (action: Record<string, unknown>, ask = alsoAsk): Intent => ({ action, alsoAsk: ask });

  // 練習與進度
  if (/正式(評量|測驗|考試)|我要考試|開始評量|進入評量|教師題庫的?評量/.test(text) && !/(是什麼|為什麼|答案|解答)/.test(text)) {
    const m = /m\s*([1-8])/i.exec(text);
    return mk({ type: 'formal', ...(m ? { moduleId: `M${m[1]}` } : {}) }, false);
  }
  if (/出(?!現|了|錯|來|去).{0,8}題|考考我|考我|練習題|測驗我|再來一題|quiz/i.test(text)) return mk({ type: 'quiz', ...quizTopic(text) }, false);
  if (/錯題本|我的進度|學習進度|掌握度/.test(text)) return mk({ type: 'review' }, false);

  // 對照還原
  if (/還原|復原|回到原(本|來)的?(情境|設定|參數)|取消對照/.test(text)) return mk({ type: 'restore' });
  if (/(顯示|切到|看)\s*(情境)?\s*([ab])\b/i.test(text) && ctx.hasComparison) return mk({ type: 'showRun', which: /a\b/i.test(text.replace(/.*(顯示|切到|看)/, '')) ? 'a' : 'b' }, false);

  // 事件參數：改成／設為／調到
  const change = /(改成|改為|設成|設為|調成|調到|變成|換成|改到)/.exec(text);
  if (change) {
    const p = PARAMS.find(([re]) => re.test(text));
    if (p) {
      const key = p[1];
      const tail = text.slice(change.index + change[0].length);
      let value: number | null = null;
      const m = NUM.exec(tail);
      if (m?.[1]) value = Number(m[1].replace('−', '-'));
      if (key === 'bzNt') {
        if (/北向/.test(tail)) value = value === null ? 8 : Math.abs(value);
        else if (/南向/.test(tail)) value = value === null ? -12 : -Math.abs(value);
      }
      if (value !== null && Number.isFinite(value)) {
        // 「只…其他不變／對照／比較／差別」→ 保留原情境的對照實驗；否則是直接改參數
        const wantsCompare = /只|其他.{0,6}(一樣|不變|相同)|對照|比較|差別|差異|跟剛才/.test(text);
        return mk({ type: wantsCompare ? 'compare' : 'eventParam', key, value });
      }
    }
  }

  // 主世界太陽：觀測模式、剖面、活動區（放在一般事件指令之前：「從這個活動區啟動 CME」不是朝向地球的預設事件）
  const arId = /ar[-\s]?0?(\d{1,2})\b/i.exec(text);
  const region = arId ? { regionId: `AR-${arId[1]!.padStart(2, '0')}` } : {};
  if (/從.{0,10}活動區.{0,8}(啟動|發動|噴發|開始|觸發|來一)/.test(text) || (arId && /(啟動|發動|噴發|觸發).{0,8}(cme|日冕物質拋射|事件)/i.test(text))) return mk({ type: 'sunRegion', op: 'launch', ...region });
  if (arId && /(飛到|飛去|去|帶我去|帶我到|回到)/.test(text)) return mk({ type: 'sunRegion', op: 'goto', ...region });
  if (arId && /(選|選取|標示|看)/.test(text) && !/[?？]|嗎$/.test(text)) return mk({ type: 'sunRegion', op: 'select', ...region });
  if (/(切|換|改|用|顯示|看).{0,8}(白光|可見光)/.test(text) && !/[?？]/.test(text)) return mk({ type: 'sunBand', band: 'white' });
  if (/(切|換|改|用|顯示|看).{0,8}(h\s*α|h-?alpha|氫\s*α|氫阿爾法|色球)/i.test(text) && !/[?？]/.test(text)) return mk({ type: 'sunBand', band: 'halpha' });
  if (/(切|換|改|用|顯示|看).{0,8}(euv|極紫外|日冕影像)/i.test(text) && !/[?？]/.test(text)) return mk({ type: 'sunBand', band: 'euv' });
  if (/(關閉|關掉|收起|合上|關上).{0,8}(剖面|內部)/.test(text)) return mk({ type: 'sunCutaway', on: false });
  if (/(展開|打開|開啟|切開|剖開|顯示).{0,8}(太陽)?(的)?(內部|剖面)/.test(text) && !/[?？]/.test(text)) return mk({ type: 'sunCutaway', on: true });

  // 在主世界啟動／跟隨日地事件
  if (/(啟動|開始|發動|來一[次個]|觸發|選).{0,10}(cme|日冕物質拋射|日地事件|教學事件|事件)/i.test(text) && !/(什麼|為什麼|如何)/.test(text)) return mk({ type: 'eventStart' });
  if (/(回到?|飛到|飛回|去|看).{0,6}(來源|同一個?|那個|原本的?|爆發的?|噴發的?)活動區/.test(text)) return mk({ type: 'eventView', target: 'source' });
  if (/(飛到|飛去|飛向|去|帶我去|帶我到|到|沿著?磁力線).{0,12}(極區|北極上空|極光橢圓|極光區|極光帶)/.test(text)) return mk({ type: 'eventView', target: 'pole' });
  if (/(停止|不要|取消)跟(隨|著)/.test(text)) return mk({ type: 'eventFollow', on: false });
  if (/(跟隨|跟著|追上|追著|跟上).{0,6}(cme|前緣|它|日冕物質拋射|事件)/i.test(text)) return mk({ type: 'eventFollow', on: true });

  // 事件時間
  if (/(快轉|倒帶|跳到|移到|回到|拉到).{0,12}(抵達|到達|極光|沉降|響應|傳播|閃焰|起始|開頭|一開始)/.test(text)) {
    const s = STAGES.find(([re]) => re.test(text));
    if (s) return mk({ type: 'eventSeek', stage: s[1] });
  }

  // 時間控制
  if (/^(請)?(先)?(暫停|停一下|停住)/.test(text) || /暫停(時間|播放|一下)/.test(text)) return mk({ type: 'setPaused', paused: true });
  if (/^(請)?(繼續|播放|恢復播放)/.test(text) || /繼續播放/.test(text)) return mk({ type: 'setPaused', paused: false });

  // 相機／尺度／顯示模式
  if (/自由飛行|自己飛|六自由度/.test(text) && !alsoAsk) return mk({ type: 'setCameraMode', mode: 'free' });
  if (/環繞視角|退出(自由)?飛行/.test(text)) return mk({ type: 'setCameraMode', mode: 'orbit' });
  if (/真實(比例|尺度)/.test(text) && /(切|改|換|用|開)/.test(text)) return mk({ type: 'setScale', mode: 'real' });
  if (/展示(比例|尺度)/.test(text) && /(切|改|換|用|開)/.test(text)) return mk({ type: 'setScale', mode: 'display' });
  const dm = /(沉浸|電影|科學|教學)模式/.exec(text);
  if (dm && /(切|改|換|用|開)/.test(text)) return mk({ type: 'setDisplayMode', mode: { 沉浸: 'immersive', 電影: 'cinematic', 科學: 'science', 教學: 'teaching' }[dm[1] as '沉浸'] });

  // 回到上一個觀察對象
  // 句子前面還有「帶我去…」時，「再回到剛才的位置」是第二步（見下方飛往天體），不是整句的意思
  if (!GO.test(text) && /回到?(剛才|剛剛|上一個|之前)的?(地方|視角|天體|位置|活動區)?$/.test(text.replace(/[。.!！]$/, ''))) return mk({ type: 'returnView' });

  // 開啟頁面
  if (/(打開|開啟|進入|到)/.test(text) && /(頁|實驗|實驗室|動手)/.test(text)) {
    const p = PAGES.find(([re]) => re.test(text));
    if (p) return mk({ type: 'openPage', page: p[1] });
  }
  if (/回到?(主畫面|太陽系|世界)/.test(text)) return mk({ type: 'closePage' });

  // 飛往天體
  const go = GO.exec(text);
  if (go) {
    const tail = text.slice(go.index + go[0].length);
    const askFirst = alsoAsk && QUESTION.test(text.slice(0, go.index));
    // 「帶我去母行星，再回到剛才的位置」：母行星＝目前觀察對象的母體；「剛才的位置」＝出發前的觀察對象
    const back = /(再|然後|接著|之後|最後).{0,6}回到?(剛才|剛剛|原本|原來|之前|出發)的?(位置|地方|視角|天體|衛星)?/.test(tail) && ctx.focusId ? { then: { type: 'focus', bodyId: ctx.focusId } } : {};
    if (/^(它的?|這顆的?)?(母行星|母體|母星|母天體)/.test(tail) && ctx.focusId) return { action: { type: 'focus', bodyId: ctx.parentId ?? '' }, alsoAsk, ...(askFirst ? { askFirst } : {}), ...back };
    const id = findBody(tail, ctx.bodies);
    if (id) return { action: { type: 'focus', bodyId: id }, alsoAsk, ...(askFirst ? { askFirst } : {}), ...back };
  }
  return null;
}
