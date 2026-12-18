"""評量批改的純函式（Batch K2；不讀檔、不連網，可單元測試）。

批改原則：
- 計算題：解析「數值＋單位」，單位可換算時先換算到標準答案的單位，再以題庫的絕對容許誤差判定；
  缺單位、單位量綱不符、無法解析各自回報，不混為「答錯」。
- 簡答題：題庫的評分模式是人工評分規準（human_rubric）。這裡只做保守的自動判定：
  作答包含標準答案的關鍵字串 → correct；命中題庫列出的常見錯誤 → incorrect 並回饋錯誤觀念；
  其餘一律 needs_review（交由人工或自評），**不猜測**。
- 選項模式：選項＝標準答案＋題庫的常見錯誤，順序以題號決定（可重現）；只有完全相符才算對。
- 實作題、開放題：一律 needs_review，並回傳評分規準供自評。
"""

from __future__ import annotations

import hashlib
import math
import re
import unicodedata
from dataclasses import dataclass, field
from typing import Any, Literal

Result = Literal["correct", "incorrect", "needs_review", "unit_missing", "unit_mismatch", "unparseable"]

#: 單位 → (量綱, 換算到該量綱基準單位的係數)。只列題庫與太空物理教學常用的單位；常數為定義值或 IAU/CODATA 值。
_UNITS: dict[str, tuple[str, float]] = {
    "1": ("dimensionless", 1.0), "%": ("dimensionless", 0.01),
    "m": ("length", 1.0), "km": ("length", 1e3), "cm": ("length", 1e-2), "nm": ("length", 1e-9), "au": ("length", 1.495978707e11),  # IAU 2012 B2
    "s": ("time", 1.0), "min": ("time", 60.0), "h": ("time", 3600.0), "day": ("time", 86400.0), "yr": ("time", 31557600.0),  # 儒略年
    "m/s": ("speed", 1.0), "km/s": ("speed", 1e3),
    "deg": ("angle", math.pi / 180), "rad": ("angle", 1.0),
    "k": ("temperature", 1.0), "mk": ("temperature", 1e6),
    "hz": ("frequency", 1.0), "khz": ("frequency", 1e3), "mhz": ("frequency", 1e6), "ghz": ("frequency", 1e9),
    "t": ("magnetic", 1.0), "nt": ("magnetic", 1e-9), "g": ("magnetic", 1e-4),
    "j": ("energy", 1.0), "ev": ("energy", 1.602176634e-19), "kev": ("energy", 1.602176634e-16), "mev": ("energy", 1.602176634e-13),  # CODATA 2018（定義值）
    "w": ("power", 1.0), "w/m2": ("flux", 1.0), "pa": ("pressure", 1.0), "npa": ("pressure", 1e-9),
    "kg": ("mass", 1.0), "cm-3": ("density", 1e6), "m-3": ("density", 1.0),
}

_ALIASES: dict[str, str] = {
    "°": "deg", "度": "deg", "degree": "deg", "degrees": "deg", "弧度": "rad", "radian": "rad", "radians": "rad",
    "公里": "km", "公尺": "m", "米": "m", "奈米": "nm", "天文單位": "au", "秒": "s", "分鐘": "min", "小時": "h", "hr": "h", "hour": "h", "hours": "h",
    "天": "day", "日": "day", "d": "day", "days": "day", "年": "yr", "year": "yr", "years": "yr",
    "公里/秒": "km/s", "km/sec": "km/s", "kms-1": "km/s", "kms^-1": "km/s", "m/sec": "m/s", "ms-1": "m/s",
    "焦耳": "j", "joule": "j", "joules": "j", "電子伏特": "ev", "兆赫": "mhz", "千赫": "khz", "赫茲": "hz",
    "特斯拉": "t", "奈特斯拉": "nt", "高斯": "g", "gauss": "g", "w/m^2": "w/m2", "wm-2": "w/m2", "w/m²": "w/m2", "瓦/平方公尺": "w/m2",
    "percent": "%", "％": "%", "無單位": "1", "無因次": "1", "cm^-3": "cm-3", "/cm3": "cm-3", "m^-3": "m-3",
}

_NUMBER = re.compile(
    r"([-+]?(?:\d+(?:[.,]\d+)*|\.\d+))"  # 底數
    r"(?:\s*(?:[eE]\s*([-+]?\d+)|(?:[x×*]\s*10\s*(?:\^|\*\*)?\s*\(?([-+]?\d+)\)?)))?"  # 1e5、1×10^5、1x10-5
)


def normalize_unit(raw: str | None) -> str | None:
    """單位正規化：全形轉半形、去空白、同義詞對照。回傳 None 表示沒有寫單位。"""
    if raw is None:
        return None
    u = unicodedata.normalize("NFKC", raw).strip().strip(".。,，;；").replace(" ", "").replace("·", "")
    if not u:
        return None
    low = u.lower().replace("⁻", "-").replace("²", "2").replace("³", "3").replace("¹", "1")
    return _ALIASES.get(low, _ALIASES.get(u, low))


