import os
import threading
from typing import Any

import torch
import torch.nn.functional as F
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field
from transformers import AutoModel, AutoTokenizer


MODEL_NAME = os.getenv("VIHEALTHBERT_MODEL", "demdecuong/vihealthbert-base-syllable")
MAX_LENGTH = int(os.getenv("VIHEALTHBERT_MAX_LENGTH", "256"))

app = FastAPI(title="ViHealthBERT Embedding Service", version="1.0.0")

_model: Any | None = None
_tokenizer: Any | None = None
_model_lock = threading.Lock()


class EmbeddingRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=8000)


class EmbeddingResponse(BaseModel):
    text: str
    embedding: list[float]
    dimension: int
    model: str


def get_model() -> tuple[Any, Any]:
    global _model, _tokenizer
    if _model is not None and _tokenizer is not None:
        return _tokenizer, _model

    with _model_lock:
        if _model is None or _tokenizer is None:
            _tokenizer = AutoTokenizer.from_pretrained(MODEL_NAME)
            _model = AutoModel.from_pretrained(MODEL_NAME)
            _model.eval()

    return _tokenizer, _model


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "model": MODEL_NAME}


@app.post("/embedding", response_model=EmbeddingResponse)
def create_embedding(request: EmbeddingRequest) -> EmbeddingResponse:
    text = request.text.strip()
    if not text:
        raise HTTPException(status_code=400, detail="text must not be empty")

    try:
        tokenizer, model = get_model()
        encoded = tokenizer(
            text,
            return_tensors="pt",
            truncation=True,
            max_length=MAX_LENGTH,
            padding=True,
        )

        with torch.no_grad():
            output = model(**encoded)

        token_embeddings = output.last_hidden_state
        attention_mask = encoded["attention_mask"].unsqueeze(-1).to(token_embeddings.dtype)
        pooled = (token_embeddings * attention_mask).sum(dim=1) / attention_mask.sum(dim=1).clamp(min=1)
        pooled = F.normalize(pooled, p=2, dim=1)
        vector = pooled[0].cpu().tolist()

        return EmbeddingResponse(
            text=text,
            embedding=vector,
            dimension=len(vector),
            model=MODEL_NAME,
        )
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"Embedding model unavailable: {exc}") from exc
