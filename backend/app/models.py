"""Data shapes used across the app.

Pydantic checks every JSON file and every API request against these models,
so a typo in a data file fails at startup instead of in front of a user.
"""
from typing import Literal, Optional

from pydantic import BaseModel, Field, model_validator

Family = Literal[
    "retinoid", "aha", "bha", "vitamin_c", "benzoyl_peroxide", "niacinamide", "none"
]
ProductType = Literal["cleanser", "toner", "serum", "treatment", "eye_cream", "moisturizer",
                      "sunscreen"]
Slot = Literal["AM", "PM"]
Level = Literal["beginner", "regular"]


# ---------- data files ----------

class Ingredient(BaseModel):
    id: str
    name: str
    family: Family
    aliases: list[str] = []


class Product(BaseModel):
    id: str
    name: str
    brand: str
    brand_origin: str
    type: ProductType
    price_inr: Optional[int]
    actives: list[str]          # ingredient ids
    source_url: str
    note: Optional[str] = None


class ConflictRule(BaseModel):
    id: str
    family_a: Family
    family_b: Family
    type: Literal["irritation", "deactivation", "myth"]
    severity: Literal["high", "medium", "info"]
    resolution: Literal["separate_days", "separate_slots", "none"]
    skip_if_wash_off: bool
    explanation: str
    source_title: str
    source_url: str


class TimingRule(BaseModel):
    id: str
    family: Family
    allowed_slots: list[Slot]
    max_days_per_week: dict[Level, int]
    no_consecutive_days: dict[Level, bool]
    needs_sunscreen: bool
    explanation: str
    source_title: str
    source_url: str


class Rules(BaseModel):
    conflicts: list[ConflictRule]
    timing: list[TimingRule]


# ---------- API requests ----------

class CustomProduct(BaseModel):
    """A product the user added by pasting its ingredient list.

    Lives only in the user's browser; the server never stores it.
    `actives` are ingredient ids the user confirmed.
    """
    id: str = Field(pattern=r"^custom-[a-z0-9-]{1,60}$")
    name: str = Field(min_length=1, max_length=80)
    brand: str = Field(default="Added by you", max_length=40)
    type: ProductType
    actives: list[str] = Field(default=[], max_length=20)


class ShelfRequest(BaseModel):
    product_ids: list[str] = Field(default=[], max_length=15)
    custom_products: list[CustomProduct] = Field(default=[], max_length=15)

    @model_validator(mode="after")
    def shelf_size(self):
        total = len(self.product_ids) + len(self.custom_products)
        if not 1 <= total <= 15:
            raise ValueError("A shelf needs between 1 and 15 products.")
        return self


class MatchRequest(BaseModel):
    text: str = Field(min_length=1, max_length=5000)


class RoutineRequest(ShelfRequest):
    level: Level = "beginner"


# ---------- API responses ----------

class Conflict(BaseModel):
    rule_id: str
    product_a: str               # product id
    product_b: str
    product_a_name: str
    product_b_name: str
    type: str
    severity: str                # may be downgraded to "info" for a face wash
    resolution: str
    explanation: str
    source_title: str
    source_url: str
    wash_off: bool = False       # True when the rule was relaxed for a cleanser
    resolved_how: Optional[str] = None   # filled in by the scheduler


class Step(BaseModel):
    product_id: str
    name: str
    brand: str
    type: ProductType
    order: int


class Day(BaseModel):
    day: str
    am: list[Step]
    pm: list[Step]


class PlanItem(BaseModel):
    """One line per product: when it is used and why."""
    product_id: str
    name: str
    slots: list[Slot]
    days: list[str]
    reasons: list[str]


class DuplicateActiveWarning(BaseModel):
    ingredients: list[str]
    products: list[str]
    overlaps: list[str]
    message: str


class Routine(BaseModel):
    level: Level
    days: list[Day]
    plan: list[PlanItem]
    conflicts: list[Conflict]
    warnings: list[str]
    duplicate_active_warnings: list[DuplicateActiveWarning] = Field(default_factory=list)
