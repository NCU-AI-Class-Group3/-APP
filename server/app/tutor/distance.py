"""距離問題的解析與確定性回答（E–L 17:00 輪；修正「它現在離太陽多遠」答成太陽百科）。

一個距離問題有兩端：**被詢問的天體**（主體）與**參考端**。句子裡點名的天體不一定是主體——
「它現在離太陽多遠」點名的太陽是參考端，主體是「它」。解析優先序：

1. 句中明講的主體（「火星離太陽多遠」→ 火星；介系詞後面的天體是參考端）。
2. 代名詞或省略主詞 → 目前的觀察對象：手動選取（selectedId）與相機跟隨的焦點（focusId）相同就用它；
   兩者不同時，用最近一輪對話談的那一個；仍分不出來就請使用者確認，不猜。
3. 「那跟太陽的距離呢」這類追問 → 最近一輪對話的主體。

參考端預設是太陽；問「母行星」時是主體的母體。距離一律是**兩個天體中心之間的物理距離**，
由快照帶來的模擬時刻星曆位置（日心 ICRF，km）在後端相減求得；與相機距離、畫面縮放、展示尺度無關。
回答是確定性組句，不經語言模型改寫。
"""

from __future__ import annotations

import math
import re
from dataclasses import dataclass, field

from app.tutor import physics as ph
from app.tutor.scene import Fact, SceneSnapshot, alias_index, bodies_in, body_name, catalog

#: 問的是「距離是多少」（要有疑問量詞；「離太陽越遠越冷嗎」這類概念題不算）
DIST_Q = re.compile(r"多遠|多少公里|幾公里|幾萬公里|幾\s*(au|天文單位)|多少\s*(au|天文單位|km)|距離.{0,10}(多少|幾|多遠|有多|呢|嗎)|(距離|相距)[？?]?$|相距多|離.{0,14}(多近|幾光)", re.IGNORECASE)
#: 相機到表面的高度（畫面上的量，不是天體之間的物理距離）
CAMERA_Q = re.compile(r"我.{0,6}(離|距).{0,10}(多遠|多高|多近|幾公里|多少)|(離|距).{0,8}表面.{0,6}(多高|多遠|幾|多少)|(我|相機|鏡頭).{0,8}(高度|多高)|飛得?多高")
#: 縮放／尺度會不會改變距離
VIEW_Q = re.compile(r"(拉遠|拉近|縮放|放大|縮小|推近|推遠|展示(比例|尺度)|真實(比例|尺度)|換(顯示)?尺度|切換?尺度|鏡頭).{0,24}(改變|影響|變|一樣|不同|有差)")
PARENT_REF = re.compile(r"母(行星|體|星|天體)|它的行星|主星")
FOLLOW_UP = re.compile(r"^那|呢[？?。\s]*$")
PRONOUN = re.compile(r"它|牠|祂|這顆|這個天體|這個星球|這裡|這個衛星|這顆星")
#: 這些是事件或公式題，不走天體距離
NOT_BODY = re.compile(r"cme|前緣|日冕物質|磁層頂|弓形震波|太陽風|極光|光.{0,4}(要|需要|走)多久|螺旋", re.IGNORECASE)
#: 「日地距離」「地月距離」這類合稱：展開成明確的主體與參考端
PAIR_TERMS = ((re.compile(r"日地|地日|太陽和地球|太陽與地球|太陽跟地球"), "地球離太陽的"), (re.compile(r"地月|月地"), "月球離地球的"), (re.compile(r"日月"), "月球離太陽的"))
PREP = r"(?:離|距離|距|跟|和|與|到|離開|相對於)\s*"


@dataclass
class DistanceAsk:
    kind: str  # distance | camera | view
    subject: str | None = None
    references: list[str] = field(default_factory=list)
    #: 需要使用者確認主體時的候選
    clarify: list[str] = field(default_factory=list)
    clarify_reason: str = ""


def _names(body_id: str) -> list[str]:
    return [a for a, b in alias_index() if b == body_id]


def _is_reference(q: str, body_id: str) -> bool:
    """天體名稱前面是介系詞（離太陽、跟木星…）→ 它是參考端，不是主體。"""
    low = q.lower()
    return any(re.search(PREP + re.escape(n), low) for n in _names(body_id))


def current_subject(s: SceneSnapshot, last_subject: str | None) -> tuple[str | None, list[str]]:
    """目前的觀察對象；回傳 (天體, 需要澄清時的候選)。"""
    if s.selected_id and s.selected_id != s.focus_id and s.selected_id in catalog():
        if last_subject in (s.selected_id, s.focus_id):
            return last_subject, []
        return None, [s.focus_id, s.selected_id]
    return s.focus_id, []


