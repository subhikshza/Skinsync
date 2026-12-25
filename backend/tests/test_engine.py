"""Tests for the two core functions. Run with: pytest (from the backend folder)."""
import pytest
from fastapi.testclient import TestClient

from app.engine import Catalog, detect_conflicts
from app.main import app
from app.scheduler import DAYS, build_week

catalog = Catalog()
client = TestClient(app)

RETINOL = "minimalist-retinol-03-serum"
GLYCOLIC = "minimalist-glycolic-acid-8-toner"
VITC = "minimalist-vitamin-c-10-serum"
NIACINAMIDE = "minimalist-niacinamide-10-serum"
SAL_SERUM = "minimalist-salicylic-acid-2-serum"
SAL_WASH = "minimalist-salicylic-lha-2-cleanser"
BP_WASH = "dermaco-benzoyl-peroxide-face-wash"
SUNSCREEN = "minimalist-spf-50-sunscreen"
MOISTURIZER = "minimalist-vitamin-b5-10-moisturizer"
GENTLE_WASH = "minimalist-b12-oat-gentle-cleanser"


def shelf(*ids):
    return [catalog.products[i] for i in ids]


def days_with(routine, product_id, slot):
    return [d.day for d in routine.days
            if any(s.product_id == product_id for s in getattr(d, slot))]


# ---------- data ----------

def test_catalog_size_and_sources():
    assert len(catalog.products) >= 25
    assert all(p.source_url.startswith("https://") for p in catalog.products.values())
    assert all(r.source_url.startswith("https://") for r in catalog.rules.conflicts)


# ---------- detect_conflicts ----------

def test_retinol_and_glycolic_conflict():
    found = detect_conflicts(shelf(RETINOL, GLYCOLIC), catalog)
    assert [c.rule_id for c in found] == ["R1"]
    assert found[0].severity == "high"


def test_niacinamide_and_vitamin_c_is_only_a_myth_note():
    found = detect_conflicts(shelf(NIACINAMIDE, VITC), catalog)
    assert [c.type for c in found] == ["myth"]
    assert found[0].severity == "info"


def test_salicylic_face_wash_is_relaxed_but_serum_is_not():
    wash = detect_conflicts(shelf(RETINOL, SAL_WASH), catalog)[0]
    serum = detect_conflicts(shelf(RETINOL, SAL_SERUM), catalog)[0]
    assert wash.wash_off and wash.severity == "info"
    assert not serum.wash_off and serum.severity == "medium"


def test_no_conflict_between_basics():
    assert detect_conflicts(shelf(GENTLE_WASH, MOISTURIZER, SUNSCREEN), catalog) == []


# ---------- build_week ----------

@pytest.mark.parametrize("level", ["beginner", "regular"])
def test_retinol_and_glycolic_never_share_a_night(level):
    r = build_week(shelf(RETINOL, GLYCOLIC, MOISTURIZER, SUNSCREEN), level, catalog)
    assert not set(days_with(r, RETINOL, "pm")) & set(days_with(r, GLYCOLIC, "pm"))


def test_retinol_is_never_in_the_morning():
    r = build_week(shelf(RETINOL, VITC, SUNSCREEN), "regular", catalog)
    assert days_with(r, RETINOL, "am") == []
    assert days_with(r, VITC, "pm") == []            # vitamin C stays in the AM
    assert days_with(r, VITC, "am") == DAYS          # and can be daily


def test_beginner_retinol_is_capped_and_not_two_nights_running():
    r = build_week(shelf(RETINOL, MOISTURIZER, SUNSCREEN), "beginner", catalog)
    nights = [DAYS.index(d) for d in days_with(r, RETINOL, "pm")]
    assert len(nights) == 3
    assert all((n + 1) % 7 not in nights for n in nights)      # also checks Sun -> Mon


def test_regular_retinol_can_be_nightly():
    r = build_week(shelf(RETINOL, SUNSCREEN), "regular", catalog)
    assert len(days_with(r, RETINOL, "pm")) == 7


def test_salicylic_serum_and_retinol_are_on_different_days():
    r = build_week(shelf(RETINOL, SAL_SERUM, SUNSCREEN), "beginner", catalog)
    sal_days = set(days_with(r, SAL_SERUM, "am")) | set(days_with(r, SAL_SERUM, "pm"))
    assert sal_days and not sal_days & set(days_with(r, RETINOL, "pm"))


