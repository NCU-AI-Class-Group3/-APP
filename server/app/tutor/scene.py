"""場景快照（前端世界狀態的精簡欄位）與「可引用事實」的建立（Batch K1）。

原則：
- 前端只送參數與狀態；凡是後端能重算的模型值（DBM、Shue、動壓）一律由後端重算並以重算值為準，
  與前端讀值不一致時在事實中註明。
- 每一則事實都有種類：state（目前狀態）、model（模型輸出）、assumption（使用者假設值）、
  catalog（目錄值）、concept（概念示意）、limit（限制）。助手不得把 assumption／concept 說成觀測。
- 助手讀到的是狀態，不是畫面像素。
"""

from __future__ import annotations

import json
import math
import re
from dataclasses import dataclass
from functools import cache
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

from app.tutor import physics as ph

FactKind = Literal["state", "model", "assumption", "catalog", "concept", "limit"]
KIND_LABEL: dict[str, str] = {
    "state": "目前狀態", "model": "模型輸出", "assumption": "假設值", "catalog": "目錄資料", "concept": "概念示意", "limit": "限制",
}


class _Model(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="ignore")


class EventParams(_Model):
    v0_km_s: float = Field(ge=200, le=3500)
    wind_km_s: float = Field(ge=200, le=900)
    gamma_e7: float = Field(alias="gammaE7", ge=0.05, le=5)
    half_width_deg: float = Field(ge=5, le=90)
    density_cm3: float = Field(alias="densityCm3", ge=1, le=100)
    bz_nt: float = Field(ge=-40, le=40)


class EventSnapshot(_Model):
    id: str = Field(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_.:-]+$")
    #: 事件時間軸上的動畫秒（0–70）
    t_s: float = Field(alias="tS", ge=0, le=ph.EVENT_DURATION_S)
    playing: bool = False
    params: EventParams
    #: 事件起點對應的世界時間（JD TDB）
    start_jd_tdb: float | None = Field(default=None, ge=2.0e6, le=3.0e6)
    #: 傳播終點的日地距離（R☉）：取樣政策為「事件起始時刻的星曆距離，事件期間固定」（事件契約 v2）
    earth_distance_rsun: float | None = Field(default=None, ge=150, le=300)
    #: 前端讀值（只用來比對是否同步，不作為答案依據）
    client_standoff_re: float | None = Field(default=None, alias="clientStandoffRe", ge=1, le=40)
    client_stage: str | None = Field(default=None, max_length=16)
    synced: bool | None = None
    #: 來源活動區（主世界太陽上的持續 ID）與噴發方向離日地連線的角度；`hits_earth`＝這個角度是否小於半張角（前端幾何，直線徑向傳播）
    source_region_id: str | None = Field(default=None, max_length=16, pattern=r"^AR-[0-9]{2}$")
    earth_angle_deg: float | None = Field(default=None, ge=0, le=180)
    hits_earth: bool = True


class SunProbe(_Model):
    r_over_r: float = Field(alias="rOverR", ge=0, le=1)
    zone: Literal["core", "radiative", "convective"]
    temperature_k: float = Field(alias="temperatureK", ge=1e3, le=3e7)
    density_g_cm3: float = Field(alias="densityGCm3", ge=0, le=300)


class SunRegion(_Model):
    id: str = Field(max_length=16, pattern=r"^AR-[0-9]{2}$")
    latitude_deg: float = Field(ge=-90, le=90)
    longitude_deg: float = Field(ge=-360, le=360)
    earth_angle_deg: float = Field(ge=0, le=180)
    visible_from_earth: bool = True
    hits_earth: bool = False


class SunObservation(_Model):
    """主世界太陽的觀測狀態（前端送來）：剖面、探針讀值（前端以 Model S 內插）、選取的活動區。"""

    cutaway: bool = False
    probe: SunProbe | None = None
    region: SunRegion | None = None


class ComparisonRun(_Model):
    label: str = Field(max_length=24)
    params: EventParams


class Comparison(_Model):
    changed_key: str = Field(max_length=24)
    a: ComparisonRun
    b: ComparisonRun
    t_s: float = Field(alias="tS", ge=0, le=ph.EVENT_DURATION_S)
    #: 目前畫面套用的是哪一組（a／b）；題目與回答據此標示，不改變 A、B 的身分
    active: Literal["a", "b"] | None = None
    a_event_id: str | None = Field(default=None, max_length=64, pattern=r"^[A-Za-z0-9_.:-]+$")
    b_event_id: str | None = Field(default=None, max_length=64, pattern=r"^[A-Za-z0-9_.:-]+$")


