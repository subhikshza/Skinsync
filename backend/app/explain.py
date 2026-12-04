"""A1: explain a routine in simple words.

The rule engine has already made every decision. This module only turns the
finished plan into friendly text. The LLM gets the plan as JSON and is told
to use nothing else. If anything goes wrong, a plain template is used instead.
"""
import json
import os
import re

import httpx

from .engine import Catalog
from .models import Routine

GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
DEFAULT_MODEL = "gemini-3.1-flash-lite"
MAX_CHARS = 1800

SYSTEM_PROMPT = (
    "You explain a weekly skincare plan to a beginner. "
    "Use ONLY the facts in the JSON you are given. "
    "Do not add any ingredient, product, rule, tip or medical advice that is not in the JSON. "
    "Do not change any day, time or limit. "
    "Plain, warm, simple English. Refer to products by brand and step, like "
    "'your Plum moisturiser', not by their full names. No markdown. "
    "Reply with JSON only, in this shape: "
    '{"summary": "one short sentence about the whole week", '
    '"points": ["2 to 4 short sentences, one per product that is not used every day, '
    'saying when it is used and why"], '
    '"heads_up": ["one short sentence per conflict that was handled and per warning; '
    'empty list if none"]}. '
    "Each sentence at most 25 words."
)

# Steps by product type, for friendlier wording ("your Plum moisturiser").
STEP_NAMES = {"cleanser": "face wash", "toner": "toner", "serum": "serum",
              "treatment": "treatment", "eye_cream": "eye cream",
              "moisturizer": "moisturiser", "sunscreen": "sunscreen"}

# Words that name an ingredient family. Used by the guard below.
FAMILY_WORDS = {
    "retinoid": ["retinoid", "retinol", "vitamin a"],
    "aha": ["aha", "alpha hydroxy", "glycolic", "lactic", "mandelic"],
    "bha": ["bha", "beta hydroxy", "salicylic"],
    "vitamin_c": ["vitamin c", "ascorbic", "ascorbyl"],
    "benzoyl_peroxide": ["benzoyl peroxide"],
    "niacinamide": ["niacinamide", "vitamin b3"],
}


def _product_info(routine: Routine) -> dict:
    """product_id -> (brand, step name), read from the scheduled days."""
    info = {}
    for day in routine.days:
        for s in day.am + day.pm:
            info[s.product_id] = (s.brand, STEP_NAMES.get(s.type, s.type))
    return info


def _plain(reason: str) -> str:
    """'Night only (T1)' -> 'Night only': rule ids help the code, not the reader."""
    return re.sub(r"\s*\([A-Z]\d+\)", "", reason).strip()


def build_facts(routine: Routine) -> dict:
    """The only information the LLM is allowed to use."""
    info = _product_info(routine)
    return {
        "level": routine.level,
        "products": [
            {"product": p.name,
             "brand": info.get(p.product_id, ("", ""))[0],
             "step": info.get(p.product_id, ("", ""))[1],
             "when": " and ".join(p.slots) or "not used",
             "days": "every day" if len(p.days) == 7 else ", ".join(p.days) or "none",
             "why": p.reasons}
            for p in routine.plan
        ],
        "conflicts": [
            {"between": [c.product_a_name, c.product_b_name],
             "kind": c.type, "why": c.explanation, "what_was_done": c.resolved_how}
            for c in routine.conflicts
        ],
        "warnings": routine.warnings,
    }


def fallback_sections(routine: Routine) -> dict:
    """Plain explanation built from the plan, with no AI involved."""
    info = _product_info(routine)
    when = {("AM",): "in the morning", ("PM",): "at night", ("AM", "PM"): "morning and night"}
    daily = [p for p in routine.plan if p.slots and len(p.days) == 7]
    some = [p for p in routine.plan if p.slots and len(p.days) < 7]
    unused = [p for p in routine.plan if not p.slots]

    summary = (f"Your week uses {len(routine.plan) - len(unused)} products: "
               f"{len(daily)} every day and {len(some)} only on some days.")
    points = []
    if daily:
        steps = [info.get(p.product_id, ("", p.name))[1] for p in daily]
        points.append("Every day: your " + ", ".join(dict.fromkeys(steps)) + ".")
    for p in some:
        reasons = ". ".join(_plain(r) for r in p.reasons)
        points.append(f"{p.name}: {when.get(tuple(p.slots), ' and '.join(p.slots))} on "
                      f"{', '.join(p.days)}." + (f" {reasons}." if reasons else ""))
    for p in unused:
        points.append(f"{p.name} is not in the plan. {'. '.join(_plain(r) for r in p.reasons)}.")

    heads_up = [f"{c.product_a_name} and {c.product_b_name}: {c.explanation} "
                f"{c.resolved_how or ''}".strip()
                for c in routine.conflicts if c.severity != "info"]
    heads_up += routine.warnings
    return {"summary": summary, "points": points, "heads_up": heads_up}


