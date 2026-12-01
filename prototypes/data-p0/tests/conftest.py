import json
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
FIX = Path(__file__).parent / "fixtures"


@pytest.fixture
def horizons_icrf():
    return json.loads((FIX / "horizons_mars_icrf_20261201.json").read_text(encoding="utf-8"))


@pytest.fixture
def horizons_eclip():
    return json.loads((FIX / "horizons_mars_eclip_20261201.json").read_text(encoding="utf-8"))
