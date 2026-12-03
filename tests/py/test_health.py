from api.index import app


def test_health():
    r = app.test_client().get("/api/health")
    assert r.status_code == 200
    assert r.get_json()["ok"] is True


def test_copy_returns_cards_only_for_present_stats(monkeypatch):
    import api.index as idx
    monkeypatch.setattr(idx, "generate_copy", lambda s, problems=None: (_ for _ in ()).throw(RuntimeError("offline")))
    stats = {"coffee_chats": 42, "totals": {"events": 900, "meeting_hours": 610.5, "sent_emails": 1204},
             "cohort": None, "titles": []}
    r = app.test_client().post("/api/copy", json=stats)
    body = r.get_json()
    assert r.status_code == 200
    assert "coffee_chats" in body["copy"]
    assert "class_hours" not in body["copy"]
    assert body["source"] == "fallback"


def test_health_serves_public_google_client_id(monkeypatch):
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "abc.apps.googleusercontent.com")
    assert app.test_client().get("/api/health").get_json()["client_id"] == "abc.apps.googleusercontent.com"
