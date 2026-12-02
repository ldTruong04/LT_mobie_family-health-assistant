from unittest.mock import patch

import numpy as np
from fastapi.testclient import TestClient

import app


class FakeModel:
    def __call__(self, **encoded):
        batch = encoded["input_ids"].shape[0]
        length = encoded["input_ids"].shape[1]

        class Output:
            pass

        output = Output()
        output.last_hidden_state = app.torch.tensor(
            np.ones((batch, length, 8), dtype=np.float32)
        )
        return output

    def eval(self):
        return self


class FakeTokenizer:
    def __call__(self, text, return_tensors, truncation, max_length, padding):
        length = 4
        return {
            "input_ids": app.torch.ones((1, length), dtype=app.torch.long),
            "attention_mask": app.torch.ones((1, length), dtype=app.torch.long),
        }


def test_health():
    client = TestClient(app.app)
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_embedding_endpoint_returns_normalized_vector():
    client = TestClient(app.app)
    with patch.object(app, "get_model", return_value=(FakeTokenizer(), FakeModel())):
        response = client.post("/embedding", json={"text": "Huyết áp cao nên làm gì"})

    assert response.status_code == 200
    body = response.json()
    assert body["dimension"] == 8
    assert len(body["embedding"]) == 8
    assert abs(sum(value * value for value in body["embedding"]) - 1.0) < 1e-5


def test_embedding_endpoint_rejects_empty_text():
    client = TestClient(app.app)
    response = client.post("/embedding", json={"text": "   "})
    assert response.status_code == 422
