"""The columns the model learns from, and the checks a training file has to pass."""

from __future__ import annotations

import hashlib
from pathlib import Path

import pandas as pd

LEVELS = ["low", "moderate", "high"]
GROUP = "batch_uuid"
LABEL = "label"
RULES = "rules_level"

NUMERIC = [
    "histamine_forming",
    "shelf_life_days",
    "hours_since_catch",
    "hours_in_storage",
    "hours_to_first_storage",
    "reading_count",
    "last_celsius",
    "max_celsius",
    "mean_celsius",
    "monitored_hours",
    "unmonitored_hours",
    "min_ice_days",
    "hours_above_reference",
    "hours_above_histamine_limit",
    "exceeded_warm_limit",
    "data_completeness",
    "handling_count",
    "handling_attention_count",
]
CATEGORICAL = ["species", "product_condition", "last_evaluation", "last_inspection_grade"]
FEATURES = NUMERIC + CATEGORICAL

# Enough to hold out a test set in which every level is still represented. These are working
# minimums, not a guarantee of a good model: the approval test in train.py decides that.
MIN_BATCHES = 200
MIN_BATCHES_PER_LEVEL = 30


class NotEnoughData(Exception):
    """The file is valid, but too small to train and judge a model honestly."""


class InvalidData(Exception):
    """The file is not something the export command produces."""


def load(path: Path) -> pd.DataFrame:
    if not path.exists():
        raise InvalidData(f"{path} does not exist. Run: php artisan catchtrace:export-training-data")
    try:
        frame = pd.read_csv(path)
    except pd.errors.EmptyDataError:
        raise NotEnoughData("There are no verified inspections yet.") from None
    missing = [c for c in [GROUP, *FEATURES, RULES, LABEL] if c not in frame.columns]
    if missing:
        raise InvalidData(f"Missing columns: {', '.join(missing)}.")
    unknown = set(frame[LABEL]) - set(LEVELS) | set(frame[RULES]) - set(LEVELS)
    if unknown:
        raise InvalidData(f"Unknown risk levels: {', '.join(map(str, sorted(unknown, key=str)))}.")
    return frame


def require_enough(frame: pd.DataFrame) -> None:
    batches = frame[GROUP].nunique()
    if batches < MIN_BATCHES:
        raise NotEnoughData(f"{batches} batches have verified inspections. At least {MIN_BATCHES} are needed.")
    per_level = frame.groupby(LABEL)[GROUP].nunique().reindex(LEVELS, fill_value=0)
    short = [f"{level} ({count})" for level, count in per_level.items() if count < MIN_BATCHES_PER_LEVEL]
    if short:
        raise NotEnoughData(f"Every risk level needs at least {MIN_BATCHES_PER_LEVEL} batches. Too few: {', '.join(short)}.")


def as_features(rows: pd.DataFrame | list[dict]) -> pd.DataFrame:
    """The same conversion for training files and for live requests, so the two cannot drift apart."""
    frame = pd.DataFrame(rows).reindex(columns=FEATURES)
    for column in NUMERIC:
        frame[column] = pd.to_numeric(frame[column], errors="coerce").astype(float)
    for column in CATEGORICAL:
        frame[column] = frame[column].astype(object).where(frame[column].notna(), "none").astype(str)
    return frame


def fingerprint(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()
