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
    "Write plain, simple English in short sentences. No markdown, no lists, at most 150 words. "
    "Start with one sentence that sums up the week. Then say why the main products are on "
    "the days they are on. End with any warnings from the JSON."
)

# Words that name an ingredient family. Used by the guard below.
FAMILY_WORDS = {
    "retinoid": ["retinoid", "retinol", "vitamin a"],
    "aha": ["aha", "alpha hydroxy", "glycolic", "lactic", "mandelic"],
    "bha": ["bha", "beta hydroxy", "salicylic"],
    "vitamin_c": ["vitamin c", "ascorbic", "ascorbyl"],
    "benzoyl_peroxide": ["benzoyl peroxide"],
    "niacinamide": ["niacinamide", "vitamin b3"],
}


def build_facts(routine: Routine) -> dict:
    """The only information the LLM is allowed to use."""
    return {
        "level": routine.level,
        "products": [
            {"product": p.name,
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


def fallback_text(routine: Routine) -> str:
    """Plain explanation built from the plan, with no AI involved."""
    lines = []
    for p in routine.plan:
        if not p.slots:
            lines.append(f"{p.name} is not in the plan. {'. '.join(p.reasons)}.")
        elif len(p.days) < 7:
            lines.append(f"{p.name}: {' and '.join(p.slots)} on {', '.join(p.days)}. "
                         f"{'. '.join(p.reasons)}.")
    daily = [p.name for p in routine.plan if p.slots and len(p.days) == 7]
    if daily:
        lines.append("Used every day: " + "; ".join(daily) + ".")
    for c in routine.conflicts:
        if c.severity != "info":
            lines.append(f"{c.product_a_name} and {c.product_b_name}: {c.explanation} "
                         f"{c.resolved_how}")
    lines.extend(routine.warnings)
    return " ".join(lines)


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
        "generationConfig": {"temperature": 0.2, "maxOutputTokens": 400},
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
        return {"explanation": fallback_text(routine), "source": "fallback",
                "fallback_reason": reason, "model": None}

    if not api_key:
        return fallback("no_api_key")
    try:
        text = call_gemini(facts, api_key, model)
    except Exception as error:                       # timeout, bad key, quota, bad JSON
        return fallback(f"api_error: {type(error).__name__}")

    problem = guard_problem(text, facts, catalog)
    if problem:
        return fallback(f"guard: {problem}")
    return {"explanation": text, "source": "ai", "fallback_reason": None, "model": model}