def test_benzoyl_peroxide_wash_is_kept_away_from_retinol():
    r = build_week(shelf(RETINOL, BP_WASH, SUNSCREEN), "beginner", catalog)
    assert days_with(r, BP_WASH, "pm") == []
    assert days_with(r, BP_WASH, "am") == DAYS


def test_sunscreen_is_last_step_every_morning():
    r = build_week(shelf(GENTLE_WASH, VITC, MOISTURIZER, SUNSCREEN), "beginner", catalog)
    assert all(d.am[-1].type == "sunscreen" for d in r.days)
    assert all(d.am[0].type == "cleanser" for d in r.days)


def test_warning_when_no_sunscreen_with_retinol():
    r = build_week(shelf(RETINOL, MOISTURIZER), "beginner", catalog)
    assert any("sunscreen" in w for w in r.warnings)


def test_every_real_conflict_gets_a_resolution():
    r = build_week(shelf(RETINOL, GLYCOLIC, VITC, SAL_SERUM, BP_WASH, SUNSCREEN),
                   "beginner", catalog)
    assert all(c.resolved_how for c in r.conflicts)


def test_same_input_gives_same_output():
    ids = shelf(RETINOL, GLYCOLIC, VITC, SUNSCREEN)
    assert build_week(ids, "beginner", catalog) == build_week(ids, "beginner", catalog)


def test_duplicate_salicylic_serums_are_flagged_when_scheduled_together():
    first, second = "dermaco-sali-cinamide-serum", "pilgrim-salicylic-niacinamide-serum"
    result = client.post("/api/routines/generate", json={"product_ids": [first, second, SUNSCREEN]})
    assert result.status_code == 200
    body = result.json()
    shared = [f"{day['day']} {slot.upper()}" for day in body["days"] for slot in ("am", "pm")
              if {first, second} <= {item["product_id"] for item in day[slot]}]
    assert shared
    warning = next(w for w in body["warnings"] if "both list" in w)
    assert "Salicylic Acid" in warning and all(day in warning for day in shared)
    assert "do not necessarily mean" in warning
    duplicate = next(d for d in body["duplicate_active_warnings"] if d["message"] == warning)
    assert "Salicylic Acid" in duplicate["ingredients"]
    assert duplicate["overlaps"] == shared
    assert len(duplicate["products"]) == 2


def test_duplicate_supporting_ingredients_do_not_trigger_warning():
    result = build_week(shelf("dotkey-barrier-repair-moisturizer", "ponds-super-light-gel"),
                        "beginner", catalog)
    assert not any("both list" in w for w in result.warnings)


def test_duplicate_active_is_not_flagged_when_products_are_on_different_days():
    first = catalog.products["minimalist-retinol-03-serum"]
    # A retinol plus AHA has an existing rule forcing different days; the AHA
    # also lists retinol here to exercise overlap detection after scheduling.
    acid = catalog.products[GLYCOLIC].model_copy(update={"actives": ["glycolic-acid", "retinol"]})
    result = build_week([first, acid], "beginner", catalog)
    assert not any("both list Retinol" in w for w in result.warnings)


# ---------- API ----------

def test_api_generate_and_errors():
    ok = client.post("/api/routines/generate",
                     json={"product_ids": [RETINOL, GLYCOLIC, SUNSCREEN], "level": "beginner"})
    assert ok.status_code == 200 and len(ok.json()["days"]) == 7
    assert client.post("/api/routines/generate", json={"product_ids": ["nope"]}).status_code == 404
    assert client.post("/api/routines/generate", json={"product_ids": []}).status_code == 422
    assert client.get("/api/products", params={"brand": "Minimalist"}).json()
    assert len(client.get("/api/rules").json()["conflicts"]) == 7


def test_face_wash_that_clashes_in_both_routines_is_left_out_with_a_warning():
    # Benzoyl peroxide wash clashes with vitamin C (AM) and retinol (PM).
    r = build_week(shelf(RETINOL, VITC, BP_WASH, SUNSCREEN), "beginner", catalog)
    assert days_with(r, BP_WASH, "am") == [] and days_with(r, BP_WASH, "pm") == []
    assert any("Benzoyl Peroxide" in w for w in r.warnings)
    assert all("left out" in c.resolved_how for c in r.conflicts if BP_WASH in (c.product_a, c.product_b))


# ---------- survey products (Dec 2026) ----------