def join_sections(sections: dict) -> str:
    return " ".join([sections["summary"], *sections["points"], *sections["heads_up"]]).strip()


def fallback_text(routine: Routine) -> str:
    return join_sections(fallback_sections(routine))


def parse_ai(text: str) -> dict:
    """The model is asked for JSON. If it sends plain text instead, show it as one summary."""
    cleaned = re.sub(r"^```(?:json)?|```$", "", text.strip()).strip()
    try:
        data = json.loads(cleaned)
        sections = {"summary": str(data.get("summary", "")).strip(),
                    "points": [str(x).strip() for x in data.get("points", []) if str(x).strip()][:5],
                    "heads_up": [str(x).strip() for x in data.get("heads_up", []) if str(x).strip()][:5]}
        if sections["summary"]:
            return sections
    except (ValueError, AttributeError, TypeError):
        pass
    return {"summary": text.strip(), "points": [], "heads_up": []}


def guard_problem(text: str, facts: dict, catalog: Catalog):
    """Return a reason string if the AI text breaks the rules, else None.

    The check: the text must not name an ingredient or ingredient family that
    does not appear anywhere in the facts. This catches the model 'helpfully'
    adding advice about something the user does not own.
    """
    if not text or not text.strip():
        return "empty"
    if len(text) > MAX_CHARS:
        return "too_long"

    facts_text = json.dumps(facts).lower()
    vocabulary = set()
    for ing in catalog.ingredients.values():
        vocabulary.update([ing.name.lower(), ing.id.replace("-", " "), *[a.lower() for a in ing.aliases]])
    for words in FAMILY_WORDS.values():
        vocabulary.update(words)

    lowered = text.lower()
    for term in sorted(vocabulary):
        mentioned = re.search(rf"\b{re.escape(term)}\b", lowered)
        if mentioned and term not in facts_text:
            return f"mentions '{term}', which is not in the plan"
    return None


def call_gemini(facts: dict, api_key: str, model: str) -> str:
    """One HTTP call to the Gemini API. Raises on any network or API error."""
    body = {
        "system_instruction": {"parts": [{"text": SYSTEM_PROMPT}]},
        "contents": [{"parts": [{"text": json.dumps(facts, ensure_ascii=False)}]}],
        "generationConfig": {"temperature": 0.2, "maxOutputTokens": 500,
                             "responseMimeType": "application/json"},
    }
    response = httpx.post(GEMINI_URL.format(model=model), json=body, timeout=20,
                          headers={"x-goog-api-key": api_key})   # key in a header, never in the URL
    response.raise_for_status()
    return response.json()["candidates"][0]["content"]["parts"][0]["text"].strip()


def explain(routine: Routine, catalog: Catalog) -> dict:
    """Try the LLM. Fall back to the template if there is no key, an error, or a bad answer."""
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    model = os.getenv("GEMINI_MODEL", DEFAULT_MODEL).strip() or DEFAULT_MODEL
    facts = build_facts(routine)

    def fallback(reason: str) -> dict:
        sections = fallback_sections(routine)
        return {"explanation": join_sections(sections), "sections": sections,
                "source": "fallback", "fallback_reason": reason, "model": None}

    if not api_key:
        return fallback("no_api_key")
    try:
        text = call_gemini(facts, api_key, model)
    except Exception as error:                       # timeout, bad key, quota, bad JSON
        return fallback(f"api_error: {type(error).__name__}")

    sections = parse_ai(text)
    readable = join_sections(sections)
    problem = guard_problem(readable, facts, catalog)   # guard checks exactly what the user reads
    if problem:
        return fallback(f"guard: {problem}")
    return {"explanation": readable, "sections": sections, "source": "ai",
            "fallback_reason": None, "model": model}
