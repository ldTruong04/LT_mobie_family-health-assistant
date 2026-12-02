import assert from 'node:assert/strict';
import { cosineSimilarity, loadFaq } from '../../src/services/embedding.service';

const identical = cosineSimilarity([1, 0, 1], [1, 0, 1]);
assert.ok(Math.abs(identical - 1) < 1e-9, 'Identical vectors should have cosine similarity 1');

const orthogonal = cosineSimilarity([1, 0], [0, 1]);
assert.equal(orthogonal, 0, 'Orthogonal vectors should have cosine similarity 0');

const faq = loadFaq();
assert.ok(faq.length >= 4, 'FAQ dataset should contain at least 4 health entries');
assert.ok(faq.every((item) => item.question.trim() && item.answer.trim()), 'FAQ entries need question and answer');

console.log(`Embedding retrieval unit tests passed (${faq.length} FAQ entries).`);