class CameraSnapshot(_Model):
    mode: Literal["orbit", "free"] = "orbit"
    altitude_km: float | None = Field(default=None, ge=0, le=1e13)
    nearest_id: str | None = Field(default=None, max_length=32)
    roll_deg: float | None = Field(default=None, ge=-360, le=360)


class SceneSnapshot(_Model):
    version: int = Field(ge=0, le=2**53)
    page: str = Field(default="world", max_length=32, pattern=r"^[a-z-]+$")
    mode: str | None = Field(default=None, max_length=16)
    jd_tdb: float = Field(ge=2.0e6, le=3.0e6)
    utc_iso: str | None = Field(default=None, max_length=40)
    days_per_second: float | None = Field(default=None, ge=-4000, le=4000)
    paused: bool = False
    focus_id: str = Field(max_length=32, pattern=r"^[a-z0-9-]+$")
    selected_id: str | None = Field(default=None, max_length=32, pattern=r"^[a-z0-9-]+$")
    previous_focus_ids: list[str] = Field(default_factory=list, max_length=6)
    scale_mode: Literal["real", "display"] | None = None
    #: 目前焦點到太陽、到母體的距離（km；前端以星曆計算；後端視為 state）
    focus_sun_distance_km: float | None = Field(default=None, ge=0, le=1e11)
    focus_parent_distance_km: float | None = Field(default=None, ge=0, le=1e11)
    #: 日心 ICRF 位置（km）：焦點、選取、最近觀察過與問題提到的天體在模擬時刻的星曆位置；後端用來算任意兩者的距離
    positions_km: dict[str, tuple[float, float, float]] = Field(default_factory=dict, max_length=24)
    camera: CameraSnapshot | None = None
    event: EventSnapshot | None = None
    comparison: Comparison | None = None
    layers: list[str] = Field(default_factory=list, max_length=24)
    sun_band: str | None = Field(default=None, max_length=16)
    sun: SunObservation | None = None
    learning_level: Literal["basic", "advanced", "derivation"] = "basic"
    module_id: str | None = Field(default=None, pattern=r"^M[1-8]$")
    experiment_id: str | None = Field(default=None, max_length=32)


@dataclass(frozen=True)
class Fact:
    id: str
    label: str
    text: str
    kind: FactKind
    source_id: str | None = None
    value: float | None = None
    unit: str | None = None

    def line(self) -> str:
        return f"[{self.id}｜{KIND_LABEL[self.kind]}] {self.label}：{self.text}"


# ---- 目錄 --------------------------------------------------------------------------

_SHARED = Path(__file__).resolve().parents[3] / "shared" / "catalog"


