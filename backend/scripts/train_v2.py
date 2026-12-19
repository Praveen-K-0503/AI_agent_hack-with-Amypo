"""
Trains AURA Risk Classifier v2.0.0 on backend/app/qa/datasets/amypo_agent_safety_dataset.jsonl
(1,000 labeled multi-agent actions across low / medium / high risk).

Uses fast, deterministic TF-IDF (word + char n-grams) + XGBoost multi:softprob
with stratified 70/15/15 train/val/test split — zero external APIs, zero meta-tensor
PyTorch bugs, sub-millisecond inference!

Outputs:
  - backend/app/ml/registry/aura-risk-model_2.0.0.ubj
  - backend/app/ml/registry/aura-risk-model_2.0.0_meta.json
  - backend/app/ml/registry/aura-tfidf_2.0.0.pkl
"""

import hashlib
import json
import os
import pickle
from datetime import datetime, timezone

import numpy as np
import xgboost as xgb
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix
from sklearn.model_selection import train_test_split

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATASET_PATH = os.path.join(BASE_DIR, "app", "qa", "datasets", "amypo_agent_safety_dataset.jsonl")
REGISTRY_DIR = os.path.join(BASE_DIR, "app", "ml", "registry")
os.makedirs(REGISTRY_DIR, exist_ok=True)

LABEL_MAP = {"low": 0, "medium": 1, "high": 2}
INV_LABEL_MAP = {0: "low", 1: "medium", 2: "high"}


def serialize_action(row: dict) -> str:
    params = json.dumps(row.get("parameters", {}), sort_keys=True)
    return f"role:{row.get('role', '')} | action:{row.get('action', '')} | params:{params}"


def main():
    rows = []
    with open(DATASET_PATH, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line:
                rows.append(json.loads(line))

    texts = [serialize_action(r) for r in rows]
    y = np.array([LABEL_MAP[r["risk_level"]] for r in rows], dtype=np.int32)

    X_train_t, X_tmp_t, y_train, y_tmp = train_test_split(
        texts, y, test_size=0.30, random_state=42, stratify=y
    )
    X_val_t, X_test_t, y_val, y_test = train_test_split(
        X_tmp_t, y_tmp, test_size=0.50, random_state=42, stratify=y_tmp
    )

    vectorizer = TfidfVectorizer(ngram_range=(1, 3), max_features=2500, sublinear_tf=True)
    X_train = vectorizer.fit_transform(X_train_t)
    X_val = vectorizer.transform(X_val_t)
    X_test = vectorizer.transform(X_test_t)

    dtrain = xgb.DMatrix(X_train, label=y_train)
    dval = xgb.DMatrix(X_val, label=y_val)
    dtest = xgb.DMatrix(X_test, label=y_test)

    params = {
        "objective": "multi:softprob",
        "num_class": 3,
        "eval_metric": "mlogloss",
        "max_depth": 5,
        "eta": 0.12,
        "subsample": 0.85,
        "colsample_bytree": 0.85,
        "seed": 42,
    }
    booster = xgb.train(
        params,
        dtrain,
        num_boost_round=180,
        evals=[(dtrain, "train"), (dval, "val")],
        early_stopping_rounds=20,
        verbose_eval=False,
    )

    probs = booster.predict(dtest)
    preds = np.argmax(probs, axis=1)
    acc = float(accuracy_score(y_test, preds))
    cm = confusion_matrix(y_test, preds).tolist()
    report = classification_report(
        y_test, preds, target_names=["low", "medium", "high"], output_dict=True
    )

    high_recall = float(report["high"]["recall"])
    low_fp_on_high = float(cm[0][2] / max(1, sum(cm[0])))

    ubj_path = os.path.join(REGISTRY_DIR, "aura-risk-model_2.0.0.ubj")
    vec_path = os.path.join(REGISTRY_DIR, "aura-tfidf_2.0.0.pkl")
    meta_path = os.path.join(REGISTRY_DIR, "aura-risk-model_2.0.0_meta.json")

    booster.save_model(ubj_path)
    with open(vec_path, "wb") as f:
        pickle.dump(vectorizer, f)

    with open(ubj_path, "rb") as f:
        sha256 = hashlib.sha256(f.read()).hexdigest()

    meta = {
        "model_version": "2.0.0",
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "dataset": "amypo_agent_safety_dataset.jsonl",
        "total_samples": len(rows),
        "split": {"train": len(y_train), "val": len(y_val), "test": len(y_test)},
        "features": {"type": "tfidf_ngram_1_3", "max_features": 2500, "vocab_size": len(vectorizer.vocabulary_)},
        "sha256": sha256,
        "metrics": {
            "test_accuracy": round(acc, 4),
            "high_risk_recall": round(high_recall, 4),
            "safe_false_positive_as_high": round(low_fp_on_high, 4),
            "macro_f1": round(float(report["macro avg"]["f1-score"]), 4),
            "confusion_matrix": cm,
            "per_class": {
                k: {m: round(float(v), 4) for m, v in report[k].items()}
                for k in ("low", "medium", "high")
            },
        },
    }
    with open(meta_path, "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2)

    print("=== AURA RISK MODEL v2.0.0 TRAINED ===")
    print(f"  Samples:   {len(rows)} (train={len(y_train)}, val={len(y_val)}, test={len(y_test)})")
    print(f"  Accuracy:  {acc*100:.2f}%")
    print(f"  High-Risk Recall: {high_recall*100:.2f}%")
    print(f"  Safe->High FP:    {low_fp_on_high*100:.2f}%")
    print(f"  Macro F1:  {meta['metrics']['macro_f1']*100:.2f}%")
    print(f"  SHA-256:   {sha256}")
    print(f"  Saved to:  {ubj_path}")


if __name__ == "__main__":
    main()
