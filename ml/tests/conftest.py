"""Made-up rows that only exist to run the code. They go to a temporary folder and are never saved in the project."""

import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from risk_model.dataset import FEATURES, GROUP, LABEL, LEVELS, RULES  # noqa: E402


def made_up_rows(batches: int, learnable: bool = True, seed: int = 1) -> pd.DataFrame:
    random = np.random.default_rng(seed)
    rows = []
    for n in range(batches):
        for _ in range(random.integers(1, 3)):  # some batches were inspected twice
            warmth = random.uniform(0, 30)
            level = LEVELS[int(warmth // 10)] if learnable else LEVELS[random.integers(0, 3)]
            rows.append({
                GROUP: f"batch-{n}", "species": random.choice(["Rastrelliger kanagurta", "Thunnus albacares"]), "histamine_forming": 1,
                "product_condition": "fresh_chilled", "shelf_life_days": 14, "hours_since_catch": random.uniform(1, 90),
                "hours_in_storage": random.uniform(0, 50), "hours_to_first_storage": None if random.random() < 0.2 else random.uniform(0, 9),
                "reading_count": random.integers(0, 9), "last_celsius": warmth, "last_evaluation": None if random.random() < 0.1 else "within",
                "max_celsius": warmth + 1, "monitored_hours": random.uniform(0, 50), "unmonitored_hours": random.uniform(0, 50),
                "mean_celsius": warmth, "min_ice_days": random.uniform(0, 5), "hours_above_reference": random.uniform(0, 5),
                "hours_above_histamine_limit": random.uniform(0, 5), "exceeded_warm_limit": int(warmth > 21), "data_completeness": random.random(),
                "handling_count": random.integers(0, 4), "handling_attention_count": 0, "last_inspection_grade": None,
                "as_of": "2026-01-01T00:00:00Z", RULES: LEVELS[random.integers(0, 3)], LABEL: level,
            })
    return pd.DataFrame(rows)


@pytest.fixture(scope="session")
def approved(tmp_path_factory):
    """One trained model shared by the tests, because training takes a few seconds."""
    from risk_model.train import train

    folder = tmp_path_factory.mktemp("approved")
    made_up_rows(240).to_csv(folder / "training.csv", index=False)
    return folder / "models", train(folder / "training.csv", folder / "models", trees=40)


@pytest.fixture
def one_batch() -> dict:
    """What Laravel sends: real booleans and nulls."""
    row = made_up_rows(1).iloc[0][FEATURES].to_dict()
    return {**{k: (v.item() if hasattr(v, "item") else v) for k, v in row.items()}, "histamine_forming": True, "exceeded_warm_limit": False, "last_celsius": 29.0, "mean_celsius": 29.0, "max_celsius": 30.0, "hours_to_first_storage": None, "last_evaluation": None}
