"""
ranker_model.py
----------------
Shared model wrapper class so pickle can resolve it consistently from
both train_ranker.py (where it's created) and predict.py / evaluate
scripts (where it's loaded).
"""


class SklearnRankerWrapper:
    """Thin wrapper so predict() has a consistent interface regardless of backend."""
    def __init__(self, model, backend):
        self.model = model
        self.backend = backend

    def predict(self, X):
        return self.model.predict(X)
