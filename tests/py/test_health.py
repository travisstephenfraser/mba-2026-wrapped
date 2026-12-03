from api.index import app


def test_health():
    r = app.test_client().get("/api/health")
    assert r.status_code == 200
    assert r.get_json()["ok"] is True


def test_copy_stub_returns_cards_only_for_present_stats():
    stats = {"coffee_chats": 42, "totals": {"events": 900, "meeting_hours": 610.5, "sent_emails": 1204}}
    r = app.test_client().post("/api/copy", json=stats)
    body = r.get_json()
    assert r.status_code == 200
    assert "coffee_chats" in body["copy"]
    assert "class_hours" not in body["copy"]
    assert body["source"] == "stub"
