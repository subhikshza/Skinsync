"""FastAPI app: thin routes that validate input and call the engine."""
import os
from pathlib import Path
from typing import Optional

from dotenv import load_dotenv

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from .engine import Catalog, detect_conflicts
from .explain import explain
from .matcher import match_ingredients
from .models import (Conflict, CustomProduct, MatchRequest, Product, RoutineRequest,
                     Routine, Rules, ShelfRequest)
from .scheduler import build_week

# Read GEMINI_API_KEY from backend/.env (a file that is never pushed to GitHub).
load_dotenv(Path(__file__).resolve().parents[1] / ".env")

app = FastAPI(title="SkinSync API", version="1.0.0",
              description="Conflict checker and weekly routine builder. Not medical advice.")

# The React app runs on a different address, so the browser needs CORS allowed.
# In production ALLOWED_ORIGINS holds the site's address (comma-separated);
# locally it is unset, so any origin is allowed.
ORIGINS = [o.strip() for o in os.getenv("ALLOWED_ORIGINS", "*").split(",") if o.strip()]
app.add_middleware(CORSMiddleware, allow_origins=ORIGINS, allow_methods=["GET", "POST"],
                   allow_headers=["Content-Type"])

catalog = Catalog()          # data files are read once, at startup


def pick(product_ids: list[str], custom: list[CustomProduct] = ()) -> list[Product]:
    """Turn ids into products, plus any user-added ones. Unknown id -> 404 naming it."""
    unique = list(dict.fromkeys(product_ids))          # drop duplicates, keep order
    missing = [i for i in unique if i not in catalog.products]
    if missing:
        raise HTTPException(status_code=404, detail=f"Unknown product id(s): {missing}")
    return [catalog.products[i] for i in unique] + [to_product(c) for c in custom]


def to_product(c: CustomProduct) -> Product:
    """A user-added product becomes a normal Product, so the engine treats it the same."""
    unknown = [a for a in c.actives if a not in catalog.ingredients]
    if unknown:
        raise HTTPException(status_code=422, detail=f"Unknown ingredient id(s): {unknown}")
    return Product(id=c.id, name=c.name, brand=c.brand, brand_origin="user", type=c.type,
                   price_inr=0, actives=list(dict.fromkeys(c.actives)), source_url="user-added")


@app.get("/api/health")
def health():
    return {"status": "ok", "products": len(catalog.products)}


@app.get("/api/products", response_model=list[Product])
def list_products(q: Optional[str] = None, brand: Optional[str] = None,
                  type: Optional[str] = None):
    items = list(catalog.products.values())
    if q:
        items = [p for p in items if q.lower() in f"{p.brand} {p.name}".lower()]
    if brand:
        items = [p for p in items if p.brand.lower() == brand.lower()]
    if type:
        items = [p for p in items if p.type == type]
    return items


@app.get("/api/products/{product_id}")
def get_product(product_id: str):
    product = pick([product_id])[0]
    return {**product.model_dump(), "families": sorted(catalog.families_of(product))}


@app.get("/api/ingredients")
def list_ingredients():
    return list(catalog.ingredients.values())


@app.post("/api/ingredients/match")
def match(body: MatchRequest):
    """Find known ingredients in a pasted ingredient list. The user confirms before use."""
    return {"matches": match_ingredients(body.text, catalog)}


@app.get("/api/rules", response_model=Rules)
def get_rules():
    return catalog.rules


@app.post("/api/conflicts/check", response_model=list[Conflict])
def check_conflicts(body: ShelfRequest):
    return detect_conflicts(pick(body.product_ids, body.custom_products), catalog)


@app.post("/api/routines/generate", response_model=Routine)
def generate_routine(body: RoutineRequest):
    return build_week(pick(body.product_ids, body.custom_products), body.level, catalog)


@app.post("/api/routines/explain")
def explain_routine(body: RoutineRequest):
    """A1: the same routine, explained in simple words (AI, with a plain fallback)."""
    routine = build_week(pick(body.product_ids, body.custom_products), body.level, catalog)
    return explain(routine, catalog)
