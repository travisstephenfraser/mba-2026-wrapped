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
    assert body["source"] == "mixed"  # only the card with the number falls back
    assert body["copy"]["coffee_chats"] == fallback_copy(STATS)["coffee_chats"]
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
    assert r.status_code == 200 and r.get_json()["source"] == "mixed"
    assert r.get_json()["copy"]["dlp"] == fallback_copy(STATS)["dlp"]  # the malformed card is replaced, not shown


def test_checker_crash_falls_back_instead_of_500(client, monkeypatch):
    monkeypatch.setattr(idx, "generate_copy", lambda s, problems=None: fallback_copy(s))
    def boom(copy, stats):
        raise ValueError("checker bug")
    monkeypatch.setattr(idx, "card_problems", boom)
    r = post(client, STATS)
    assert r.status_code == 200 and r.get_json()["source"] == "fallback"


def test_oversized_or_malformed_bodies_are_rejected_before_claude(client, monkeypatch):
    called = []
    monkeypatch.setattr(idx, "generate_copy", lambda s, problems=None: called.append(1) or fallback_copy(s))
    assert post(client, {**STATS, "titles": ["x"] * 301}).status_code == 400
    assert post(client, {**STATS, "titles": ["y" * 151]}).status_code == 400
    assert post(client, {**STATS, "coffee_chats": "lots"}).status_code == 400
    assert post(client, {**STATS, "jargon": ["circle back"]}).status_code == 400
    big = client.post("/api/copy", data="{" + " " * (70 * 1024) + "}", content_type="application/json", environ_base={"REMOTE_ADDR": "5.5.5.5"})
    assert big.status_code in (400, 413)
    assert called == []


def test_retry_is_skipped_when_the_first_call_used_the_time_budget(client, monkeypatch):
    calls = []
    clock = iter([0.0, 16.0, 16.0, 16.0])
    monkeypatch.setattr(idx, "monotonic", lambda: next(clock))
    def bad(stats, problems=None):
        calls.append(1)
        c = fallback_copy(stats)
        c["coffee_chats"]["headline"] = "43 chats"
        return c
    monkeypatch.setattr(idx, "generate_copy", bad)
    assert post(client, STATS).get_json()["source"] == "mixed"
    assert len(calls) == 1


def test_each_copy_request_logs_source_and_problem_count_without_content(client, monkeypatch, capsys):
    monkeypatch.setattr(idx, "generate_copy", lambda s, problems=None: fallback_copy(s))
    post(client, STATS)
    out = capsys.readouterr().out
    assert '"event": "copy"' in out and '"source": "claude"' in out
    assert "Lunch @ Chou" not in out


def test_anthropic_client_has_short_timeout_and_one_retry(monkeypatch):
    from api import _claude_copy
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test-key")
    monkeypatch.setattr(_claude_copy, "_client", None)
    c = _claude_copy._get_client()
    assert c.timeout == 20 and c.max_retries == 1


def test_cr_m6_rate_limiter_forgets_idle_ips(monkeypatch):
    # One deque per IP forever would grow without bound on a warm instance; idle IPs are swept.
    clock = [1000.0]
    monkeypatch.setattr(idx.time, "monotonic", lambda: clock[0])
    for i in range(idx.MAX_TRACKED_IPS + 1):
        idx._rate_limited(f"10.0.{i // 256}.{i % 256}")
    clock[0] += idx.RATE_WINDOW + 1
    idx._rate_limited("9.9.9.9")
    assert len(idx._hits) <= 1


def test_career_genre_must_be_a_known_persona(client, monkeypatch):
    monkeypatch.setattr(idx, "generate_copy", lambda stats, problems=None: fallback_copy(stats))
    ok = {**STATS, "career_genre": {"genre": "deck_doctor", "share_pct": 58, "runner_up": "garage_genius"}}
    assert post(client, ok).status_code == 200
    for bad in ({"genre": "consulting", "share_pct": 58}, {"genre": "deck_doctor", "share_pct": 58, "runner_up": "ceo"},
                {"genre": "deck_doctor", "share_pct": 58, "runner_up": 3}):
        assert post(client, {**STATS, "career_genre": bad}).status_code == 400, bad


def test_fallback_career_card_riffs_on_the_persona_without_repeating_its_name():
    # The name is already drawn big above the copy; a headline repeating it read as "The Garage Genius / The Garage Genius".
    c = fallback_copy({**STATS, "career_genre": {"genre": "spreadsheet_sniper", "share_pct": 40, "runner_up": "garage_genius"}})
    assert c["career_genre"]["headline"] != "The Spreadsheet Sniper"
    assert "Superdays" in c["career_genre"]["body"] and "The Garage Genius" in c["career_genre"]["body"]


def test_persona_lists_match_between_browser_and_server():
    # The browser scores personas and the server validates and names them; the two lists must never drift.
    import pathlib, re
    from api._personas import PERSONAS
    js = (pathlib.Path(__file__).resolve().parents[2] / "public/js/stats/archetype.js").read_text()
    assert dict(re.findall(r'^  (\w+): \{\n    name: "([^"]+)"', js, re.M)) == PERSONAS


def test_f9_totals_must_be_known_numeric_fields(client, monkeypatch):
    # Codex F9: totals was any dict, so a request could carry a huge string past every bound into the email regex.
    monkeypatch.setattr(idx, "generate_copy", lambda s, problems=None: fallback_copy(s))
    for bad in ({"events": "x" * 50000}, {"surprise": 1}, {"events": 1, "meeting_hours": [1]}):
        assert post(client, {**STATS, "totals": bad}).status_code == 400, bad
    assert post(client, {**STATS, "totals": {"events": 900, "meeting_hours": 610.5, "sent_emails": None}}).status_code == 200


def test_f9_no_string_anywhere_in_the_body_is_longer_than_a_title(client, monkeypatch):
    monkeypatch.setattr(idx, "generate_copy", lambda s, problems=None: fallback_copy(s))
    long = "a" * 5000
    assert post(client, {**STATS, "busiest_week": {"hours": 3, "week_of": long}}).status_code == 400


def test_f2_an_instance_caps_claude_calls_across_all_ips(client, monkeypatch):
    # Codex F2: limits were per IP only, so many IPs could spend the Claude key freely. Past the shared cap a
    # request still gets a full deck, from templates, without calling Claude.
    calls = []
    monkeypatch.setattr(idx, "generate_copy", lambda s, problems=None: calls.append(1) or fallback_copy(s))
    monkeypatch.setattr(idx, "GLOBAL_CLAUDE_LIMIT", 3)
    idx._claude_calls.clear()
    sources = [post(client, STATS, ip=f"10.9.0.{i}").get_json()["source"] for i in range(5)]
    assert sources == ["claude"] * 3 + ["fallback"] * 2
    assert len(calls) == 3
