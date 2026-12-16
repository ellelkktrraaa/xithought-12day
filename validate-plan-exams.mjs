import fs from 'node:fs'; import vm from 'node:vm';
const ctx = { window: { CARDS: [], QUESTIONS: [], PLAN: [], EXAMS: [] } }; vm.createContext(ctx);
for (const f of ['cards-1.js','cards-2.js','cards-3.js','questions-real.js','questions-extra.js','plan.js','exams.js']) vm.runInContext(fs.readFileSync('src/data/' + f, 'utf8'), ctx);
const { CARDS, QUESTIONS, PLAN, EXAMS } = ctx.window;
const cardIds = new Set(CARDS.map(c => c.id)); const qIds = new Set(QUESTIONS.map(q => q.id));
let errs = [];
if (PLAN.length !== 12) errs.push('plan length ' + PLAN.length);
const seen = new Map();
for (const d of PLAN) {
  for (const id of d.cards) { if (!cardIds.has(id)) errs.push(`plan day ${d.day} missing card ${id}`); seen.set(id, (seen.get(id) || 0) + 1); }
}
for (const id of cardIds) { if (!seen.has(id)) errs.push('card not in plan: ' + id); if (seen.get(id) > 1) errs.push('card repeated in plan: ' + id); }
for (const e of EXAMS) {
  if (!e.questionIds || !e.questionIds.length) errs.push('exam no q ' + e.id);
  for (const id of e.questionIds) if (!qIds.has(id)) errs.push(`exam ${e.id} missing q ${id}`);
  console.log(e.id, 'questions', e.questionIds.length);
}
console.log('plan covered cards', seen.size, 'of', cardIds.size);
if (errs.length) { console.log('ERRORS\n' + errs.join('\n')); process.exitCode = 1; } else console.log('OK');
