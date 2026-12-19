import importlib

from fastapi.testclient import TestClient


def test_serves_production_frontend_without_shadowing_api(tmp_path, monkeypatch) -> None:
    main = importlib.import_module("app.main")
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text("<!doctype html><title>Astro Map</title>", encoding="utf-8")
    (tmp_path / "assets" / "app.js").write_text("window.ready = true;", encoding="utf-8")
    monkeypatch.setattr(main, "WEB_DIST", tmp_path)

    client = TestClient(main.create_app())

    assert "Astro Map" in client.get("/").text
    assert client.get("/assets/app.js").text == "window.ready = true;"
    assert client.get("/api/health").status_code == 200
