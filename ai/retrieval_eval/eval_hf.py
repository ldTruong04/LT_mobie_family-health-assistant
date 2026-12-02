"""
Đánh giá truy xuất bằng model Hugging Face trên cùng bộ 20 tài liệu / 40 câu hỏi.

- ViHealthBERT (demdecuong/vihealthbert-base-syllable): mean pooling hidden state — đúng cách
  ai/embedding_service/app.py đang làm.
- intfloat/multilingual-e5-small / -base: model sentence embedding được huấn luyện cho truy xuất
  (đầu vào cần tiền tố "query: " / "passage: ").

Chạy: python eval_hf.py [tên_model ...]
"""
import json
import os
import sys
import time

import torch
import torch.nn.functional as F
from transformers import AutoModel, AutoTokenizer

DIR = os.path.dirname(os.path.abspath(__file__))
corpus = json.load(open(os.path.join(DIR, "corpus.json"), encoding="utf-8"))
queries = json.load(open(os.path.join(DIR, "queries.json"), encoding="utf-8"))


def embed(model_name, texts, max_length=256):
    tok = AutoTokenizer.from_pretrained(model_name)
    model = AutoModel.from_pretrained(model_name)
    model.eval()
    out = []
    with torch.no_grad():
        for i in range(0, len(texts), 16):
            enc = tok(texts[i:i + 16], return_tensors="pt", truncation=True, max_length=max_length, padding=True)
            h = model(**enc).last_hidden_state
            m = enc["attention_mask"].unsqueeze(-1).to(h.dtype)
            v = (h * m).sum(1) / m.sum(1).clamp(min=1)
            out.append(F.normalize(v, p=2, dim=1))
    return torch.cat(out)


def evaluate(name, model_name, q_prefix="", d_prefix=""):
    t_load = time.time()
    docs = [d_prefix + d["title"] + ". " + d["content"] for d in corpus]
    dv = embed(model_name, docs)
    t0 = time.time()
    qv = embed(model_name, [q_prefix + q["q"] for q in queries])
    ms = (time.time() - t0) * 1000 / len(queries)
    sims = qv @ dv.T
    top1 = top3 = 0
    mrr = 0.0
    for i, q in enumerate(queries):
        order = torch.argsort(sims[i], descending=True).tolist()
        ids = [corpus[j]["id"] for j in order]
        r = ids.index(q["doc"])
        top1 += r == 0
        top3 += r < 3
        mrr += 1 / (r + 1)
    n = len(queries)
    row = {
        "name": name,
        "top1": round(100 * top1 / n, 1),
        "top3": round(100 * top3 / n, 1),
        "mrr": round(mrr / n, 3),
        "msPerQuery": round(ms),
        "params_M": round(sum(p.numel() for p in AutoModel.from_pretrained(model_name).parameters()) / 1e6),
        "loadAndIndexSec": round(time.time() - t_load, 1),
    }
    print(json.dumps(row, ensure_ascii=False), flush=True)
    return row


MODELS = {
    "vihealthbert": ("ViHealthBERT syllable (mean pooling, như embedding_service)", "demdecuong/vihealthbert-base-syllable", "", ""),
    "e5-small": ("multilingual-e5-small", "intfloat/multilingual-e5-small", "query: ", "passage: "),
    "e5-base": ("multilingual-e5-base", "intfloat/multilingual-e5-base", "query: ", "passage: "),
}

if __name__ == "__main__":
    torch.set_num_threads(max(1, os.cpu_count() or 1))
    names = sys.argv[1:] or ["vihealthbert", "e5-small"]
    rows = [evaluate(*MODELS[n]) for n in names]
    path = os.path.join(DIR, "results_hf.json")
    old = json.load(open(path, encoding="utf-8")) if os.path.exists(path) else []
    keep = [r for r in old if r["name"] not in {x["name"] for x in rows}]
    json.dump(keep + rows, open(path, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
