# Thành phần AI chạy tách rời

Backend mặc định dùng Google Gemini cho hội thoại, đọc ảnh và embedding, nên ứng dụng **không cần** thư mục này để chạy.
Thư mục chứa hai phần phục vụ chạy offline và đánh giá:

| Thư mục | Nội dung |
| :--- | :--- |
| `embedding_service/` | Dịch vụ FastAPI sinh vector embedding bằng mô hình Hugging Face, thay cho Gemini Embedding khi cần chạy offline |
| `retrieval_eval/` | Bộ 20 tài liệu, 40 câu hỏi và kết quả so sánh các cách truy xuất tri thức |

## Dịch vụ embedding tự host

Mô hình mặc định trong `docker-compose.yml` là `intfloat/multilingual-e5-base` (92,5% top-1 trên bộ đánh giá).

```bash
cd ai/embedding_service
python -m venv .venv
.venv\Scripts\activate            # Windows; trên macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
set VIHEALTHBERT_MODEL=intfloat/multilingual-e5-base
uvicorn app:app --host 0.0.0.0 --port 8001
```

Kiểm tra:

```bash
curl http://localhost:8001/health
curl -X POST http://localhost:8001/embedding -H "Content-Type: application/json" -d "{\"text\":\"Huyết áp cao thì nên làm gì\"}"
pytest -q tests/test_embedding.py
```

Để backend dùng dịch vụ này, đặt trong `backend/.env`:

```
EMBEDDING_SERVICE_URL=http://localhost:8001
EMBEDDING_QUERY_PREFIX=query: 
EMBEDDING_DOC_PREFIX=passage: 
RAG_SEMANTIC_THRESHOLD=0.82
FAQ_SIMILARITY_THRESHOLD=0.86
```

Nếu dịch vụ không phản hồi, backend tự quay về tìm tri thức theo từ khóa.

## Đánh giá truy xuất tri thức

Xem phương pháp, kết quả và kết luận tại `retrieval_eval/README.md`.

```bash
cd backend && npm run eval:retrieval                         # từ khóa và Gemini Embedding
cd ai/retrieval_eval && python eval_hf.py e5-small e5-base   # mô hình Hugging Face
```