ACTION_CLAUSE = re.compile(r"^(請|再|然後|接著|並|先)*\s*(帶我|飛到|飛去|飛往|前往|回到?|去看|切到|切換|跳到|移到|打開|開啟|進入|暫停|繼續|跟隨|跟著)")


def expand_pairs(q: str) -> str:
    """「物理日地距離」→「物理地球離太陽的距離」；只在合稱後面緊接「距離／相距／有多遠」時展開。"""
    for pat, rep in PAIR_TERMS:
        q = re.sub(rf"(?:{pat.pattern})(?:之間)?(?:的)?(?=距離|相距|有?多遠|間距)", rep, q)
    return q


def clauses(q: str) -> list[str]:
    """把一句話拆成子句；「帶我去母行星，再回到剛才的位置」這類操作子句不是提問，另由前端的允許清單處理。"""
    q = expand_pairs(q)
    out: list[str] = []
    for part in re.split(r"[？?。！!；;\n]+", q):
        keep = [c.strip() for c in re.split(r"[，,]", part) if c.strip() and not ACTION_CLAUSE.search(c.strip())]
        if keep:
            out.append("，".join(keep))
    return out


def is_follow_up(clause: str) -> bool:
    c = clause.strip()
    return len(c) <= 14 and bool(re.search(r"^那.*呢$|^那(它|這顆|這個)?$|呢$", c))


def distance_clause(q: str, prev_question: str | None) -> str | None:
    """問題中問距離的那個子句；沒有回傳 None。"""
    prev_is_distance = bool(prev_question and any(DIST_Q.search(c) and not NOT_BODY.search(c) for c in clauses(prev_question)))
    for c in clauses(q):
        if NOT_BODY.search(c):
            continue
        if DIST_Q.search(c) or CAMERA_Q.search(c) or VIEW_Q.search(c):
            return c
        if prev_is_distance and is_follow_up(c):
            return c
    return None


def parse(q: str, s: SceneSnapshot, last_subject: str | None, prev_question: str | None) -> DistanceAsk:
    # 「換了尺度，距離有改變嗎」也含「距離…嗎」：問的是會不會變；view 的回答同樣附上數值
    if VIEW_Q.search(q) and (re.search(r"改變|影響|不同|一樣|有差|變(大|小|了|遠|近|長|短)|會變", q) or not DIST_Q.search(q.replace("拉遠", "").replace("推遠", ""))):
        kind = "view"
    elif CAMERA_Q.search(q):
        kind = "camera"
    else:
        kind = "distance"
    named = [b for b in bodies_in(q) if b in catalog()]
    cur, cands = current_subject(s, last_subject)
    refs: list[str] = []
    subject: str | None = None
    explicit = [b for b in named if not _is_reference(q, b)]
    marked = [b for b in named if _is_reference(q, b)]
    has_pronoun = bool(PRONOUN.search(q))
    follow = is_follow_up(q) and not DIST_Q.search(q)
    if has_pronoun or kind == "camera":
        subject, refs = cur, named
    elif explicit:
        subject, refs = explicit[0], [*explicit[1:], *marked]
    elif marked:
        # 只點名了參考端（「那跟太陽的距離呢」「現在離月球多遠」）：主體是最近談的或正在看的
        subject = last_subject if follow and last_subject and last_subject not in marked else cur
        refs = marked
    else:
        subject = cur
    if follow and not refs and prev_question:
        # 追問沿用上一題的參考端
        refs = [b for b in bodies_in(prev_question) if b in catalog() and b != subject and _is_reference(prev_question, b)]
        if PARENT_REF.search(prev_question) and not refs:
            q = q + "母行星"
    if subject is None and cands and not (explicit or (marked and follow and last_subject)):
        return DistanceAsk(kind, clarify=cands, clarify_reason="selected-vs-focus")
    if subject is None:
        return DistanceAsk(kind, clarify=cands or [s.focus_id], clarify_reason="unknown")
    if PARENT_REF.search(q):
        parent = (catalog().get(subject) or {}).get("parentId")
        refs = [parent] if parent else []
        if not parent:
            return DistanceAsk(kind, subject=subject, references=[], clarify_reason="no-parent")
    refs = [r for r in dict.fromkeys(refs) if r != subject]
    if not refs and kind != "camera":
        if subject == "sun":
            return DistanceAsk(kind, subject="sun", clarify_reason="subject-is-reference")
        parent = (catalog().get(subject) or {}).get("parentId")
        refs = [parent, "sun"] if parent and parent != "sun" else ["sun"]
    return DistanceAsk(kind, subject=subject, references=refs[:2])


