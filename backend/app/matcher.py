"""Finds known ingredients in an ingredient list the user pasted.

No AI here. Two passes over the text:
  1. exact: every known name and alias, longest first, so "ethyl ascorbic acid"
     is not also counted as "ascorbic acid";
  2. fuzzy: catches small typos ("niacinamid", "salicylicacid") with difflib.
The user always confirms the result before it is used.
"""
import re
from difflib import SequenceMatcher

from .engine import Catalog

FUZZY_CUTOFF = 0.88      # how close a typo must be (1.0 = identical)
MIN_FUZZY_LEN = 6        # short words are too easy to confuse, so they need an exact match


def normalise(text: str) -> str:
    text = text.lower().replace("–", "-").replace("—", "-")
    return re.sub(r"[^a-z0-9\- ]+", " ", text)          # drop %, brackets, commas, dots


def match_ingredients(text: str, catalog: Catalog) -> list[dict]:
    clean = normalise(text)

    # Every way of writing each known ingredient.
    terms: list[tuple[str, str]] = []
    for ing in catalog.ingredients.values():
        for t in {ing.name, ing.id.replace("-", " "), *ing.aliases}:
            t = normalise(t).strip()
            if t:
                terms.append((" ".join(t.split()), ing.id))
    terms.sort(key=lambda x: -len(x[0]))

    found: dict[str, dict] = {}
    taken: list[tuple[int, int]] = []                     # text spans already used

    def free(a, b):
        return all(b <= s or a >= e for s, e in taken)

    # Pass 1: exact (whole words only, so "aha" never matches inside another word)
    for term, ing_id in terms:
        for m in re.finditer(rf"(?<![a-z0-9]){re.escape(term)}(?![a-z0-9])", clean):
            if free(m.start(), m.end()):
                taken.append((m.start(), m.end()))
                found.setdefault(ing_id, {"found_as": term, "exact": True})

    # Pass 2: fuzzy, only on words not already matched
    words = [(m.group(), m.start(), m.end()) for m in re.finditer(r"[a-z0-9\-]+", clean)]
    for term, ing_id in terms:
        if ing_id in found or len(term) < MIN_FUZZY_LEN:
            continue
        n = len(term.split())
        for i in range(len(words) - n + 1):
            chunk = words[i:i + n]
            a, b = chunk[0][1], chunk[-1][2]
            phrase = " ".join(w for w, _, _ in chunk)
            if free(a, b) and SequenceMatcher(None, phrase, term).ratio() >= FUZZY_CUTOFF:
                taken.append((a, b))
                found[ing_id] = {"found_as": phrase, "exact": False}
                break
        else:
            # one glued word, e.g. "salicylicacid" for "salicylic acid"
            glued = term.replace(" ", "")
            for w, a, b in words:
                if free(a, b) and len(w) >= MIN_FUZZY_LEN and SequenceMatcher(None, w, glued).ratio() >= FUZZY_CUTOFF:
                    taken.append((a, b))
                    found[ing_id] = {"found_as": w, "exact": False}
                    break

    out = []
    for ing_id, how in found.items():
        ing = catalog.ingredients[ing_id]
        out.append({"id": ing.id, "name": ing.name, "family": ing.family, **how})
    # Strong actives first, then the rest, alphabetically.
    out.sort(key=lambda x: (x["family"] == "none", x["name"]))
    return out
