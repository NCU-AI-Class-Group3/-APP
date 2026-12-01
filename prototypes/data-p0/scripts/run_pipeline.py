"""執行資料管線 PoC，輸出 data/samples/bodies.sample.json（可離線使用的少量範例）。"""
from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from astrocore.pipeline import run  # noqa: E402

OUT = ROOT / "data" / "samples" / "bodies.sample.json"

if __name__ == "__main__":
    epoch = datetime(2026, 12, 1, 0, 0, 0, tzinfo=timezone.utc)
    result = run(epoch)
    OUT.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"bodies: {len(result['bodies'])}  schema_errors: {len(result['schema_errors'])}  "
          f"exoplanets_not_found: {result['exoplanets_not_found']}")
    for e in result["schema_errors"][:20]:
        print("  ", e)
    for b in result["bodies"]:
        p = b["physical"]
        print(f"  {b['id']:32s} R={p.get('radius_mean', {}).get('value', float('nan')):>10.1f} km  "
              f"M={p.get('mass', {}).get('value', float('nan')):.4e} kg  "
              f"g={p.get('surface_gravity', {}).get('value', float('nan')):6.2f}  "
              f"Prot={p.get('rotation_period_sidereal', {}).get('value', float('nan')):8.4f} d  "
              f"Porb={(b.get('orbit') or {}).get('orbital_period_sidereal', {}).get('value', float('nan')):10.3f} d  "
              f"missing={b['quality']['missing_fields']}")
    print(f"wrote {OUT}")
