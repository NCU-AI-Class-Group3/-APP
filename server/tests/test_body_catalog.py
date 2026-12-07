"""正式天體目錄（shared/catalog/bodyCatalog.json）與 CatalogBodyProvider 測試（Phase 2A）。

驗證項目：
- 資料一致性：10 個天體、id／naifId／parentId 唯一與參照、CelestialBody schema、derivedFields 與 fieldProvenance。
- 來源追溯：每筆天體皆具 https:// URL、有效 ISO-8601 retrievedAt 與授權聲明。
- 正規化一致性：contentHash SHA-256 吻合、build_body_catalog.py --check（離線驗證既有 JSON，不從 NAIF/JPL 原始檔獨立重建）通過且重複正規化輸出逐位元相同。
- 後端 API：/api/bodies 回傳正式 10 天體；/api/ephemeris 明確標示 Mock 來源並對不支援天體回傳 404。
"""

import importlib.util
import json
import subprocess
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.astro.provider import CatalogBodyProvider, SHARED_CATALOG_PATH, UnknownBodyError, get_provider
from app.main import app
from app.schemas import CelestialBody

REPO = Path(__file__).resolve().parents[2]
SCRIPT_PATH = REPO / "server" / "scripts" / "build_body_catalog.py"
client = TestClient(app)


def _load_builder_module():
    spec = importlib.util.spec_from_file_location("build_body_catalog", SCRIPT_PATH)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


# ---- 資料一致性與來源追溯 -------------------------------------------------------


def test_shared_catalog_has_ten_bodies_and_valid_provenance() -> None:
    raw = json.loads(SHARED_CATALOG_PATH.read_text(encoding="utf-8"))
    meta = raw["_meta"]
    bodies = raw["bodies"]

    assert meta["canonicalPath"] == "shared/catalog/bodyCatalog.json"
    assert meta["generator"] == "server/scripts/build_body_catalog.py"
    assert meta["count"] == 10
    assert len(bodies) == 10

    expected_ids = ["sun", "mercury", "venus", "earth", "mars", "jupiter", "saturn", "uranus", "neptune", "moon"]
    assert [b["id"] for b in bodies] == expected_ids

    naif_ids = [b["naifId"] for b in bodies]
    assert len(naif_ids) == len(set(naif_ids))

    id_set = set(expected_ids)
    for b in bodies:
        model = CelestialBody.model_validate(b)
        assert model.color is None  # 純前端展示色不寫入共用科學目錄
        assert model.provenance == "catalog"
        assert model.parent_id is None or model.parent_id in id_set
        assert model.derived_fields is not None and len(model.derived_fields) >= 3
        assert model.field_provenance is not None
        for df in model.derived_fields:
            assert df in b and b[df] is not None
            assert model.field_provenance[df] == "derived"
        if model.kind == "planet":
            assert "orbitalPeriodDays" in model.derived_fields
        else:
            assert "orbitalPeriodDays" not in model.derived_fields
        assert model.sources and len(model.sources) >= 2
        for src in model.sources:
            assert src.url.startswith("https://")
            assert src.retrieved_at
            assert src.license


def test_shared_catalog_reproducibility_and_cli_check() -> None:
    builder = _load_builder_module()
    raw_text = SHARED_CATALOG_PATH.read_text(encoding="utf-8")
    doc = json.loads(raw_text)

    builder.validate_catalog_document(doc)
    rebuilt_1 = builder.format_catalog_json(builder.build_catalog_document(doc["_meta"], doc["bodies"]))
    rebuilt_2 = builder.format_catalog_json(builder.build_catalog_document(doc["_meta"], doc["bodies"]))
    assert rebuilt_1 == raw_text
    assert rebuilt_2 == raw_text

    proc = subprocess.run(
        [sys.executable, str(SCRIPT_PATH), "--check"],
        cwd=str(REPO),
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0, proc.stderr or proc.stdout
    assert "shared/catalog/bodyCatalog.json" in proc.stdout


def test_shared_catalog_is_single_source_for_frontend_loader() -> None:
    """確認前端 bodyCatalog.ts 已改讀 shared/catalog/bodyCatalog.json，不依賴舊 web/src/data/bodyCatalog.json。"""
    ts_src = (REPO / "web" / "src" / "data" / "bodyCatalog.ts").read_text(encoding="utf-8")
    assert "../../../shared/catalog/bodyCatalog.json" in ts_src
    assert "./bodyCatalog.json" not in ts_src


# ---- CatalogBodyProvider 與 /api/bodies、/api/ephemeris -------------------------


def test_catalog_body_provider_serves_formal_catalog_and_marks_mock_ephemeris() -> None:
    provider = get_provider()
    assert isinstance(provider, CatalogBodyProvider)
    bodies = provider.list_bodies()
    assert len(bodies) == 10
    assert provider.get_body("jupiter") is not None

    # Mock 星曆支援的天體明確標示 provenance="mock"
    earth_state = provider.get_state("earth", 2451545.0)
    assert earth_state.provenance == "mock"
    assert earth_state.frame == "ICRF"
    assert earth_state.center_id == "sun"

    # 目錄存在但 Mock 星曆尚未支援的天體，以及未知天體，一律拋出 UnknownBodyError
    for unsupported in ("mercury", "venus", "jupiter", "saturn", "uranus", "neptune", "pluto"):
        with pytest.raises(UnknownBodyError):
            provider.get_state(unsupported, 2451545.0)


def test_bodies_endpoint_serves_ten_formal_bodies_with_derived_metadata() -> None:
    res = client.get("/api/bodies")
    assert res.status_code == 200
    data = res.json()
    assert data["source"] == "shared-catalog"
    assert len(data["bodies"]) == 10

    by_id = {b["id"]: b for b in data["bodies"]}
    assert set(by_id) == {"sun", "mercury", "venus", "earth", "mars", "jupiter", "saturn", "uranus", "neptune", "moon"}
    earth = by_id["earth"]
    assert earth["name"] == {"en": "Earth", "zhTW": "地球"}
    assert earth["provenance"] == "catalog"
    assert "orbitalPeriodDays" in earth["derivedFields"]
    assert earth["fieldProvenance"]["massKg"] == "derived"
    assert earth["fieldProvenance"]["gmKm3S2"] == "catalog"
    assert "color" not in earth


@pytest.mark.parametrize("unsupported_body", ["mercury", "jupiter", "neptune", "pluto"])
def test_ephemeris_endpoint_marks_mock_and_returns_404_for_unsupported_bodies(unsupported_body: str) -> None:
    ok = client.get("/api/ephemeris", params={"body": "earth", "jdTdb": 2451545.0})
    assert ok.status_code == 200
    ok_data = ok.json()
    assert ok_data["source"] == "mock-static-j2000"
    assert ok_data["provenance"] == "mock"

    missing = client.get("/api/ephemeris", params={"body": unsupported_body, "jdTdb": 2451545.0})
    assert missing.status_code == 404
