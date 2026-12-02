/**
 * Đánh giá truy xuất tri thức (RAG) trên bộ ai/retrieval_eval: 20 tài liệu, 40 câu hỏi viết kiểu người dùng.
 * So sánh: (1) chấm điểm trùng từ khoá hiện tại  (2) Gemini Embedding (gemini-embedding-001).
 * Model Hugging Face (ViHealthBERT, multilingual-e5) chạy bằng ai/retrieval_eval/eval_hf.py.
 *
 * Chạy: npm run eval:retrieval
 */
import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI } from '@google/genai';

// Số chiều vector giống cấu hình app (GEMINI_EMBED_DIM, mặc định 768)
const DIM = Number(process.env.GEMINI_EMBED_DIM || '768');
const DIR = path.join(__dirname, '../../../ai/retrieval_eval');
const corpus: { id: string; title: string; content: string }[] = JSON.parse(fs.readFileSync(path.join(DIR, 'corpus.json'), 'utf8'));
const queries: { q: string; doc: string }[] = JSON.parse(fs.readFileSync(path.join(DIR, 'queries.json'), 'utf8'));

const score = (name: string, ranked: string[][], ms: number) => {
  let top1 = 0, top3 = 0, mrr = 0;
  queries.forEach((qq, i) => {
    const r = ranked[i].indexOf(qq.doc);
    if (r === 0) top1++;
    if (r >= 0 && r < 3) top3++;
    if (r >= 0) mrr += 1 / (r + 1);
  });
  const n = queries.length;
  const row = { name, top1: +(100 * top1 / n).toFixed(1), top3: +(100 * top3 / n).toFixed(1), mrr: +(mrr / n).toFixed(3), msPerQuery: Math.round(ms / n) };
  console.log(JSON.stringify(row));
  return row;
};

// ---------- (1) Từ khoá: giống retrieveRAGContext trong ai.service.ts
const STOP = new Set('có không được bị là và với của cho thì mà này kia nào gì sao thế như nên khi đang đã sẽ rồi hay hoặc các những một tôi bạn mình em anh chị ông bà ba mẹ bố con bé cần muốn hỏi giúp uống dùng thuốc ngày tuần tháng'.split(' '));
const tok = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w.length >= 2 && !STOP.has(w));
const keywordRank = (q: string) => {
  const qt = Array.from(new Set(tok(q)));
  return corpus
    .map((d) => {
      const tt = new Set(tok(d.title));
      const ct = new Set(tok(d.content));
      let s = 0;
      for (const t of qt) s += tt.has(t) ? 3 : ct.has(t) ? 1 : 0;
      return { id: d.id, s };
    })
    .sort((a, b) => b.s - a.s)
    .map((x) => (x.s > 0 ? x.id : '__none__'));
};

const cos = (a: number[], b: number[]) => {
  let d = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return d / (Math.sqrt(na) * Math.sqrt(nb) || 1);
};

(async () => {
  const rows = [];
  let t0 = Date.now();
  rows.push(score('Từ khoá (hiện tại)', queries.map((q) => keywordRank(q.q)), Date.now() - t0));

  const key = process.env.GEMINI_API_KEY;
  if (key) {
    try {
      const ai = new GoogleGenAI({ apiKey: key });
      const model = 'gemini-embedding-001';
      const docRes = await ai.models.embedContent({
        model,
        contents: corpus.map((d) => `${d.title}. ${d.content}`),
        config: { taskType: 'RETRIEVAL_DOCUMENT', outputDimensionality: DIM },
      });
      const docVec = (docRes.embeddings || []).map((e) => e.values || []);
      t0 = Date.now();
      const qRes = await ai.models.embedContent({ model, contents: queries.map((q) => q.q), config: { taskType: 'RETRIEVAL_QUERY', outputDimensionality: DIM } });
      const ms = Date.now() - t0;
      const qVec = (qRes.embeddings || []).map((e) => e.values || []);
      const ranked = qVec.map((v) => corpus.map((d, i) => ({ id: d.id, s: cos(v, docVec[i]) })).sort((a, b) => b.s - a.s).map((x) => x.id));
      rows.push(score(`Gemini Embedding (${model}, dim ${docVec[0]?.length})`, ranked, ms));
    } catch (e) {
      console.log('Gemini embedding lỗi:', (e as Error).message.slice(0, 200));
    }
  }
  fs.writeFileSync(path.join(DIR, 'results_node.json'), JSON.stringify(rows, null, 2));
})();
