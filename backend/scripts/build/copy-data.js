/**
 * Sau `tsc`: chép các file dữ liệu JSON (kho tri thức RAG, FAQ) từ src/data sang dist/data.
 * tsc chỉ biên dịch .ts nên nếu thiếu bước này, bản chạy production (dist/) không đọc được kho tri thức.
 */
const fs = require('fs');
const path = require('path');

const from = path.join(__dirname, '..', '..', 'src', 'data');
const to = path.join(__dirname, '..', '..', 'dist', 'data');
fs.mkdirSync(to, { recursive: true });
const files = fs.readdirSync(from).filter((f) => f.endsWith('.json'));
for (const f of files) fs.copyFileSync(path.join(from, f), path.join(to, f));
console.log(`copy-data: ${files.length} file JSON → dist/data (${files.join(', ')})`);