@cache
def catalog() -> dict[str, dict]:
    out: dict[str, dict] = {}
    for name in ("bodyCatalog.json", "worldBodies.json"):
        try:
            data = json.loads((_SHARED / name).read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        for b in data.get("bodies", []):
            if isinstance(b, dict) and isinstance(b.get("id"), str):
                out[b["id"]] = b
    return out


def body_name(body_id: str) -> str:
    b = catalog().get(body_id)
    name = (b or {}).get("name") or {}
    return str(name.get("zhTW") or name.get("zh_tw") or name.get("en") or body_id)


@cache
def alias_index() -> list[tuple[str, str]]:
    """(別名小寫, id)，長的優先；供問題中的天體指認。"""
    pairs: set[tuple[str, str]] = set()
    for bid, b in catalog().items():
        name = b.get("name") or {}
        zh = str(name.get("zhTW") or "")
        for alias in [bid, name.get("en"), zh, *(b.get("aliases") or [])]:
            if isinstance(alias, str) and len(alias) >= 2:
                pairs.add((alias.lower(), bid))
        # 「福波斯（火衛一）」→ 兩個名字都可指認
        for part in zh.replace("）", "").split("（"):
            if len(part) >= 2:
                pairs.add((part.lower(), bid))
    return sorted(pairs, key=lambda p: -len(p[0]))


def bodies_in(text: str) -> list[str]:
    low = text.lower()
    found: list[tuple[int, str]] = []
    taken: list[tuple[int, int]] = []
    for alias, bid in alias_index():
        if alias.isascii() and len(alias) < 3:
            # 兩個字母的英文名（Io）：只在獨立成詞時指認，避免命中其他單字
            m = re.search(rf"(?<![a-z0-9]){re.escape(alias)}(?![a-z0-9])", low)
            i = m.start() if m else -1
        else:
            i = low.find(alias)
        if i < 0 or any(a <= i < b for a, b in taken):
            continue
        taken.append((i, i + len(alias)))
        if bid not in [f[1] for f in found]:
            found.append((i, bid))
    return [bid for _, bid in sorted(found)]


# ---- 事件模型重算 ------------------------------------------------------------------


@dataclass(frozen=True)
class EventModel:
    stage: str
    stage_label: str
    transit_h: float
    arrival_speed_km_s: float
    front_rsun: float | None
    front_speed_km_s: float | None
    front_is_model: bool
    hours_to_arrival: float | None
    quiet_standoff_re: float
    storm_standoff_re: float
    quiet_dp_npa: float
    storm_dp_npa: float
    arrived: bool
    earth_rsun: float
    #: 20 R☉ 以內的示意段對應的物理時間（小時；以初速等速通過，僅供時間對應）
    launch_h: float = 0.0
    #: 事件起點至今的物理經過時間（小時）
    elapsed_h: float = 0.0
    #: True＝終點用的是快照提供的星曆日地距離；False＝沒有提供，退回 1 AU
    earth_from_ephemeris: bool = False

    @property
    def standoff_now_re(self) -> float:
        return self.storm_standoff_re if self.stage in ("response", "aurora") else self.quiet_standoff_re


STAGE_LABEL = {"flare": "太陽活動（閃焰與 CME 起始）", "transit": "CME 在行星際空間傳播", "arrival": "抵達地球附近", "response": "磁層響應", "aurora": "粒子沉降與極光"}


def stage_at(t_s: float) -> str:
    t1 = ph.EVENT_LAUNCH_S
    t2 = t1 + ph.EVENT_TRANSIT_S
    if t_s < t1:
        return "flare"
    if t_s < t2:
        return "transit"
    if t_s < t2 + 9:
        return "arrival"
    if t_s < t2 + 22:
        return "response"
    return "aurora"


def event_model(p: EventParams, t_s: float, earth_rsun: float | None = None) -> EventModel:
    earth = earth_rsun or ph.AU_RSUN
    gamma = p.gamma_e7 * 1e-7
    transit_s, v_arr = ph.dbm_arrival(p.v0_km_s, p.wind_km_s, gamma, earth * ph.RSUN_KM)
    comp = transit_s / ph.EVENT_TRANSIT_S
    stage = stage_at(t_s)
    t1 = ph.EVENT_LAUNCH_S
    front: float | None
    speed: float | None = None
    is_model = False
    if t_s < 1.5:
        front = None
    elif t_s < t1:
        u = (t_s - 1.5) / (t1 - 1.5)
        front = 1.1 + (ph.DBM_R0_RSUN - 1.1) * u * u
    else:
        sci_t = (t_s - t1) * comp
        front = ph.dbm_distance_km(p.v0_km_s, p.wind_km_s, gamma, sci_t) / ph.RSUN_KM
        speed = ph.dbm_speed_km_s(p.v0_km_s, p.wind_km_s, gamma, sci_t)
        is_model = True
    arrived = stage not in ("flare", "transit")
    launch_h = (ph.DBM_R0_RSUN - 1.1) * ph.RSUN_KM / p.v0_km_s / 3600
    t2 = t1 + ph.EVENT_TRANSIT_S
    elapsed_h = launch_h * t_s / t1 if t_s <= t1 else launch_h + (t_s - t1) * comp / 3600 if t_s <= t2 else launch_h + transit_s / 3600 + (t_s - t2) * ph.MAG_TIME_COMPRESSION / 3600
    hours_left = None if arrived else (transit_s - max(0.0, t_s - t1) * comp) / 3600 if t_s >= t1 else transit_s / 3600
    clamp = lambda x, a, b: min(b, max(a, x))  # noqa: E731
    quiet_v = clamp(p.wind_km_s, 250, 1200)
    storm_v = clamp(v_arr, 250, 1400)
    q_dp = ph.dynamic_pressure_npa(ph.QUIET_DENSITY_CM3, quiet_v)
    s_dp = ph.dynamic_pressure_npa(p.density_cm3, storm_v)
    return EventModel(
        stage=stage, stage_label=STAGE_LABEL[stage], transit_h=transit_s / 3600, arrival_speed_km_s=v_arr,
        front_rsun=front, front_speed_km_s=speed, front_is_model=is_model, hours_to_arrival=hours_left,
        quiet_standoff_re=ph.shue_standoff_re(ph.QUIET_BZ_NT, q_dp), storm_standoff_re=ph.shue_standoff_re(p.bz_nt, s_dp),
        quiet_dp_npa=q_dp, storm_dp_npa=s_dp, arrived=arrived, earth_rsun=earth,
        launch_h=launch_h, elapsed_h=elapsed_h, earth_from_ephemeris=earth_rsun is not None,
    )


def _n(x: float, digits: int = 2) -> str:
    if not math.isfinite(x):
        return "—"
    if abs(x) >= 1000 and digits <= 1:
        return f"{x:.0f}"
    return f"{x:.{digits}f}"


def bz_word(bz: float) -> str:
    return "南向" if bz < 0 else "北向" if bz > 0 else "零"


def _earth_note(m: EventModel) -> str:
    au = m.earth_rsun / ph.AU_RSUN
    if m.earth_from_ephemeris:
        return f"事件起始時刻的星曆日地距離 {_n(m.earth_rsun, 2)} R☉（{_n(au, 4)} AU），事件期間固定"
    return f"固定的 1 AU（{_n(m.earth_rsun, 2)} R☉；這個快照沒有提供星曆日地距離）"


def client_now_re(e: EventSnapshot, m: EventModel) -> float | None:
    """畫面此刻的磁層頂讀值（R_E）；只有在畫面與時間軸同步、階段一致時才視為「此刻」的讀值。"""
    if e.client_standoff_re is None or e.synced is False or (e.client_stage and e.client_stage != m.stage):
        return None
    return e.client_standoff_re


def _now_vs_steady(e: EventSnapshot, m: EventModel) -> str:
    """模型能確定的部分：階段與「條件穩定後」的 Shue 值。此刻的瞬時值是畫面逐步響應模擬的讀值，另列為 E10。"""
    t = f"事件時間 {_n(e.t_s, 1)} s"
    if m.stage in ("response", "aurora"):
        return f"此刻（{t}）CME 已抵達，磁層正在響應；待響應穩定後的 Shue 值是 {_n(m.storm_standoff_re)} R_E（比平靜值 {_n(m.quiet_standoff_re)} R_E 少 {_n(m.quiet_standoff_re - m.storm_standoff_re)} R_E）。這是穩定後的值，不是此刻的瞬時值"
    if m.stage == "arrival":
        return f"此刻（{t}）增壓的太陽風剛到地球附近，尚未越過弓形震波，磁層還沒有變化（仍在平靜值約 {_n(m.quiet_standoff_re)} R_E）；待響應穩定後的 Shue 值是 {_n(m.storm_standoff_re)} R_E"
    return f"此刻（{t}）尚未受這次事件影響：磁層頂日下點仍在平靜值約 {_n(m.quiet_standoff_re)} R_E；CME 抵達並穩定後的 Shue 值會是 {_n(m.storm_standoff_re)} R_E"


def now_reading_fact(e: EventSnapshot, m: EventModel, fid: str) -> Fact | None:
    """畫面此刻的讀值（前端送來，後端沒有重算逐步響應）：只在落在平靜值與穩定值之間時引用，並標明是畫面讀值。"""
    now = client_now_re(e, m)
    if now is None:
        return None
    lo, hi = sorted((m.quiet_standoff_re, m.storm_standoff_re))
    t = f"事件時間 {_n(e.t_s, 1)} s"
    if not (lo - 0.6 <= now <= hi + 0.6):
        return Fact(fid, "畫面讀值不一致", f"畫面送來的磁層頂讀值與模型不相容（不在平靜值與穩定值之間），不採用；以上以後端重算為準", "limit")
    target = m.storm_standoff_re if m.stage in ("response", "aurora") else m.quiet_standoff_re
    tail = "與穩定值一致" if abs(now - target) < 0.3 else "還在往穩定值移動——兩個數字不同是因為時間還沒到，不是算錯"
    return Fact(fid, "此刻的畫面讀值", f"此刻（{t}）畫面的逐步響應模擬讀到磁層頂日下點約 {_n(now)} R_E，{tail}（畫面讀值；逐步響應的過程後端沒有重算）", "state", None, now, "R_E")


def event_facts(e: EventSnapshot, prefix: str = "E") -> tuple[list[Fact], EventModel]:
    m = event_model(e.params, e.t_s, e.earth_distance_rsun)
    p = e.params
    f: list[Fact] = [
        Fact(f"{prefix}1", "事件與階段", f"事件 {e.id}，動畫時間 {_n(e.t_s, 1)} s／70 s，階段「{m.stage_label}」，{'播放中' if e.playing else '已暫停'}", "state"),
        Fact(f"{prefix}2", "CME 初速（20 R☉ 處）", f"{_n(p.v0_km_s, 0)} km/s；背景太陽風 {_n(p.wind_km_s, 0)} km/s；阻力參數 γ = {_n(p.gamma_e7, 2)}×10⁻⁷ km⁻¹", "assumption", "vrsnak2013"),
        Fact(f"{prefix}3", "DBM 傳播時間（20 R☉→地球）", f"{_n(m.transit_h, 1)} 小時；到達速度 {_n(m.arrival_speed_km_s, 0)} km/s；終點取{_earth_note(m)}", "model", "vrsnak2013", m.transit_h, "h"),
        Fact(f"{prefix}11", "事件時間（物理時間）", f"事件起點至此刻已過 {_n(m.elapsed_h, 1)} 小時；其中 20 R☉ 以內的示意段佔 {_n(m.launch_h, 1)} 小時（等速近似，不是模型），事件起點到抵達地球共 {_n(m.launch_h + m.transit_h, 1)} 小時" + ("" if m.arrived else f"，還要約 {_n(m.launch_h + m.transit_h - m.elapsed_h, 1)} 小時抵達"), "model", "vrsnak2013"),
    ]
    miss = not e.hits_earth
    if e.source_region_id or miss:
        ang = f"噴發方向離日地連線 {_n(e.earth_angle_deg, 0)}°" if e.earth_angle_deg is not None else "噴發方向不朝地球"
        src = f"來源是太陽上的活動區 {e.source_region_id}，" if e.source_region_id else ""
        verdict = (f"大於半張角 {_n(p.half_width_deg, 0)}°，這次 CME 不會掃過地球：沒有抵達時刻，地球磁層維持平靜" if miss else f"小於半張角 {_n(p.half_width_deg, 0)}°，會掃過地球")
        f.append(Fact(f"{prefix}12", "來源與方向", f"{src}{ang}，{verdict}（直線徑向傳播的教學簡化；真實 CME 會偏轉，是否命中要看日冕儀觀測與模式）", "state"))
    if miss:
        # 沒有掃過地球：DBM 時間只代表前緣走到「與地球相同日距」的時間；磁層、極光一律維持平靜值
        f[2] = Fact(f"{prefix}3", "DBM 傳播時間（20 R☉→地球軌道距離）", f"{_n(m.transit_h, 1)} 小時走到與地球相同的日距（{_n(m.earth_rsun, 1)} R☉），但方向不對，不是抵達地球的時間", "model", "vrsnak2013", m.transit_h, "h")
        f[3] = Fact(f"{prefix}11", "事件時間（物理時間）", f"事件起點至此刻已過 {_n(m.elapsed_h, 1)} 小時", "model", "vrsnak2013")
        front = "尚未噴發（閃焰階段，示意動畫）" if m.front_rsun is None else (f"已越過地球軌道距離（{_n(m.earth_rsun, 1)} R☉），從地球旁邊錯過" if m.arrived else f"前緣在 {_n(m.front_rsun, 1)} R☉，沿自己的方向前進，不會經過地球")
        f.append(Fact(f"{prefix}4", "CME 前緣", front, "model" if m.front_is_model else "concept", "vrsnak2013" if m.front_is_model else None))
        f += [
            Fact(f"{prefix}5", "假設的太陽風條件（這次沒有到達地球）", f"數密度 {_n(p.density_cm3, 0)} cm⁻³、IMF Bz = {_n(p.bz_nt, 0)} nT 是 CME 內的假設值；因為沒有掃過地球，它們不會作用在地球磁層上", "assumption"),
            Fact(f"{prefix}7", "此刻的磁層", f"這次事件沒有掃過地球，磁層頂日下點維持平靜值約 {_n(m.quiet_standoff_re)} R_E（動壓 {_n(m.quiet_dp_npa)} nPa，Shue 1998）", "model", "shue1998", m.quiet_standoff_re, "R_E"),
            Fact(f"{prefix}8", "極光與地磁活動（概念）", "沒有掃過地球，極光維持平靜狀態；這是「太陽上有爆發，但地球沒事」的對照——方向與張角決定會不會命中", "concept", "edu:M8"),
            Fact(f"{prefix}L", "模型限制", "這是設定條件下的教學情境，不是預報：DBM 為一維常數阻力模型；是否命中只用「噴發方向與日地連線的夾角是否小於半張角」判斷，沒有考慮偏轉、側翼與激波", "limit"),
        ]
        return f, m
    if m.front_rsun is None:
        f.append(Fact(f"{prefix}4", "CME 前緣", "尚未噴發（閃焰階段，示意動畫）", "concept"))
    elif not m.front_is_model:
        f.append(Fact(f"{prefix}4", "CME 前緣距離", f"{_n(m.front_rsun, 1)} R☉（20 R☉ 以內是示意動畫，不是模型）", "concept"))
    elif m.arrived:
        f.append(Fact(f"{prefix}4", "CME 前緣", f"已通過地球（地球在 {_n(m.earth_rsun, 1)} R☉）；抵達時速度 {_n(m.arrival_speed_km_s, 0)} km/s", "model", "vrsnak2013"))
    else:
        f.append(Fact(f"{prefix}4", "CME 前緣距離", f"{_n(m.front_rsun, 1)} R☉（{_n(m.front_rsun / ph.AU_RSUN, 2)} AU），速度 {_n(m.front_speed_km_s or 0, 0)} km/s；地球在 {_n(m.earth_rsun, 1)} R☉，依 DBM 還要約 {_n(m.hours_to_arrival or 0, 1)} 小時才抵達", "model", "vrsnak2013", m.front_rsun, "R☉"))
    f += [
        Fact(f"{prefix}5", "假設：抵達時的太陽風", f"數密度 {_n(p.density_cm3, 0)} cm⁻³、IMF Bz = {_n(p.bz_nt, 0)} nT（{bz_word(p.bz_nt)}）；DBM 不提供密度與磁場，這兩個是使用者設定的假設值", "assumption"),
        Fact(f"{prefix}6", "磁層頂日下點（Shue 1998）", f"平靜時 {_n(m.quiet_standoff_re)} R_E（動壓 {_n(m.quiet_dp_npa)} nPa）；CME 抵達後 {_n(m.storm_standoff_re)} R_E（動壓 {_n(m.storm_dp_npa)} nPa）", "model", "shue1998", m.storm_standoff_re, "R_E"),
        Fact(f"{prefix}7", "此刻與穩定後的磁層", _now_vs_steady(e, m), "model", "shue1998"),
        Fact(f"{prefix}8", "極光與地磁活動（概念）", ("Bz 為南向，日側磁重聯較容易發生，能量較易進入磁層，極光增強並向低緯擴張（概念示意，不輸出 Kp／Dst）" if p.bz_nt < 0 else "Bz 為北向，即使磁層被壓縮，能量耦合仍弱，極光變化不大——CME 抵達不等於磁暴") if m.arrived else "CME 還沒抵達，極光仍是平靜狀態；抵達後是否增強主要取決於 Bz 方向", "concept", "edu:M6"),
    ]
    if e.client_stage and e.client_stage != m.stage:
        f.append(Fact(f"{prefix}9", "同步狀態", f"畫面階段（{STAGE_LABEL.get(e.client_stage, e.client_stage)}）與時間軸重算的階段不同，畫面可能還在快轉追上；以上以時間軸重算為準", "limit"))
    elif e.synced is False:
        f.append(Fact(f"{prefix}9", "同步狀態", "畫面的磁層模擬還在追上時間軸（拖曳後快轉中）；以上以時間軸重算為準", "limit"))
    nr = now_reading_fact(e, m, f"{prefix}10")
    if nr is not None:
        f.append(nr)
    f.append(Fact(f"{prefix}L", "模型限制", "這是設定條件下的教學情境，不是預報：DBM 為一維常數阻力模型（到達時間誤差實務上常達 ±10 小時）；磁層頂用 Shue 1998 經驗式；極光與活動度是概念示意", "limit"))
    return f, m


def active_run(c: Comparison, e: EventSnapshot | None) -> str | None:
    """畫面目前套用 A 還是 B：優先用快照明示的 active，其次用事件參數比對。"""
    if c.active:
        return c.active
    if e is None:
        return None
    return "b" if e.params == c.b.params else "a" if e.params == c.a.params else None


def comparison_facts(c: Comparison, e: EventSnapshot | None = None) -> list[Fact]:
    # 兩組與一般事件問答用同一個終點距離（事件契約 v2），否則同一畫面會出現兩種傳播時間
    earth = e.earth_distance_rsun if e is not None else None
    ma = event_model(c.a.params, c.t_s, earth)
    mb = event_model(c.b.params, c.t_s, earth)
    pa, pb = c.a.params, c.b.params
    changed = [k for k in type(pa).model_fields if getattr(pa, k) != getattr(pb, k)]
    names = {"v0_km_s": "CME 初速", "wind_km_s": "背景風速", "gamma_e7": "阻力參數", "half_width_deg": "半張角", "density_cm3": "數密度", "bz_nt": "IMF Bz"}
    same = "、".join(names[k] for k in names if k not in changed)
    facts = [
        Fact("C1", "對照設定", f"A「{c.a.label}」與 B「{c.b.label}」只改了：{'、'.join(names[k] for k in changed) or '（沒有差異）'}；其餘（{same}）相同，比較時刻同為動畫時間 {_n(c.t_s, 1)} s；傳播終點同為{_earth_note(ma)}", "state"),
        Fact("C2", "A 的條件與結果", f"Bz = {_n(pa.bz_nt, 0)} nT（{bz_word(pa.bz_nt)}）、密度 {_n(pa.density_cm3, 0)} cm⁻³、初速 {_n(pa.v0_km_s, 0)} km/s → DBM 傳播 {_n(ma.transit_h, 1)} h；抵達後磁層頂 {_n(ma.storm_standoff_re)} R_E、動壓 {_n(ma.storm_dp_npa)} nPa", "model", "shue1998"),
        Fact("C3", "B 的條件與結果", f"Bz = {_n(pb.bz_nt, 0)} nT（{bz_word(pb.bz_nt)}）、密度 {_n(pb.density_cm3, 0)} cm⁻³、初速 {_n(pb.v0_km_s, 0)} km/s → DBM 傳播 {_n(mb.transit_h, 1)} h；抵達後磁層頂 {_n(mb.storm_standoff_re)} R_E、動壓 {_n(mb.storm_dp_npa)} nPa", "model", "shue1998"),
        Fact("C4", "差值（B − A）", f"傳播時間差 {_n(mb.transit_h - ma.transit_h, 1)} h；動壓差 {_n(mb.storm_dp_npa - ma.storm_dp_npa)} nPa；磁層頂日下點差 {_n(mb.storm_standoff_re - ma.storm_standoff_re)} R_E", "model", "shue1998", mb.storm_standoff_re - ma.storm_standoff_re, "R_E"),
    ]
    if not ma.arrived and not mb.arrived:
        facts.append(Fact("C6", "此刻的狀態", f"比較時刻（動畫時間 {_n(c.t_s, 1)} s）兩個情境的 CME 都還沒抵達地球，磁層頂都還在平靜值約 {_n(ma.quiet_standoff_re)} R_E；上面的差別是「抵達後」的模型結果，把時間移到抵達之後才會在畫面上看到", "model", "shue1998"))
    elif ma.stage in ("response", "aurora") and mb.stage in ("response", "aurora"):
        on = active_run(c, e)
        nr = now_reading_fact(e, mb if on == "b" else ma, "x") if e is not None and on else None
        now_text = f"；此刻畫面套用情境 {on.upper()}，逐步響應模擬讀到約 {_n(nr.value or 0)} R_E（畫面讀值，還沒穩定時會與穩定值不同）" if nr is not None and nr.kind == "state" and on else ""
        facts.append(Fact("C6", "此刻與穩定後", f"比較時刻（動畫時間 {_n(c.t_s, 1)} s）兩個情境的 CME 都已抵達，磁層正在響應。待響應穩定後：A 的磁層頂 {_n(ma.storm_standoff_re)} R_E、B 的 {_n(mb.storm_standoff_re)} R_E{now_text}", "model", "shue1998"))
    if "bz_nt" in changed and len(changed) == 1:
        south, north = (c.a, c.b) if pa.bz_nt < pb.bz_nt else (c.b, c.a)
        facts.append(Fact("C5", "為什麼不同", f"兩次的 CME 速度、密度都一樣，所以到達時間與動壓相同；差別只在 Bz。「{south.label}」Bz 較偏南，日側磁重聯較有效，能量較易進入磁層、極光較強；「{north.label}」Bz 較偏北，耦合弱、極光變化小。Shue 模型中 Bz 也讓磁層頂位置差 {_n(abs(mb.storm_standoff_re - ma.storm_standoff_re))} R_E（南向時較靠近地球）", "concept", "edu:M6"))
    return facts


def body_facts(s: SceneSnapshot, body_id: str, prefix: str = "B") -> list[Fact]:
    b = catalog().get(body_id)
    if b is None:
        return []
    name = body_name(body_id)
    kind_zh = {"star": "恆星", "planet": "行星", "moon": "衛星", "dwarf-planet": "矮行星", "asteroid": "小行星", "comet": "彗星"}.get(str(b.get("kind")), str(b.get("kind")))
    parent = b.get("parentId")
    facts = [Fact(f"{prefix}1", f"{name}的類別與母體", f"{kind_zh}" + (f"，繞{body_name(parent)}運行" if parent else "，太陽系的中心天體"), "catalog", "catalog")]
    if isinstance(b.get("meanRadiusKm"), (int, float)):
        facts.append(Fact(f"{prefix}2", f"{name}的平均半徑", f"{_n(float(b['meanRadiusKm']), 1)} km", "catalog", "catalog", float(b["meanRadiusKm"]), "km"))
    period = b.get("orbitalPeriodDays") or (b.get("elements") or {}).get("periodDays")
    if isinstance(period, (int, float)) and parent:
        facts.append(Fact(f"{prefix}3", f"{name}的公轉週期", f"{_n(float(period), 2)} 天（繞{body_name(parent)}）", "catalog", "catalog", float(period), "day"))
    if isinstance(b.get("rotationPeriodHours"), (int, float)):
        lock = "（潮汐鎖定）" if b.get("tidallyLocked") else ""
        facts.append(Fact(f"{prefix}4", f"{name}的自轉週期", f"{_n(abs(float(b['rotationPeriodHours'])), 2)} 小時{lock}", "catalog", "catalog"))
    if body_id == s.focus_id:
        if s.focus_sun_distance_km is not None and body_id != "sun":
            au = s.focus_sun_distance_km / ph.AU_KM
            facts.append(Fact(f"{prefix}5", f"{name}此刻到太陽的距離", f"{_n(au, 3)} AU（{s.focus_sun_distance_km:.3e} km）；光行時 {_n(s.focus_sun_distance_km / ph.C_KM_S / 60, 1)} 分鐘（依模擬時刻的星曆）", "state", "ephemeris", au, "AU"))
        if s.focus_parent_distance_km is not None and parent and parent != "sun":
            facts.append(Fact(f"{prefix}6", f"{name}此刻到{body_name(parent)}的距離", f"{_n(s.focus_parent_distance_km, 0)} km（依模擬時刻的星曆／二體近似）", "state", "ephemeris", s.focus_parent_distance_km, "km"))
    if b.get("precisionNote"):
        facts.append(Fact(f"{prefix}L", f"{name}的軌道精度", str(b["precisionNote"]), "limit"))
    return facts


def scene_facts(s: SceneSnapshot) -> list[Fact]:
    pages = {"world": "太陽系世界", "solar-system": "太陽系探索", "solar-lab": "太陽物理實驗室", "interior": "太陽內部與大氣", "sunspots": "黑子與磁場", "solar-wind": "太陽風與日球層", "magnetosphere": "地球磁層", "aurora-ionosphere": "極光與電離層", "space-weather": "太空天氣", "courses": "互動課程", "assistant": "AI 教學助手"}
    rate = "已暫停" if s.paused else (f"每秒前進 {_n(s.days_per_second, 3)} 天" if s.days_per_second is not None else "播放中")
    out = [
        Fact("S1", "目前位置", f"頁面「{pages.get(s.page, s.page)}」，觀察對象是{body_name(s.focus_id)}" + (f"，顯示模式 {s.mode}" if s.mode else ""), "state"),
        Fact("S2", "模擬時間", f"JD {s.jd_tdb:.4f} TDB" + (f"（{s.utc_iso} UTC）" if s.utc_iso else "") + f"，{rate}", "state"),
    ]
    if s.camera is not None and s.camera.altitude_km is not None:
        near = body_name(s.camera.nearest_id or s.focus_id)
        mode = "自由飛行" if s.camera.mode == "free" else "環繞"
        out.append(Fact("S3", "相機", f"{mode}模式，距{near}表面約 {s.camera.altitude_km:.4g} km", "state"))
    if s.sun_band:
        band = {"white": "白光（可見光合成外觀）", "halpha": "Hα（色球，合成外觀）", "euv": "極紫外（日冕，合成外觀）"}.get(s.sun_band, s.sun_band)
        out.append(Fact("S4", "太陽觀測模式", f"{band}；畫面是程序化合成，不是儀器影像", "concept"))
    if s.sun is not None:
        zone = {"core": "核心（氫融合產生能量）", "radiative": "輻射層（能量以輻射擴散向外）", "convective": "對流層（能量以對流向外）"}
        if s.sun.cutaway and s.sun.probe is not None:
            pr = s.sun.probe
            out.append(Fact("S5", "太陽內部剖面的探針", f"剖面已展開，探針在 r = {_n(pr.r_over_r, 2)} R☉，位於{zone[pr.zone]}；溫度約 {pr.temperature_k:.3g} K、密度約 {pr.density_g_cm3:.3g} g/cm³（Model S 標準太陽模型內插，是模型不是觀測；分層邊界取核心外緣 0.25 R☉、對流層底 0.713 R☉）", "model", "modelS1996", pr.temperature_k, "K"))
        elif s.sun.cutaway:
            out.append(Fact("S5", "太陽內部剖面", "剖面已展開：由內而外是核心、輻射層、對流層（切面顏色與動畫是示意）", "concept"))
        if s.sun.region is not None:
            rg = s.sun.region
            side = f"在面向地球的半球，離日面中央 {_n(rg.earth_angle_deg, 0)}°" if rg.visible_from_earth else f"此刻在太陽背面（離日地連線 {_n(rg.earth_angle_deg, 0)}°），從地球看不到"
            hit = "從這裡沿徑向噴發的教學 CME 會掃過地球" if rg.hits_earth else "從這裡沿徑向噴發的教學 CME 不會掃過地球"
            out.append(Fact("S6", "選取的活動區", f"{rg.id}：{'北' if rg.latitude_deg >= 0 else '南'}緯 {_n(abs(rg.latitude_deg), 0)}°；{side}；{hit}。白光看到的黑子、Hα 的譜斑與 EUV 的磁環足點是同一個活動區（示意佈局，只隨太陽自轉）", "state"))
    return out
