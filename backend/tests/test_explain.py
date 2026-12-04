"""Tests for A1. The Gemini call is faked, so these run with no key and no internet."""
import pytest
from fastapi.testclient import TestClient

from app import explain as ex
from app.engine import Catalog
from app.main import app
from app.scheduler import build_week

catalog = Catalog()
client = TestClient(app)
IDS = ["minimalist-retinol-03-serum", "minimalist-glycolic-acid-8-toner",
       "minimalist-vitamin-b5-10-moisturizer", "minimalist-spf-50-sunscreen"]
GOOD = ("Your week keeps retinol and glycolic acid apart. Retinol 0.3% Face Serum is used at "
        "night on Mon, Wed and Fri. Glycolic Acid 8% Exfoliating Liquid is used on Tue and Thu.")


@pytest.fixture
def routine():
    return build_week([catalog.products[i] for i in IDS], "beginner", catalog)


def fake_gemini(monkeypatch, reply=None, error=None):
    def call(facts, api_key, model):
        if error:
            raise error
        return reply
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(ex, "call_gemini", call)


def test_no_key_uses_fallback(monkeypatch, routine):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    out = ex.explain(routine, catalog)
    assert out["source"] == "fallback" and out["fallback_reason"] == "no_api_key"
    assert "Retinol 0.3% Face Serum" in out["explanation"]


def test_good_ai_answer_is_used(monkeypatch, routine):
    fake_gemini(monkeypatch, reply=GOOD)
    out = ex.explain(routine, catalog)
    assert out["source"] == "ai" and out["explanation"] == GOOD


def test_ai_answer_naming_an_ingredient_not_on_the_shelf_is_rejected(monkeypatch, routine):
    fake_gemini(monkeypatch, reply=GOOD + " You could also add benzoyl peroxide for acne.")
    out = ex.explain(routine, catalog)
    assert out["source"] == "fallback" and "benzoyl peroxide" in out["fallback_reason"]


@pytest.mark.parametrize("reply", ["", "word " * 500])
def test_empty_or_too_long_ai_answer_is_rejected(monkeypatch, routine, reply):
    fake_gemini(monkeypatch, reply=reply)
    assert ex.explain(routine, catalog)["source"] == "fallback"


def test_api_error_uses_fallback(monkeypatch, routine):
    fake_gemini(monkeypatch, error=TimeoutError("slow"))
    out = ex.explain(routine, catalog)
    assert out["source"] == "fallback" and out["fallback_reason"].startswith("api_error")


def test_facts_contain_only_the_plan(routine):
    facts = ex.build_facts(routine)
    assert len(facts["products"]) == len(IDS)
    assert set(facts) == {"level", "products", "conflicts", "warnings"}
    assert {"brand", "step"} <= set(facts["products"][0])


def test_fallback_covers_every_real_conflict_and_warning():
    r = build_week([catalog.products[i] for i in IDS[:2]], "beginner", catalog)   # no sunscreen
    text = ex.fallback_text(r)
    assert "different days" in text and "sunscreen" in text


def test_explain_endpoint(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    res = client.post("/api/routines/explain", json={"product_ids": IDS, "level": "beginner"})
    assert res.status_code == 200 and res.json()["source"] == "fallback"


def test_ai_json_answer_is_split_into_sections(monkeypatch, routine):
    reply = ('{"summary": "Your week keeps retinol and glycolic acid apart.", '
             '"points": ["Your Minimalist serum is used at night on Mon, Wed and Fri."], '
             '"heads_up": []}')
    fake_gemini(monkeypatch, reply=reply)
    out = ex.explain(routine, catalog)
    assert out["source"] == "ai"
    assert out["sections"]["points"] == ["Your Minimalist serum is used at night on Mon, Wed and Fri."]


def test_fallback_has_no_rule_codes(routine):
    s = ex.fallback_sections(routine)
    assert s["summary"] and s["points"]
    assert not any("(T1)" in p or "(R1)" in p for p in s["points"])
