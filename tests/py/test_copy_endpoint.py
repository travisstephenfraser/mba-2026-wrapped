import pytest

import api.index as idx
from api._copy_check import validate_copy
from api._templates import fallback_copy

STATS = {"coffee_chats": 42, "totals": {"events": 900, "meeting_hours": 610.5, "sent_emails": 1204},
         "cohort": "Gold", "titles": ["Lunch @ Chou", "Coffee chat"]}


@pytest.fixture(autouse=True)
def reset_rate_limit():
    idx._hits.clear()


@pytest.fixture
def client():
    return idx.app.test_client()


def post(client, body, ip="1.1.1.1"):
    return client.post("/api/copy", json=body, environ_base={"REMOTE_ADDR": ip})


def test_valid_model_output_is_used(client, monkeypatch):
    good = fallback_copy(STATS)
    good["share"]["promotion"] = "Chief Oski Officer"
    monkeypatch.setattr(idx, "generate_copy", lambda stats, problems=None: good)
    r = post(client, STATS)
    assert r.status_code == 200
    assert r.get_json()["source"] == "claude"
    assert r.get_json()["copy"]["share"]["promotion"] == "Chief Oski Officer"


def test_wrong_number_twice_falls_back(client, monkeypatch):
    calls = []

    def bad(stats, problems=None):
        calls.append(problems)
        c = fallback_copy(stats)
        c["coffee_chats"]["headline"] = "43 coffee chats"
        return c

    monkeypatch.setattr(idx, "generate_copy", bad)
    body = post(client, STATS).get_json()
    assert body["source"] == "fallback"
    assert validate_copy(body["copy"], STATS) == []
    assert len(calls) == 2 and calls[1] and any("digit" in p for p in calls[1])


def test_model_exception_falls_back(client, monkeypatch):
    def boom(stats, problems=None):
        raise RuntimeError("api down")

    monkeypatch.setattr(idx, "generate_copy", boom)
    assert post(client, STATS).get_json()["source"] == "fallback"


def test_email_in_body_is_rejected(client, monkeypatch):
    monkeypatch.setattr(idx, "generate_copy", lambda s, problems=None: fallback_copy(s))
    bad = {**STATS, "titles": ["Coffee w/ x@y.com"]}
    assert post(client, bad).status_code == 400


def test_unknown_keys_are_rejected(client):
    assert post(client, {**STATS, "selfEmail": "nope"}).status_code == 400


def test_rate_limit_after_thirty_per_minute(client, monkeypatch):
    monkeypatch.setattr(idx, "generate_copy", lambda s, problems=None: fallback_copy(s))
    codes = [post(client, STATS, ip="9.9.9.9").status_code for _ in range(31)]
    assert codes[:30] == [200] * 30
    assert codes[30] == 429
    assert post(client, STATS, ip="8.8.8.8").status_code == 200


def test_validator_crash_falls_back_instead_of_500(client, monkeypatch):
    def weird(stats, problems=None):
        c = fallback_copy(stats)
        c["dlp"] = "Students Always"
        return c
    monkeypatch.setattr(idx, "generate_copy", weird)
    r = post(client, STATS)
    assert r.status_code == 200 and r.get_json()["source"] == "fallback"
