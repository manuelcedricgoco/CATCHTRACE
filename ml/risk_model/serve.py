"""Local prediction service for the Laravel backend. Serves an approved model or nothing.

    python -m risk_model.serve

It listens on this computer only. Laravel checks sign-in and permissions before calling it.
"""

from __future__ import annotations

import argparse
import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import joblib
import pandas as pd
import sklearn

from .dataset import CATEGORICAL, FEATURES, NUMERIC, as_features, fingerprint
from .train import MODELS

LARGEST_REQUEST = 64 * 1024

LABELS = {
    "species": "Species",
    "product_condition": "Product condition",
    "last_evaluation": "Latest reading against the reference",
    "last_inspection_grade": "Previous inspection",
    "histamine_forming": "Can form histamine",
    "shelf_life_days": "Reference shelf life",
    "hours_since_catch": "Time since catch",
    "hours_in_storage": "Time in storage",
    "hours_to_first_storage": "Time from catch to storage",
    "reading_count": "Temperature readings",
    "last_celsius": "Latest temperature",
    "max_celsius": "Highest temperature",
    "mean_celsius": "Average temperature",
    "monitored_hours": "Time with readings",
    "unmonitored_hours": "Time without readings",
    "min_ice_days": "Time and temperature since catch",
    "hours_above_reference": "Time above the reference",
    "hours_above_histamine_limit": "Time above 4.4 °C",
    "exceeded_warm_limit": "Reached 21.1 °C",
    "data_completeness": "Share of time with readings",
    "handling_count": "Handling records",
    "handling_attention_count": "Handling records that need attention",
}
UNITS = {
    **dict.fromkeys(["hours_since_catch", "hours_in_storage", "hours_to_first_storage", "monitored_hours", "unmonitored_hours", "hours_above_reference", "hours_above_histamine_limit"], " hours"),
    **dict.fromkeys(["last_celsius", "max_celsius", "mean_celsius"], " °C"),
    "shelf_life_days": " days",
    "min_ice_days": " days on ice",
}
YES_NO = {"histamine_forming", "exceeded_warm_limit"}


def say(name: str, value) -> str:
    if value is None or value == "none" or pd.isna(value):
        return "none recorded"
    if name in CATEGORICAL:
        return str(value).replace("_", " ")
    if name in YES_NO:
        return "yes" if value else "no"
    if name == "data_completeness":
        return f"{value:.0%}"
    return f"{value:.1f}".removesuffix(".0") + UNITS.get(name, "")


class Predictor:
    """Picks up a newly approved model without a restart."""

    def __init__(self, models: Path):
        self.models = models
        self.lock = threading.Lock()
        self.version = None
        self.model = None
        self.card = None

    def status(self) -> dict:
        with self.lock:
            problem = self._load()
            if problem:
                return {"ready": False, "reason": problem}
            results = self.card["test_results"]
            return {"ready": True, "model_version": self.version, "trained_at": self.card["trained_at"], "test_macro_f1": results["macro_f1"], "test_accuracy": results["accuracy"], "test_batches": self.card["data"]["test_batches"]}

    def _load(self) -> str | None:
        """Returns why no model can be used, or None when one is ready."""
        path = self.models / "state.json"
        state = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
        version = state.get("current")
        if not version:
            return (state.get("last_run") or {}).get("reason") or "No model has been trained yet."
        if version == self.version:
            return None
        folder = self.models / Path(version).name
        try:
            card = json.loads((folder / "card.json").read_text(encoding="utf-8"))
            if not card["approved"]:
                return "The trained model was not approved."
            if card["versions"]["scikit_learn"] != sklearn.__version__:
                return "The model was trained with another scikit-learn version. Train it again."
            # Loading a model file runs code from it, so it must be the file that was trained here.
            if fingerprint(folder / "model.joblib") != card["model_sha256"]:
                return "The model file was changed after training."
            model = joblib.load(folder / "model.joblib")
        except (OSError, ValueError, KeyError):
            return "The model files are missing or damaged."
        self.version, self.model, self.card = version, model, card
        return None

    def predict(self, features: dict) -> dict:
        with self.lock:
            problem = self._load()
            if problem:
                raise LookupError(problem)
            model, card, version = self.model, self.card, self.version
        row = as_features([features])
        chances = dict(zip(model.classes_, model.predict_proba(row)[0].tolist()))
        level = max(chances, key=chances.get)
        return {"risk_level": level, "model_version": version, "probabilities": {k: round(v, 4) for k, v in chances.items()}, "factors": self._explain(model, card, row, level, chances[level])}

    @staticmethod
    def _explain(model, card: dict, row: pd.DataFrame, level: str, chance: float) -> list[dict]:
        """Which inputs pushed this batch to its level: each is swapped for a typical value in turn."""
        typical = card["typical_values"]
        rows = pd.concat([row] * len(FEATURES), ignore_index=True)
        for i, name in enumerate(FEATURES):
            rows.loc[i, name] = typical[name] if typical[name] is not None else float("nan")
        lost = chance - model.predict_proba(rows)[:, list(model.classes_).index(level)]
        ranked = sorted(zip(FEATURES, lost), key=lambda pair: -pair[1])
        return [
            {"key": name, "label": LABELS[name], "detail": f"This batch: {say(name, row.iloc[0][name])}. Typical batch: {say(name, typical[name])}."}
            for name, change in ranked[:4] if change >= 0.02
        ]


def handler(predictor: Predictor) -> type[BaseHTTPRequestHandler]:
    class Handler(BaseHTTPRequestHandler):
        def reply(self, code: int, body: dict) -> None:
            data = json.dumps(body).encode()
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self) -> None:
            self.reply(200, predictor.status()) if self.path == "/status" else self.reply(404, {"error": "Not found."})

        def do_POST(self) -> None:
            if self.path != "/predict":
                return self.reply(404, {"error": "Not found."})
            size = int(self.headers.get("Content-Length") or 0)
            if not 0 < size <= LARGEST_REQUEST:
                return self.reply(413, {"error": "The request is empty or too large."})
            try:
                features = json.loads(self.rfile.read(size))["features"]
                missing = [f for f in FEATURES if f not in features]
            except (ValueError, KeyError, TypeError):
                return self.reply(400, {"error": "Send {\"features\": {...}}."})
            if missing:
                return self.reply(422, {"error": f"Missing inputs: {', '.join(missing)}."})
            try:
                return self.reply(200, predictor.predict(features))
            except LookupError as problem:
                return self.reply(503, {"error": str(problem)})

        def log_message(self, *_) -> None:
            """Requests are already in the backend's log."""

    return Handler


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--port", type=int, default=8100)
    parser.add_argument("--models", type=Path, default=MODELS)
    options = parser.parse_args()
    predictor = Predictor(options.models)
    status = predictor.status()
    print(f"Listening on http://127.0.0.1:{options.port}. " + (f"Serving {status['model_version']}." if status["ready"] else f"No model: {status['reason']}"), flush=True)
    ThreadingHTTPServer(("127.0.0.1", options.port), handler(predictor)).serve_forever()


if __name__ == "__main__":
    main()
