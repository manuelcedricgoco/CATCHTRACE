# Risk model

Trains a Random Forest that estimates the deterioration risk of a batch, and serves it to the API. **No model is included and none has been trained**,
because there are no verified inspections of real fish yet. Until a model is approved, CATCHTRACE uses its rules and says so.

## Set up

In this folder:

```powershell
py -3 -m venv .venv
```

```powershell
.venv\Scripts\python.exe -m pip install -r requirements.txt
```

## Train

1. Collect data: Field Inspectors inspect real batches, and an Administrator chooses **Verify** for the results that can be trusted.
2. Export it, in `backend`. The command refuses a database with demonstration records:

   ```powershell
   C:\xampp\php\php.exe artisan catchtrace:export-training-data
   ```

3. Train, in this folder:

   ```powershell
   .venv\Scripts\python.exe -m risk_model.train data/training.csv
   ```

The result is one of these:

| Exit code | Meaning |
|---|---|
| 0 | A model was trained and judged. It says whether it was approved |
| 2 | Not enough data |
| 1 | The file is not usable |

## What makes a model acceptable

- **Enough data:** at least 200 batches, and at least 30 for each risk level. These are working minimums, not a guarantee.
- **Honest test:** one fifth of the batches is kept out of training. All rows of one batch stay on the same side.
- **No leakage:** each row holds only what was known just before the inspection. The inspection itself is the answer, not an input.
- **Good enough:** macro F1 of at least 0.60, and at least 70% of high-risk batches found.
- **Worth it:** macro F1 at least 0.05 better than both the current rules and always giving the most common answer.

The label comes from the inspection: good is low, acceptable is moderate, poor and rejected are high.

Every run writes `models/<version>/card.json` with accuracy, precision, recall, F1, the confusion matrix, both comparisons, the most important inputs, the
data fingerprint and the limits. A model that fails the test is kept for study and never used.

## Serve

```powershell
.venv\Scripts\python.exe -m risk_model.serve
```

It answers only on this computer, port 8100. Then an Administrator chooses **Machine learning** under Settings. The server refuses that choice while no
approved model is running. If the service stops later, the rules take over.

## Files

| File | Purpose |
|---|---|
| `risk_model/dataset.py` | Columns, and the checks on the data |
| `risk_model/train.py` | Split, training, evaluation, approval |
| `risk_model/serve.py` | `GET /status` and `POST /predict` |

`data/` and `models/` are not in Git. Load only model files you trained yourself, because a model file can contain program code.

The percentage shown in the app is the share of the model that agrees. It is not the chance that fish is spoiled, and no result is a food safety
certification.