def test_plum_green_tea_toner_is_an_aha_and_clashes_with_retinol():
    toner = catalog.products["plum-green-tea-alcohol-free-toner"]
    assert "aha" in catalog.families_of(toner)
    found = detect_conflicts(shelf(RETINOL, "plum-green-tea-alcohol-free-toner"), catalog)
    assert any(c.severity in ("high", "medium") for c in found)


def test_retinal_eye_cream_is_night_only_and_kept_away_from_acids():
    eye = "minimalist-vitamin-k-retinal-eye-cream"
    r = build_week(shelf(eye, GLYCOLIC, SUNSCREEN, MOISTURIZER), "beginner", catalog)
    assert not days_with(r, eye, "am")
    assert not set(days_with(r, eye, "pm")) & set(days_with(r, GLYCOLIC, "pm"))
    # eye cream goes after serums and before moisturizer
    for d in r.days:
        types = [s.type for s in d.pm]
        if "eye_cream" in types and "moisturizer" in types:
            assert types.index("eye_cream") < types.index("moisturizer")


def test_salicylic_face_wash_with_retinol_is_relaxed_because_it_washes_off():
    found = detect_conflicts(shelf(RETINOL, "dotkey-cica-calming-face-wash"), catalog)
    assert found and all(c.severity == "info" and c.wash_off for c in found)


def test_vitamin_c_of_unknown_form_still_counts_as_vitamin_c():
    sun = catalog.products["foxtale-glow-sunscreen-vitc-niacinamide"]
    assert "vitamin_c" in catalog.families_of(sun)


def test_hidden_acids_in_names_that_do_not_say_acid():
    fam = lambda pid: catalog.families_of(catalog.products[pid])
    assert {"aha", "bha"} <= fam("minimalist-tranexamic-3-serum")
    assert "aha" in fam("dotkey-mango-detan-face-wash")
    assert "bha" in fam("minimalist-pha-3-toner")


def test_peel_and_retinoid_cream_are_night_treatments_on_different_nights():
    peel, cream = "minimalist-aha-pha-bha-32-peel", "minimalist-granactive-retinoid-2-cream"
    r = build_week(shelf(peel, cream, SUNSCREEN, MOISTURIZER), "beginner", catalog)
    assert not days_with(r, peel, "am") and not days_with(r, cream, "am")
    assert not set(days_with(r, peel, "pm")) & set(days_with(r, cream, "pm"))


def test_wishcare_and_dermaco_label_checks():
    fam = lambda pid: catalog.families_of(catalog.products[pid])
    # TXA shot hides glycolic + lactic acid, so it is a night product.
    assert "aha" in fam("wishcare-txa-dark-spot-shot")
    r = build_week(shelf("wishcare-txa-dark-spot-shot", SUNSCREEN, MOISTURIZER), "beginner", catalog)
    assert not days_with(r, "wishcare-txa-dark-spot-shot", "am")
    # Brand page shows no AHA in the NMF gel (citric acid is only a buffer).
    assert "aha" not in fam("wishcare-213-nmf-water-gel")
    # Retinoid serums with a minor vitamin C antioxidant stay night-only retinoids.
    assert fam("dermaco-0-3-retinol-serum") == {"retinoid"}
    assert fam("wishcare-cellular-reset-retinal-shot") == {"retinoid", "niacinamide"}
    # Derma Co peel is a treatment with both acid families.
    assert {"aha", "bha"} <= fam("dermaco-30-aha-2-bha-peel")


def test_plum_hyphen_vilvah_label_checks():
    fam = lambda pid: catalog.families_of(catalog.products[pid])
    assert fam("plum-1-retinol-bakuchiol-serum") == {"retinoid"}       # retinyl palmitate
    assert "aha" in fam("plum-green-tea-night-gel")                    # glycolic in a night gel
    assert "retinoid" not in fam("hyphen-double-shot-radiance-serum")  # bakuchiol is not a retinoid
    assert {"aha", "bha"} <= fam("hyphen-aha-bha-exfoliating-cleanser")
    assert fam("vilvah-rose-water-toner") == set()


def test_vitamin_c_face_wash_is_used_at_night_too():
    # R5/R6 are about layering; a rinsed-off vitamin C wash doesn't layer with retinol.
    wash, retinol = "himalaya-vitamin-c-orange-face-wash", "dermaco-0-3-retinol-serum"
    r = build_week(shelf(wash, retinol, SUNSCREEN, MOISTURIZER), "beginner", catalog)
    assert set(days_with(r, retinol, "pm")) <= set(days_with(r, wash, "pm"))
    assert len(days_with(r, wash, "am")) == 7
