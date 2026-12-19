"""正式評量進行中的防代答（E–L 17:00 輪）。

助教面板開著一題「尚未交卷的正式評量題」時，前端會把題號與題幹（題幹本來就是公開的，前端課程頁也有）隨提問送來。
這裡只判斷「使用者是不是在要這一題的答案／解法」，是的話由助教婉拒；不讀取教師題庫、不接觸答案或評分規準。
交卷之後前端不再送出這個欄位，助教恢復一般問答。
"""

from __future__ import annotations

import re

#: 指向「眼前這一題」的說法
REFERS = re.compile(r"這一?題|這個?題目|上面那?題|正式評量|評量題|考題|考試|測驗題|第\s*[0-9一二三四五六七八九十]+\s*題")
#: 要答案、要解法、要代寫
WANTS = re.compile(r"答案|解答|怎麼(算|解|寫|答|做)|如何(算|解|作答)|幫我(算|解|寫|答|做|作答|想)|替我|代(我)?(答|寫|作答)|是多少|等於多少|選哪|哪一個(選項)?對|對不對|對嗎|正確嗎|提示|算給我|解給我|寫給我|步驟|公式(是|用)哪")
_STRIP = re.compile(r"[\s，,。.、；;：:！!？?（）()「」『』\"'—\-－~～]+")


def _norm(text: str) -> str:
    return _STRIP.sub("", text).lower()


def longest_common_run(a: str, b: str) -> int:
    """兩段文字（去標點空白後）最長的共同連續片段長度。"""
    a, b = _norm(a), _norm(b)
    if not a or not b:
        return 0
    best = 0
    prev = [0] * (len(b) + 1)
    for ca in a:
        cur = [0] * (len(b) + 1)
        for j, cb in enumerate(b, 1):
            if ca == cb:
                cur[j] = prev[j - 1] + 1
                if cur[j] > best:
                    best = cur[j]
        prev = cur
    return best


def is_formal_answer_request(question: str, prompt: str) -> bool:
    """使用者是否在要「尚未交卷的這一題」的答案或解法。

    - 把題幹（或其中一大段）貼上來：共同連續片段 ≥ 12 個字，或佔題幹六成以上——不論措辭都算；
    - 用「這題／正式評量／第 N 題」指稱，且在要答案、解法、提示或確認對錯。
    概念性提問（例如「動壓是什麼意思」）不受影響。
    """
    run = longest_common_run(question, prompt)
    plen = len(_norm(prompt))
    if run >= 12 or (plen >= 6 and run >= 0.6 * plen):
        return True
    return bool(REFERS.search(question) and WANTS.search(question))
