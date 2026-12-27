import json
import shutil
import threading
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer

import pytest

from risk_model.serve import LABELS, Predictor, handler
from risk_model.dataset import FEATURES


@pytest.fixture
def service():
    """Starts the real HTTP service on a free port."""
    servers = []

    def start(models):
        server = ThreadingHTTPServer(("127.0.0.1", 0), handler(Predictor(models)))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        servers.append(server)

        def call(path, body=None):
            data = None if body is None else body if isinstance(body, bytes) else json.dumps(body).encode()
            try:
                with urllib.request.urlopen(f"http://127.0.0.1:{server.server_port}{path}", data=data, timeout=20) as answer:
                    return answer.status, json.load(answer)
            except urllib.error.HTTPError as problem:
                return problem.code, json.load(problem)

        return call

    yield start
    for server in servers:
        server.shutdown()
        server.server_close()


def test_without_a_model_it_says_why_and_predicts_nothing(service, tmp_path, one_batch):
    call = service(tmp_path)
    assert call("/status") == (200, {"ready": False, "reason": "No model has been trained yet."})
    assert call("/predict", {"features": one_batch})[0] == 503
    (tmp_path / "state.json").write_text('{"last_run": {"reason": "12 batches have verified inspections."}}')
    assert call("/status")[1]["reason"] == "12 batches have verified inspections."


def test_an_approved_model_answers_with_reasons(service, approved, one_batch):
    models, card = approved
    call = service(models)
    status = call("/status")[1]
    assert status["ready"] and status["model_version"] == card["model_version"]
    code, answer = call("/predict", {"features": one_batch})
    assert code == 200 and answer["risk_level"] == "high"
    assert sum(answer["probabilities"].values()) == pytest.approx(1, abs=0.001)
    assert answer["factors"] and "Typical batch" in answer["factors"][0]["detail"]
    assert set(LABELS) == set(FEATURES)


def test_bad_requests_are_refused(service, approved, one_batch):
    call = service(approved[0])
    assert call("/predict", b"not json")[0] == 400
    assert call("/predict", {"features": {"species": "x"}})[0] == 422
    assert call("/predict", b"x" * 70_000)[0] == 413
    assert call("/other")[0] == 404
    assert call("/predict", {"features": {**one_batch, "species": "Never seen before"}})[0] == 200


def test_changed_or_unapproved_models_are_not_loaded(approved, tmp_path):
    models, card = approved
    for name, spoil, reason in (
        ("changed", lambda f: (f / "model.joblib").write_bytes(b"something else"), "changed after training"),
        ("unapproved", lambda f: (f / "card.json").write_text(json.dumps({**card, "approved": False})), "not approved"),
        ("other-version", lambda f: (f / "card.json").write_text(json.dumps({**card, "versions": {"scikit_learn": "0.1"}})), "scikit-learn version"),
        ("damaged", lambda f: (f / "card.json").write_text("{"), "missing or damaged"),
    ):
        copy = tmp_path / name
        shutil.copytree(models, copy)
        spoil(copy / card["model_version"])
        status = Predictor(copy).status()
        assert not status["ready"] and reason in status["reason"]