def parse_quantity(text: str) -> tuple[float, str | None] | None:
    """從作答文字取出第一個數值與緊接其後的單位；解析不到回傳 None。"""
    t = unicodedata.normalize("NFKC", text).replace("−", "-").strip()
    m = _NUMBER.search(t)
    if not m:
        return None
    base = m.group(1)
    # 1,234.5 的千分位逗號；單一逗號且沒有小數點時視為小數點（歐式寫法）
    if "," in base and "." in base:
        base = base.replace(",", "")
    elif base.count(",") == 1 and len(base.split(",")[1]) != 3:
        base = base.replace(",", ".")
    else:
        base = base.replace(",", "")
    try:
        value = float(base) * 10.0 ** int(m.group(2) or m.group(3) or 0)
    except (ValueError, OverflowError):
        return None
    if not math.isfinite(value):
        return None
    unit = normalize_unit(t[m.end():])
    return value, unit


def convert(value: float, unit: str, target: str) -> float | None:
    """同量綱單位換算；量綱不同或未知單位回傳 None。"""
    a, b = _UNITS.get(unit), _UNITS.get(target)
    if a is None or b is None or a[0] != b[0]:
        return None
    return value * a[1] / b[1]


@dataclass(frozen=True)
class Grade:
    result: Result
    score: float
    max_score: float
    feedback: str
    expected_unit: str | None = None
    rubric: list[str] = field(default_factory=list)


def _norm_text(s: str) -> str:
    return re.sub(r"[\s，。、,.;；:：!！?？()（）「」\"']", "", unicodedata.normalize("NFKC", s)).lower()


def grade_numeric(answer: str, key: dict[str, Any], max_score: float) -> Grade:
    expected_unit = normalize_unit(str(key.get("unit", "1"))) or "1"
    parsed = parse_quantity(answer)
    if parsed is None:
        return Grade("unparseable", 0, max_score, "讀不到數值。請以「數值 單位」作答，例如 47.0 deg 或 4.3e-12 J。", expected_unit)
    value, unit = parsed
    if unit is None:
        if expected_unit != "1":
            return Grade("unit_missing", 0, max_score, "缺少單位。物理量必須寫出單位。", expected_unit)
        unit = "1"
    converted = value if unit == expected_unit else convert(value, unit, expected_unit)
    if converted is None:
        return Grade("unit_mismatch", 0, max_score, f"單位「{unit}」與題目要求的量不相符（或不在可換算的單位表內）。", expected_unit)
    tol = float(key.get("absolute_tolerance", 0.0))
    ok = abs(converted - float(key["value"])) <= tol * (1 + 1e-9)
    return Grade("correct" if ok else "incorrect", max_score if ok else 0, max_score, "數值在容許誤差內。" if ok else "數值超出容許誤差；請檢查公式、代入值與單位換算。", expected_unit)


def choice_options(question: dict[str, Any]) -> list[str]:
    """選項＝標準答案＋常見錯誤（去重），順序由題號雜湊決定（同一題每次相同）。"""
    opts = [str(question["answer"])] + [str(e["answer"]) for e in question.get("common_errors", []) if e.get("answer")]
    uniq = list(dict.fromkeys(opts))
    return sorted(uniq, key=lambda o: hashlib.sha256(f"{question['id']}|{o}".encode()).hexdigest())


def grade(question: dict[str, Any], answer: str, *, as_choice: bool = False) -> Grade:
    grading = question.get("grading", {})
    max_score = float(grading.get("max_points", 1))
    rubric = [str(c.get("criterion", "")) for c in grading.get("criteria", [])]
    qtype = question.get("type")
    if not answer.strip():
        return Grade("unparseable", 0, max_score, "沒有作答內容。")
    if "numeric_answer" in question:
        return grade_numeric(answer, question["numeric_answer"], max_score)
    if qtype in ("practical", "open"):
        return Grade("needs_review", 0, max_score, "此題需要人工或自我評量：請對照評分規準。", rubric=rubric)
    got = _norm_text(answer)
    want = _norm_text(str(question["answer"]))
    for err in question.get("common_errors", []):
        bad = _norm_text(str(err.get("answer", "")))
        if bad and (got == bad or (not as_choice and bad in got and want not in got)):
            return Grade("incorrect", 0, max_score, str(err.get("feedback", "這是常見的錯誤觀念。")))
    if as_choice:
        return Grade("correct", max_score, max_score, "選擇正確。") if got == want else Grade("incorrect", 0, max_score, "選擇不正確。")
    if want and want in got:
        return Grade("correct", max_score, max_score, "作答包含標準答案的關鍵內容（自動判定；推理部分仍以評分規準為準）。", rubric=rubric)
    return Grade("needs_review", 0, max_score, "無法自動判定簡答內容：請對照評分規準自我檢核，或交由教師評分。", rubric=rubric)
