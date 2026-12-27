import json

import pandas as pd
import pytest
from conftest import made_up_rows

from risk_model import dataset
from risk_model.dataset import FEATURES, GROUP, LABEL, LEVELS, RULES, InvalidData, NotEnoughData, as_features
from risk_model.train import decide, main, score, split, train


def test_the_label_and_the_rules_verdict_are_never_inputs():
    assert not {LABEL, RULES, GROUP, "as_of"} & set(FEATURES)
    assert list(as_features(made_up_rows(2)).columns) == FEATURES


def test_all_inspections_of_a_batch_stay_on_one_side_and_every_level_is_tested():
    rows = made_up_rows(240)
    learn, test = split(rows)
    assert not set(rows[GROUP].iloc[learn]) & set(rows[GROUP].iloc[test])
    assert len(learn) + len(test) == len(rows)
    assert set(rows[LABEL].iloc[test]) == set(LEVELS)


def test_too_little_data_is_refused_and_the_reason_is_kept(tmp_path, capsys):
    made_up_rows(40).to_csv(tmp_path / "t.csv", index=False)
    assert main([str(tmp_path / "t.csv"), "--models", str(tmp_path / "m")]) == 2
    assert "40 batches have verified inspections. At least 200 are needed." in capsys.readouterr().out
    state = json.loads((tmp_path / "m" / "state.json").read_text())
    assert state["last_run"]["outcome"] == "not_trained" and "current" not in state


def test_a_level_without_enough_batches_is_refused():
    rows = made_up_rows(300)
    with pytest.raises(NotEnoughData, match=r"high \(0\)"):
        dataset.require_enough(rows[rows[LABEL] != "high"])


def test_damaged_files_are_refused(tmp_path, capsys):
    path = tmp_path / "t.csv"
    rows = made_up_rows(3)
    rows.drop(columns=["last_celsius"]).to_csv(path, index=False)
    with pytest.raises(InvalidData, match="last_celsius"):
        dataset.load(path)
    rows.assign(label="certified").to_csv(path, index=False)
    with pytest.raises(InvalidData, match="certified"):
        dataset.load(path)
    path.write_text("")
    with pytest.raises(NotEnoughData):
        dataset.load(path)
    assert main([str(tmp_path / "absent.csv")]) == 1
    assert "export-training-data" in capsys.readouterr().err


def test_scores_match_a_case_worked_out_by_hand():
    truth = pd.Series(["low", "low", "moderate", "high", "high", "high"])
    result = score(truth, ["low", "moderate", "moderate", "high", "high", "low"])
    assert result["confusion_matrix"]["counts"] == [[1, 1, 0], [0, 1, 0], [1, 0, 2]]
    assert result["accuracy"] == round(4 / 6, 4)
    assert result["per_level"]["high"] == {"precision": 1.0, "recall": 0.6667, "f1": 0.8, "rows": 3}
    assert result["macro_f1"] == round((0.5 + 2 / 3 + 0.8) / 3, 4)


def test_a_model_must_beat_the_rules_in_use():
    def result(f1, recall=0.9):
        return {"macro_f1": f1, "per_level": {"high": {"recall": recall}}}

    assert decide(result(0.80), result(0.2), result(0.70))[0]
    assert "the current rules" in decide(result(0.72), result(0.2), result(0.70))[1]
    assert "high-risk" in decide(result(0.80, recall=0.5), result(0.2), result(0.6))[1]
    assert "below the required" in decide(result(0.5), result(0.2), result(0.2))[1]


def test_a_learnable_pattern_is_approved_with_a_complete_card(approved):
    models, card = approved
    assert card["approved"]
    assert card["test_results"]["macro_f1"] > 0.9
    low, high = card["test_results"]["macro_f1_95_percent_range"]
    assert low <= card["test_results"]["macro_f1"] <= high
    assert set(card["baselines"]) == {"most_common_answer", "current_rules"}
    assert card["data"]["training_batches"] + card["data"]["test_batches"] == card["data"]["batches"] == 240
    assert json.loads((models / "state.json").read_text())["current"] == card["model_version"]


def test_noise_is_rejected_and_does_not_replace_the_model_in_use(tmp_path):
    made_up_rows(240, learnable=False).to_csv(tmp_path / "t.csv", index=False)
    (tmp_path / "state.json").write_text('{"current": "rf-before"}')
    card = train(tmp_path / "t.csv", tmp_path, trees=40)
    state = json.loads((tmp_path / "state.json").read_text())
    assert not card["approved"]
    assert state["current"] == "rf-before" and state["last_run"]["outcome"] == "rejected"
