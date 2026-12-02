# Đánh giá: dùng model Hugging Face có giúp Trợ lý AI trả lời tốt hơn không?

## Câu hỏi
Dịch vụ `ai/embedding_service` ban đầu chạy chạy **ViHealthBERT** (`demdecuong/vihealthbert-base-syllable`)
để vector hoá câu hỏi và tìm FAQ gần nghĩa. Liệu dùng model Hugging Face như vậy có giúp AI trả lời tốt hơn?

## Hiểu đúng vai trò của embedding trong app
Câu trả lời do **Gemini** viết. Embedding chỉ quyết định **đoạn tri thức nào được đưa kèm vào prompt** (RAG).
Vì vậy chất lượng câu trả lời phụ thuộc vào:
1. Dữ liệu sức khỏe của thành viên (thuốc, xét nghiệm, sinh hiệu...) — app đã đưa vào prompt.
2. **Kho tri thức có đủ nội dung không** — trước đây chỉ có 4 tài liệu + 4 FAQ, nên tìm bằng model nào cũng như nhau.
3. **Tìm đúng tài liệu khi người dùng hỏi bằng từ ngữ đời thường** — đây là phần embedding ảnh hưởng.

## Phương pháp
- `corpus.json`: 20 tài liệu tri thức (huyết áp, tiểu đường, hạ đường huyết, sốt người lớn/trẻ em, men gan, mỡ máu,
  gout, thận, thiếu máu, hen, SpO2, dạ dày, viêm mũi dị ứng, loãng xương, vắc-xin cúm, viêm gan B, tương tác thuốc,
  kháng sinh). Đã được gộp vào `backend/src/data/medical_vector_kb.json`.
- `queries.json`: 40 câu hỏi viết kiểu người dùng thật, **cố ý không trùng từ khoá với tiêu đề**
  (vd. "tụt đường thì xử lý ra sao", "máy kẹp ngón tay báo 90 là sao", "xét nghiệm GPT 95 là bị gì").
- Đo: **Top-1** (tài liệu đúng đứng đầu), **Top-3**, **MRR**. Cùng một bộ dữ liệu cho mọi phương pháp.

Chạy lại:
```bash
cd backend && npm run eval:retrieval                            # từ khoá + Gemini Embedding
cd ai/retrieval_eval && python eval_hf.py vihealthbert e5-small e5-base   # model Hugging Face (CPU)
```

## Kết quả (CPU laptop, 21/11/2026)

| Phương pháp | Top-1 | Top-3 | MRR | Thời gian / câu | Hạ tầng cần thêm |
| :--- | :---: | :---: | :---: | :---: | :--- |
| Chấm điểm từ khoá (cũ) | 80,0% | 87,5% | 0,860 | ~1 ms | Không |
| ViHealthBERT syllable, mean pooling (cách `embedding_service` đang làm) | **70,0%** | 87,5% | 0,807 | ~108 ms | Server Python + torch, ~1–1,5 GB RAM |
| multilingual-e5-small (118M) | 87,5% | 97,5% | 0,924 | ~113 ms | Server Python + torch |
| multilingual-e5-base (278M) | 92,5% | 97,5% | 0,951 | ~214 ms | Server Python + torch, ~2 GB RAM |
| **Gemini Embedding** `gemini-embedding-001` (768 chiều) | **97,5%** | **100%** | **0,983** | ~45 ms/câu (theo lô) | Không — dùng `GEMINI_API_KEY` sẵn có |

Hiệu chỉnh ngưỡng "liên quan" (8 câu lạc đề như "nấu phở bò", "viết code python"):
- Gemini: tài liệu đúng có điểm ≥ 0,658, câu lạc đề ≤ 0,635 → tách được, ngưỡng **0,645**.
- e5-base: tài liệu đúng ≥ 0,776 nhưng câu lạc đề lên tới 0,831 → không tách gọn; ngưỡng 0,82 sẽ bỏ sót một số câu đúng.

## Kết luận
1. **ViHealthBERT dùng làm embedding KHÔNG giúp, còn kém hơn tìm từ khoá** (70% so với 80%). Lý do: ViHealthBERT
   là mô hình ngôn ngữ (masked LM) được huấn luyện để hiểu từ y khoa, **không được huấn luyện để so độ giống nhau
   giữa hai câu**; lấy trung bình vector token (mean pooling) cho vector câu kém phân biệt. Nó phù hợp để
   **fine-tune** cho phân loại ý định hoặc nhận diện thực thể, không phải để tìm kiếm.
2. Model Hugging Face **đúng loại** (sentence-embedding cho truy xuất như multilingual-e5) thì có giúp: 87,5–92,5%.
   Nhưng phải chạy thêm server Python có torch (Railway gói thử không đủ RAM, cold start ~1 phút tải model).
3. **Giải pháp chọn:** Gemini Embedding — chính xác nhất (97,5%), không cần server mới, dùng chung API key với chat;
   kèm **mở rộng kho tri thức từ 4 lên 24 tài liệu**. Khi Gemini lỗi, backend tự quay về tìm từ khoá.
   Dịch vụ tự host vẫn giữ làm tuỳ chọn chạy offline (`EMBEDDING_SERVICE_URL`), docker-compose đã chuyển sang
   `intfloat/multilingual-e5-base`.

Kiểm tra trên app (backend local): "tụt đường thì xử lý ra sao" → lấy đúng tài liệu *Hạ đường huyết*;
"đang uống aspirin thì dùng thêm ibuprofen được không" → *Tương tác thuốc Aspirin – Ibuprofen*;
"cách nấu phở bò" → không đưa tài liệu y tế nào vào prompt.

Giới hạn: bộ đánh giá nhỏ (40 câu, 20 tài liệu) do nhóm tự viết; nên bổ sung câu hỏi thật của người dùng để đo lại.
