"""天體目錄與星曆提供者（負責人：C）。

`EphemerisProvider` 為介面；
- `CatalogBodyProvider` 從唯一正式天體目錄 `shared/catalog/bodyCatalog.json` 載入 10 個天體，
  星曆位置在 Phase 2A 仍使用 Phase 0 Mock（J2000 靜態位置，明確標示 `provenance="mock"` 與
  `ephemeris_source="mock-static-j2000"`），對 Mock 尚未支援的天體一律拋出 `UnknownBodyError`（HTTP 404）。
- `MockEphemerisProvider` 保留為舊 Mock 實作以維持向後相容。
"""

import json
from functools import cache
from pathlib import Path
from typing import Any, Protocol

from app.fixtures import load_fixture
from app.schemas import CelestialBody, StateVector, Vec3

SHARED_CATALOG_PATH = Path(__file__).resolve().parents[3] / "shared" / "catalog" / "bodyCatalog.json"


class UnknownBodyError(KeyError):
    pass


class EphemerisProvider(Protocol):
    id: str

    def list_bodies(self) -> list[CelestialBody]: ...

    def get_state(self, body_id: str, jd_tdb: float) -> StateVector: ...


def load_shared_catalog(path: Path = SHARED_CATALOG_PATH) -> tuple[dict[str, Any], list[CelestialBody]]:
    """讀取並驗證唯一正式天體目錄 shared/catalog/bodyCatalog.json。"""
    raw = json.loads(path.read_text(encoding="utf-8"))
    bodies = [CelestialBody.model_validate(b) for b in raw["bodies"]]
    return raw["_meta"], bodies


class CatalogBodyProvider:
    """正式 10 天體目錄＋明確標示的 Mock 靜態星曆（Phase 2A）。"""

    id = "catalog+mock-ephemeris-j2000"
    catalog_source = "shared-catalog"
    ephemeris_source = "mock-static-j2000"

    def __init__(self, catalog_path: Path = SHARED_CATALOG_PATH) -> None:
        self._meta, self._bodies = load_shared_catalog(catalog_path)
        self._by_id = {b.id: b for b in self._bodies}
        fixture = load_fixture("bodies")
        self._positions = {s["bodyId"]: Vec3.model_validate(s["positionKm"]) for s in fixture["statesJ2000"]}

    @property
    def catalog_meta(self) -> dict[str, Any]:
        return dict(self._meta)

    def list_bodies(self) -> list[CelestialBody]:
        return list(self._bodies)

    def get_body(self, body_id: str) -> CelestialBody | None:
        return self._by_id.get(body_id)

    def get_state(self, body_id: str, jd_tdb: float) -> StateVector:
        if body_id not in self._positions:
            raise UnknownBodyError(body_id)
        return StateVector(
            body_id=body_id,
            frame="ICRF",
            center_id="sun",
            epoch_jd_tdb=jd_tdb,
            position_km=self._positions[body_id],
            provenance="mock",
        )


class MockEphemerisProvider:
    id = "mock-static-j2000"
    catalog_source = "mock-static-j2000"
    ephemeris_source = "mock-static-j2000"

    def __init__(self) -> None:
        data = load_fixture("bodies")
        self._bodies = [CelestialBody.model_validate(b) for b in data["bodies"]]
        self._positions = {s["bodyId"]: Vec3.model_validate(s["positionKm"]) for s in data["statesJ2000"]}

    def list_bodies(self) -> list[CelestialBody]:
        return list(self._bodies)

    def get_state(self, body_id: str, jd_tdb: float) -> StateVector:
        if body_id not in self._positions:
            raise UnknownBodyError(body_id)
        return StateVector(
            body_id=body_id,
            frame="ICRF",
            center_id="sun",
            epoch_jd_tdb=jd_tdb,
            position_km=self._positions[body_id],
        )


@cache
def get_provider() -> EphemerisProvider:
    return CatalogBodyProvider()
