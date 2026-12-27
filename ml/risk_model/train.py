"""Trains the Random Forest candidate and decides whether it may be used.

    python -m risk_model.train data/training.csv

A model is approved only if, on batches it has never seen, it beats both a majority guess and the
rules that CATCHTRACE uses today. Otherwise the rules stay in charge and the reason is written down.
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import sklearn
from sklearn.compose import ColumnTransformer
from sklearn.dummy import DummyClassifier
from sklearn.ensemble import RandomForestClassifier
from sklearn.inspection import permutation_importance
from sklearn.metrics import accuracy_score, confusion_matrix, precision_recall_fscore_support
from sklearn.model_selection import GridSearchCV, StratifiedGroupKFold
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder

from . import dataset
from .dataset import CATEGORICAL, GROUP, LABEL, LEVELS, NUMERIC, RULES, InvalidData, NotEnoughData, as_features, fingerprint

MODELS = Path(__file__).resolve().parent.parent / "models"
SEED = 2026

# What a candidate must reach on the held-out batches.
MIN_MACRO_F1 = 0.60
MIN_HIGH_RECALL = 0.70
MIN_GAIN_OVER_BASELINE = 0.05


def build(trees: int) -> Pipeline:
    return Pipeline([
        ("columns", ColumnTransformer([
            ("numbers", "passthrough", NUMERIC),
            ("names", OneHotEncoder(handle_unknown="infrequent_if_exist", min_frequency=5, sparse_output=False), CATEGORICAL),
        ])),
        ("forest", RandomForestClassifier(n_estimators=trees, class_weight="balanced", random_state=SEED, n_jobs=2)),
    ])


def split(frame: pd.DataFrame) -> tuple[np.ndarray, np.ndarray]:
    """One fifth of the batches is held out. All inspections of one batch stay on the same side."""
    folds = StratifiedGroupKFold(n_splits=5, shuffle=True, random_state=SEED)
    return next(folds.split(frame, frame[LABEL], frame[GROUP]))


def score(truth, predicted) -> dict:
    precision, recall, f1, support = precision_recall_fscore_support(truth, predicted, labels=LEVELS, average=None, zero_division=0)
    return {
        "accuracy": round(float(accuracy_score(truth, predicted)), 4),
        "macro_precision": round(float(precision.mean()), 4),
        "macro_recall": round(float(recall.mean()), 4),
        "macro_f1": round(float(f1.mean()), 4),
        "per_level": {
            level: {"precision": round(float(p), 4), "recall": round(float(r), 4), "f1": round(float(f), 4), "rows": int(n)}
            for level, p, r, f, n in zip(LEVELS, precision, recall, f1, support)
        },
        "confusion_matrix": {"levels": LEVELS, "rows_are": "actual", "counts": confusion_matrix(truth, predicted, labels=LEVELS).tolist()},
    }


def f1_range(truth: pd.Series, predicted: np.ndarray, groups: pd.Series, rounds: int = 300) -> list[float]:
    """How far the test score moves when batches are redrawn at random: the middle 95%."""
    random = np.random.default_rng(SEED)
    codes, names = pd.factorize(groups)
    truth = pd.Categorical(truth, categories=LEVELS).codes
    guess = pd.Categorical(predicted, categories=LEVELS).codes
    results = []
    for _ in range(rounds):
        weight = np.bincount(random.integers(0, len(names), len(names)), minlength=len(names))[codes]
        hits = np.bincount(truth[truth == guess], weight[truth == guess], minlength=3)
        total = np.bincount(truth, weight, minlength=3) + np.bincount(guess, weight, minlength=3)
        results.append(float(np.mean(2 * hits / np.maximum(total, 1))))
    return [round(float(v), 4) for v in np.percentile(results, [2.5, 97.5])]


def decide(model: dict, majority: dict, rules: dict) -> tuple[bool, str]:
    if model["macro_f1"] < MIN_MACRO_F1:
        return False, f"Its macro F1 score is {model['macro_f1']:.2f}, below the required {MIN_MACRO_F1:.2f}."
    if model["per_level"]["high"]["recall"] < MIN_HIGH_RECALL:
        return False, f"It finds only {model['per_level']['high']['recall']:.0%} of the high-risk batches. At least {MIN_HIGH_RECALL:.0%} is required."
    for name, other in (("the most common answer", majority), ("the current rules", rules)):
        if model["macro_f1"] < other["macro_f1"] + MIN_GAIN_OVER_BASELINE:
            return False, f"Its macro F1 score of {model['macro_f1']:.2f} is not clearly better than {name} ({other['macro_f1']:.2f})."
    return True, "It beats the most common answer and the current rules on batches it had never seen."


def typical_values(features: pd.DataFrame) -> dict:
    """Used to explain a prediction by comparing a batch with a typical one."""
    return {**{c: (None if features[c].isna().all() else float(features[c].median())) for c in NUMERIC}, **{c: str(features[c].mode()[0]) for c in CATEGORICAL}}


def train(source: Path, models: Path = MODELS, trees: int = 300) -> dict:
    frame = dataset.load(source)
    dataset.require_enough(frame)
    learn, test = split(frame)
    x, y, groups = as_features(frame), frame[LABEL], frame[GROUP]
    if set(groups.iloc[learn]) & set(groups.iloc[test]):
        raise AssertionError("A batch is on both sides of the split.")

    search = GridSearchCV(
        build(trees),
        {"forest__max_depth": [4, 8, None], "forest__min_samples_leaf": [2, 5]},
        scoring="f1_macro",
        cv=StratifiedGroupKFold(n_splits=4, shuffle=True, random_state=SEED),
    ).fit(x.iloc[learn], y.iloc[learn], groups=groups.iloc[learn])
    model = search.best_estimator_

    predicted = model.predict(x.iloc[test])
    chance = model.predict_proba(x.iloc[test])
    truth = y.iloc[test]
    results = score(truth, predicted)
    results["macro_f1_95_percent_range"] = f1_range(truth, predicted, groups.iloc[test])
    actual = (truth.to_numpy()[:, None] == model.classes_[None, :]).astype(float)
    results["brier_score"] = round(float(((chance - actual) ** 2).sum(axis=1).mean()), 4)
    majority = score(truth, DummyClassifier(strategy="most_frequent").fit(x.iloc[learn], y.iloc[learn]).predict(x.iloc[test]))
    rules = score(truth, frame[RULES].iloc[test])
    approved, reason = decide(results, majority, rules)

    importance = permutation_importance(model, x.iloc[test], truth, scoring="f1_macro", n_repeats=5, random_state=SEED, n_jobs=1)
    ranked = sorted(zip(x.columns, importance.importances_mean), key=lambda pair: -pair[1])
    now = datetime.now(timezone.utc)
    digest = fingerprint(source)
    card = {
        "model_version": f"rf-{now:%Y%m%d-%H%M%S}-{digest[:6]}",
        "algorithm": "Random Forest (scikit-learn)",
        "trained_at": now.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "approved": approved,
        "decision": reason,
        "parameters": {"n_estimators": trees, **{k.removeprefix("forest__"): v for k, v in search.best_params_.items()}},
        "data": {
            "sha256": digest,
            "rows": len(frame),
            "batches": int(groups.nunique()),
            "training_batches": int(groups.iloc[learn].nunique()),
            "test_batches": int(groups.iloc[test].nunique()),
            "rows_per_level": {level: int((y == level).sum()) for level in LEVELS},
        },
        "test_results": results,
        "baselines": {"most_common_answer": majority, "current_rules": rules},
        "cross_validation_macro_f1": round(float(search.best_score_), 4),
        "input_importance": [{"input": name, "macro_f1_lost_when_shuffled": round(float(v), 4)} for name, v in ranked],
        "typical_values": typical_values(x.iloc[learn]),
        "versions": {"python": sys.version.split()[0], "scikit_learn": sklearn.__version__},
        "limits": [
            "The label is an inspector's visual grade, not a laboratory result.",
            "The percentage is the share of trees that agree. It is not a calibrated probability of spoilage.",
            "A prediction supports a decision to inspect. It is not a food safety certificate.",
        ],
    }
    models.mkdir(parents=True, exist_ok=True)
    folder = models / card["model_version"]
    folder.mkdir()
    joblib.dump(model, folder / "model.joblib")
    card["model_sha256"] = fingerprint(folder / "model.joblib")
    (folder / "card.json").write_text(json.dumps(card, indent=2), encoding="utf-8")
    if approved:
        write_state(models, {"current": card["model_version"]})
    record(models, "approved" if approved else "rejected", reason)
    return card


def write_state(models: Path, change: dict) -> None:
    """state.json names the model in use. A rejected candidate never replaces the one before it."""
    models.mkdir(parents=True, exist_ok=True)
    path = models / "state.json"
    state = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    draft = path.with_suffix(".tmp")
    draft.write_text(json.dumps({**state, **change}, indent=2), encoding="utf-8")
    draft.replace(path)


def record(models: Path, outcome: str, reason: str) -> None:
    write_state(models, {"last_run": {"at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "outcome": outcome, "reason": reason}})


def summary(card: dict) -> str:
    rows = [("Random Forest", card["test_results"]), ("Current rules", card["baselines"]["current_rules"]), ("Most common answer", card["baselines"]["most_common_answer"])]
    lines = [f"Model {card['model_version']}: {'APPROVED' if card['approved'] else 'NOT APPROVED'}. {card['decision']}", "",
             f"Tested on {card['data']['test_batches']} batches that were kept out of training ({card['data']['training_batches']} used for training).", "",
             f"{'':<20}{'Accuracy':>10}{'Precision':>11}{'Recall':>9}{'Macro F1':>10}{'High recall':>13}"]
    lines += [f"{name:<20}{r['accuracy']:>10.2f}{r['macro_precision']:>11.2f}{r['macro_recall']:>9.2f}{r['macro_f1']:>10.2f}{r['per_level']['high']['recall']:>13.2f}" for name, r in rows]
    lines += ["", "Confusion matrix of the Random Forest (rows: actual, columns: predicted)", f"{'':<12}" + "".join(f"{level:>10}" for level in LEVELS)]
    lines += [f"{level:<12}" + "".join(f"{n:>10}" for n in counts) for level, counts in zip(LEVELS, card["test_results"]["confusion_matrix"]["counts"])]
    return "\n".join(lines)


def main(arguments: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("source", type=Path, nargs="?", default=MODELS.parent / "data" / "training.csv")
    parser.add_argument("--models", type=Path, default=MODELS)
    options = parser.parse_args(arguments)
    try:
        card = train(options.source, options.models)
    except NotEnoughData as problem:
        record(options.models, "not_trained", str(problem))
        print(f"No model was trained. {problem}\nCATCHTRACE keeps using its rules.")
        return 2
    except InvalidData as problem:
        print(f"The training file cannot be used. {problem}", file=sys.stderr)
        return 1
    print(summary(card))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
