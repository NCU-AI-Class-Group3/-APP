"""星曆提供者（負責人：C）。

`EphemerisProvider` 為介面（A 定義）；`MockEphemerisProvider` 讀取 shared/fixtures/bodies.json，
任何時刻都回傳 J2000 靜態位置。C 實作真實提供者後，在 `get_provider()` 改回傳新實作即可。
"""

from functools import cache
from typing import Protocol

from app.fixtures import load_fixture
from app.schemas import CelestialBody, StateVector, Vec3


class UnknownBodyError(KeyError):
    pass


class EphemerisProvider(Protocol):
    id: str

    def list_bodies(self) -> list[CelestialBody]: ...

    def get_state(self, body_id: str, jd_tdb: float) -> StateVector: ...


class MockEphemerisProvider:
    id = "mock-static-j2000"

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
    return MockEphemerisProvider()
