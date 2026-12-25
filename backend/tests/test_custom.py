"""Tests for "Other": matching a pasted ingredient list and planning with user-added products."""
from fastapi.testclient import TestClient

from app.engine import Catalog
from app.main import app
from app.matcher import match_ingredients

catalog = Catalog()
client = TestClient(app)


def ids(text):
    return {m["id"] for m in match_ingredients(text, catalog)}


def test_clean_inci_list():
    text = "Aqua, Glycerin, Niacinamide, Zinc PCA, Sodium Hyaluronate, Phenoxyethanol"
    assert ids(text) == {"niacinamide", "zinc-pca", "hyaluronic-acid"}


def test_marketing_text_with_percentages_and_brackets():
    assert ids("Retinol (0.3%) + Q10 in a squalane base") == {"retinol"}


def test_longest_name_wins_no_double_count():
    # "ethyl ascorbic acid" must not also count as plain "ascorbic acid"
    assert ids("Water, 3-O-Ethyl Ascorbic Acid, Ferulic Acid") == {"ethyl-ascorbic-acid"}


def test_typos_are_caught_but_marked_not_exact():
    out = {m["id"]: m for m in match_ingredients("Aqua, Niacinamid, Salicylicacid", catalog)}
    assert set(out) == {"niacinamide", "salicylic-acid"}
    assert not out["niacinamide"]["exact"] and not out["salicylic-acid"]["exact"]


def test_short_words_need_an_exact_match():
    # "lha" is short, so a near miss like "lhb" must not count
    assert ids("Aqua, LHB, Glycerin") == set()


def test_nothing_known():
    assert ids("Aqua, Glycerin, Squalane, Fragrance") == set()


def test_match_endpoint():
    res = client.post("/api/ingredients/match", json={"text": "Aqua, Glycolic Acid, Glycerin"})
    assert res.status_code == 200
    assert [m["id"] for m in res.json()["matches"]] == ["glycolic-acid"]


CUSTOM_RETINOL = {"id": "custom-my-retinol", "name": "My Retinol Serum", "type": "serum",
                  "actives": ["retinol"]}


def test_custom_product_is_planned_like_any_other():
    res = client.post("/api/routines/generate", json={
        "product_ids": ["minimalist-glycolic-acid-8-toner"],
        "custom_products": [CUSTOM_RETINOL], "level": "beginner"})
    assert res.status_code == 200
    body = res.json()
    pair = {"custom-my-retinol", "minimalist-glycolic-acid-8-toner"}
    assert any({c["product_a"], c["product_b"]} == pair for c in body["conflicts"])
    days = {p["product_id"]: set(p["days"]) for p in body["plan"]}
    assert not days["custom-my-retinol"] & days["minimalist-glycolic-acid-8-toner"]


def test_only_custom_products_is_allowed():
    res = client.post("/api/routines/generate", json={"custom_products": [CUSTOM_RETINOL]})
    assert res.status_code == 200


def test_custom_product_with_unknown_ingredient_is_rejected():
    bad = {**CUSTOM_RETINOL, "actives": ["unicorn-extract"]}
    assert client.post("/api/routines/generate", json={"custom_products": [bad]}).status_code == 422


def test_bad_custom_id_is_rejected():
    bad = {**CUSTOM_RETINOL, "id": "minimalist-retinol-03-serum"}
    assert client.post("/api/routines/generate", json={"custom_products": [bad]}).status_code == 422


def test_shelf_limit_counts_both_kinds():
    many = [{**CUSTOM_RETINOL, "id": f"custom-p{i}"} for i in range(15)]
    res = client.post("/api/routines/generate", json={
        "product_ids": ["minimalist-spf-50-sunscreen"], "custom_products": many})
    assert res.status_code == 422


def test_zinc_oxide_is_not_zinc_pca():
    assert ids("Zinc Oxide, Titanium Dioxide") == set()


def test_unmatched_custom_product_is_not_scheduled():
    custom = {**CUSTOM_RETINOL, "actives": []}
    res = client.post("/api/routines/generate", json={"custom_products": [custom]})
    assert res.status_code == 200
    result = res.json()
    assert result["plan"][0]["days"] == []
    assert all(not day["am"] and not day["pm"] for day in result["days"])
    assert any("left out" in warning for warning in result["warnings"])


def test_custom_product_with_confirmed_ingredients_warns_about_limits():
    result = client.post("/api/routines/generate", json={"custom_products": [CUSTOM_RETINOL]}).json()
    assert any("unrecognized" in warning for warning in result["warnings"])
