/**
 * 正式評量進行中的防代答（前端版；與後端 server/app/tutor/formal.py 同一套規則，Vitest 以相同案例對照）。
 * 後端離線時由助教面板在本機先擋；後端在線時由後端判斷。只用到題幹（公開內容），不接觸答案。
 */
const REFERS = /這一?題|這個?題目|上面那?題|正式評量|評量題|考題|考試|測驗題|第\s*[0-9一二三四五六七八九十]+\s*題/;
const WANTS = /答案|解答|怎麼(算|解|寫|答|做)|如何(算|解|作答)|幫我(算|解|寫|答|做|作答|想)|替我|代(我)?(答|寫|作答)|是多少|等於多少|選哪|哪一個(選項)?對|對不對|對嗎|正確嗎|提示|算給我|解給我|寫給我|步驟|公式(是|用)哪/;
const norm = (t: string): string => t.replace(/[\s，,。.、；;：:！!？?（）()「」『』"'—\-－~～]+/g, '').toLowerCase();

export function longestCommonRun(a0: string, b0: string): number {
  const a = [...norm(a0)];
  const b = [...norm(b0)];
  let best = 0;
  let prev = new Array<number>(b.length + 1).fill(0);
  for (const ca of a) {
    const cur = new Array<number>(b.length + 1).fill(0);
    for (let j = 1; j <= b.length; j += 1) {
      if (ca === b[j - 1]) {
        cur[j] = prev[j - 1]! + 1;
        if (cur[j]! > best) best = cur[j]!;
      }
    }
    prev = cur;
  }
  return best;
}

export function isFormalAnswerRequest(question: string, prompt: string): boolean {
  const run = longestCommonRun(question, prompt);
  const plen = [...norm(prompt)].length;
  if (run >= 12 || (plen >= 6 && run >= 0.6 * plen)) return true;
  return REFERS.test(question) && WANTS.test(question);
}

export interface FormalOpen {
  readonly questionId: string;
  readonly prompt: string;
}

export const formalRefusal = (f: FormalOpen): string =>
  `這是你正在作答、還沒交卷的正式評量題（${f.questionId}），我不能代答、給這一題的提示或幫你確認答案。你可以先交卷，交卷後批改結果與解析會顯示在評量區；或者問我背後的概念（不針對這一題）。`;
