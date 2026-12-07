"""知識庫 JSONL 載入、來源／授權驗證、PR #24 契約對齊與評估集鎖定雜湊保全測試。"""

from __future__ import annotations

import json
from collections import Counter
from pathlib import Path

import pytest

from app.rag.loader import KnowledgeValidationError, compute_file_sha256, load_knowledge_jsonl
from app.rag.models import ALLOWED_LICENSE_IDS, DEFAULT_KB_PATH, REPO_ROOT, SERVER_ROOT
from app.schemas import EvalQuestion, KnowledgeRecord


def _sample_record(**overrides: object) -> dict[str, object]:
    base: dict[str, object] = {
        "id": "sample-mars-01",
        "bodyId": "mars",
        "title": "Mars radius",
        "text": "Mars has a mean radius of about 3,389.5 km.",
        "category": "physical",
        "sourceTitle": "NAIF pck00011.tpc",
        "sourceUrl": "https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/pck00011.tpc",
        "retrievedAt": "2026-12-06",
        "license": "NAIF generic kernel, publicly available; acknowledgement encouraged",
        "licenseId": "naif-free-use",
        "evidence": "derived",
        "language": "en",
        "version": 1,
    }
    base.update(overrides)
    return base


def _write_jsonl(path: Path, rows: list[dict[str, object]]) -> Path:
    path.write_text("\n".join(json.dumps(r, ensure_ascii=False) for r in rows) + "\n", encoding="utf-8")
    return path


def test_default_knowledge_base_reproducible_85_records() -> None:
    manifest = json.loads((SERVER_ROOT / "knowledge" / "manifest.json").read_text(encoding="utf-8"))
    kb = load_knowledge_jsonl(DEFAULT_KB_PATH, expected_sha256=manifest["sha256"])

    assert len(kb.records) == 85
    assert kb.data_sha256 == manifest["sha256"]
    assert dict(Counter(r.language for r in kb.records)) == manifest["byLanguage"]
    assert dict(Counter(r.evidence for r in kb.records)) == manifest["byEvidence"]
    assert dict(Counter(r.license_id for r in kb.records)) == manifest["byLicenseId"]
    assert dict(Counter(r.category for r in kb.records)) == manifest["byCategory"]

    # 85 筆紀錄皆可逐筆通過 PR #24 共用契約 app.schemas.KnowledgeRecord 驗證
    for line in DEFAULT_KB_PATH.read_text(encoding="utf-8").splitlines():
        if line.strip():
            KnowledgeRecord.model_validate(json.loads(line))


def test_pr24_contract_enums_and_iso8601_dates_accepted(tmp_path: Path) -> None:
    assert ALLOWED_LICENSE_IDS == {
        "us-gov-public-domain",
        "jpl-ssd-citation",
        "naif-free-use",
        "cc-by-4.0",
        "own-wording",
    }
    rows = [
        _sample_record(
            id="saturn-rings-measured",
            bodyId="saturn",
            category="moons-rings",
            evidence="measured",
            licenseId="jpl-ssd-citation",
            retrievedAt="2026-12-06T12:30:00Z",
            sourceUpdatedAt="2026-11-13T00:00:00+00:00",
        )
    ]
    kb = load_knowledge_jsonl(_write_jsonl(tmp_path / "pr24.jsonl", rows))
    assert kb.records[0].category == "moons-rings"
    assert kb.records[0].evidence == "measured"
    assert kb.records[0].license_id == "jpl-ssd-citation"


@pytest.mark.parametrize(
    "bad_fields",
    [
        {"licenseId": "unverified"},
        {"licenseId": "UNVERIFIED-draft"},
        {"licenseId": "cc0-1.0"},
        {"licenseId": "mit"},
        {"licenseId": "proprietary-unknown"},
        {"license": "unverified license"},
        {"license": ""},
        {"sourceUrl": "ftp://example.com/data"},
        {"sourceTitle": ""},
        {"retrievedAt": "not-a-date"},
        {"retrievedAt": "2026-02-30"},
        {"retrievedAt": "2026-12-06T12:00:00"},  # 缺時區之 naive timestamp
    ],
)
def test_loader_rejects_unverified_or_invalid_provenance(tmp_path: Path, bad_fields: dict[str, object]) -> None:
    path = _write_jsonl(tmp_path / "bad.jsonl", [_sample_record(**bad_fields)])
    with pytest.raises(KnowledgeValidationError):
        load_knowledge_jsonl(path)


def test_loader_rejects_duplicate_ids(tmp_path: Path) -> None:
    path = _write_jsonl(tmp_path / "dup.jsonl", [_sample_record(id="dup-1"), _sample_record(id="dup-1")])
    with pytest.raises(KnowledgeValidationError, match="重複"):
        load_knowledge_jsonl(path)


def test_loader_rejects_hash_mismatch(tmp_path: Path) -> None:
    path = _write_jsonl(tmp_path / "ok.jsonl", [_sample_record()])
    with pytest.raises(KnowledgeValidationError, match="雜湊不符"):
        load_knowledge_jsonl(path, expected_sha256="0" * 64)


def test_eval_dataset_and_split_lock_preserved_and_matches_schema() -> None:
    # 單一正式來源位於 shared/eval/，舊路徑 server/knowledge/eval/ 不得保留複本
    assert not (SERVER_ROOT / "knowledge" / "eval").exists()

    eval_dir = REPO_ROOT / "shared" / "eval"
    qa_path = eval_dir / "qa.jsonl"
    lock = json.loads((eval_dir / "SPLIT_LOCK.json").read_text(encoding="utf-8"))

    assert compute_file_sha256(qa_path) == lock["sha256"]
    assert compute_file_sha256(DEFAULT_KB_PATH) == lock["kbSha256"]
    lines = [json.loads(line) for line in qa_path.read_text(encoding="utf-8").splitlines() if line.strip()]
    assert len(lines) == lock["total"] == 72
    assert sum(1 for row in lines if row["split"] == "dev") == lock["dev"] == 36
    assert sum(1 for row in lines if row["split"] == "test") == lock["test"] == 36

    # 僅做結構驗證（不執行封存 test 集檢索評估）
    for row in lines:
        EvalQuestion.model_validate(row)
