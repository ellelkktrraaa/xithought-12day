import fs from 'node:fs';
import vm from 'node:vm';
const files = ['cards-1.js','cards-2.js','cards-3.js','questions-real.js','questions-extra.js'];
const ctx = { window: { CARDS: [], QUESTIONS: [] } };
vm.createContext(ctx);
for (const f of files) vm.runInContext(fs.readFileSync('src/data/' + f, 'utf8'), ctx, { filename: f });
const cards = ctx.window.CARDS, qs = ctx.window.QUESTIONS;
const cardIds = new Set(cards.map(c => c.id));
const qIds = new Set(qs.map(q => q.id));
let errors = [];
console.log('cards', cards.length, 'questions', qs.length);
if (cardIds.size !== cards.length) errors.push('duplicate card ids');
if (qIds.size !== qs.length) errors.push('duplicate question ids');
for (const c of cards) {
  if (!c.id || !c.title || !Array.isArray(c.points) || c.points.length === 0) errors.push('bad card ' + c.id);
  if (!Array.isArray(c.cloze) || c.cloze.length === 0) errors.push('no cloze ' + c.id);
  for (const r of c.related || []) if (!cardIds.has(r)) errors.push('card related missing ' + c.id + ' -> ' + r);
  for (const z of (c.cloze || [])) {
    if (!z.stem || !Array.isArray(z.answers) || !z.answers.length) errors.push('bad cloze ' + c.id);
    const n = (z.stem.match(/_{2,}/g) || []).length;
    if (n !== 1) errors.push('cloze expected 1 blank ' + c.id + ': ' + n);
  }
}
const validLetters = 'ABCDEFGH';
for (const q of qs) {
  if (!q.id || !q.type || !q.stem) errors.push('bad q ' + q.id);
  if (!q.cards || !q.cards.length) errors.push('q no cards ' + q.id);
  for (const k of q.cards || []) if (!cardIds.has(k)) errors.push('q missing card ' + q.id + ' -> ' + k);
  if (q.type === 'subjective') {
    if (!q.answerCard || !cardIds.has(q.answerCard)) errors.push('missing answerCard ' + q.id + ' -> ' + q.answerCard);
    continue;
  }
  if (!Array.isArray(q.options) || q.options.length < 2) errors.push('bad options ' + q.id);
  if (!Array.isArray(q.answer) || !q.answer.length) errors.push('no answer ' + q.id);
  for (const a of q.answer || []) {
    if (!validLetters.includes(a)) errors.push('bad answer letter ' + q.id + ' ' + a);
    const idx = (q.options || []).findIndex((_, i) => validLetters[i] === a);
    if (idx < 0) errors.push('answer outside options ' + q.id + ' ' + a);
  }
  if (new Set(q.answer || []).size !== (q.answer || []).length) errors.push('dup answer ' + q.id);
  if (q.type === 'single' && q.answer.length !== 1) errors.push('single not one ' + q.id);
  if (q.explanation === undefined) errors.push('no explanation ' + q.id);
}
const refCount = {};
for (const c of cards) refCount[c.id] = qs.filter(q => (q.cards || []).includes(c.id) || q.answerCard === c.id).length;
console.log('type counts', qs.reduce((a,q)=>{a[q.type]=(a[q.type]||0)+1;return a;},{}));
console.log('orphan cards', cards.filter(c=>!refCount[c.id]).map(c=>c.id).join(', ') || 'none');
console.log('cards by q count min/max', Math.min(...Object.values(refCount)), Math.max(...Object.values(refCount)));
if (errors.length) { console.log('ERRORS', errors.length); console.log(errors.join('\n')); process.exitCode = 1; } else console.log('OK');