def _pos(s: SceneSnapshot, body_id: str) -> tuple[float, float, float] | None:
    if body_id == "sun":
        return s.positions_km.get("sun", (0.0, 0.0, 0.0))
    return s.positions_km.get(body_id)


def pair_distance_km(s: SceneSnapshot, a: str, b: str) -> float | None:
    """兩個天體中心的距離（km）；優先用快照的星曆位置相減，其次用焦點距離欄位。"""
    pa, pb = _pos(s, a), _pos(s, b)
    if pa is not None and pb is not None and (a in s.positions_km or b in s.positions_km):
        d = math.dist(pa, pb)
        return d if math.isfinite(d) and d > 0 else None
    for x, y in ((a, b), (b, a)):
        if x == s.focus_id:
            if y == "sun" and s.focus_sun_distance_km:
                return s.focus_sun_distance_km
            if y == (catalog().get(x) or {}).get("parentId") and s.focus_parent_distance_km:
                return s.focus_parent_distance_km
    return None


def orbit_bounds_km(body_id: str, ref_id: str) -> tuple[float, float] | None:
    """目錄軌道要素給出的近、遠點距離（km）；只在參考端就是軌道中心時可用。用來檢查前端送來的位置是否合理。"""
    b = catalog().get(body_id) or {}
    el = b.get("elements") or {}
    if b.get("parentId") != ref_id or not isinstance(el.get("semiMajorAxisKm"), (int, float)) or not isinstance(el.get("eccentricity"), (int, float)):
        return None
    a, e = float(el["semiMajorAxisKm"]), float(el["eccentricity"])
    if a <= 0 or not 0 <= e < 1:
        return None
    return a * (1 - e), a * (1 + e)


def fmt_km(km: float) -> str:
    if km >= 1e6:
        exp = int(math.floor(math.log10(km)))
        sup = str(exp).translate(str.maketrans("0123456789", "⁰¹²³⁴⁵⁶⁷⁸⁹"))
        return f"{km / 10**exp:.3f}×10{sup} km"
    if km >= 100:
        return f"{km:,.0f} km"
    return f"{km:.1f} km"


def fmt_light(km: float) -> str:
    sec = km / ph.C_KM_S
    return f"{sec / 3600:.2f} 小時" if sec >= 5400 else f"{sec / 60:.1f} 分鐘" if sec >= 90 else f"{sec:.2f} 秒"


def when(s: SceneSnapshot) -> str:
    return (f"{s.utc_iso.replace('T', ' ')} UTC" if s.utc_iso else f"JD {s.jd_tdb:.4f} TDB") + "（模擬時刻）"


def distance_fact(s: SceneSnapshot, subject: str, ref: str, fid: str) -> Fact | None:
    km = pair_distance_km(s, subject, ref)
    if km is None:
        return None
    sn, rn = body_name(subject), body_name(ref)
    bounds = orbit_bounds_km(subject, ref)
    if bounds is not None and not (bounds[0] * 0.9 <= km <= bounds[1] * 1.1):
        return Fact(fid, f"{sn}到{rn}的距離", f"場景送來的位置算出 {fmt_km(km)}，超出目錄軌道要素的範圍（{fmt_km(bounds[0])}–{fmt_km(bounds[1])}），這個讀值不可靠，不採用", "limit")
    au = km / ph.AU_KM
    au_text = f"{au:.4f} AU（{fmt_km(km)}）" if au >= 0.01 else fmt_km(km) + (f"（{au:.5f} AU）" if au >= 0.0005 else "")
    return Fact(fid, f"{sn}此刻到{rn}的距離", f"{au_text}；光行時 {fmt_light(km)}", "state", "ephemeris", au if au >= 0.01 else km, "AU" if au >= 0.01 else "km")


def precision_note(subject: str) -> str:
    b = catalog().get(subject) or {}
    if b.get("precisionNote"):
        return f"{body_name(subject)}的位置是近似：{b['precisionNote']}"
    return "行星位置來自前端的解析星曆（astronomy-engine，VSOP87 截斷級數），與 JPL 星曆相比誤差遠小於此處顯示的位數；不含光行時修正"


SCALE_NOTE = "這是兩個天體中心之間的物理距離，由模擬時刻的星曆決定；拉遠拉近畫面、切換展示或真實比例、相機飛到哪裡，都不會改變這個數字"
