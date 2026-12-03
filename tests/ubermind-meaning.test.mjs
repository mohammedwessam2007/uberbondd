import test from 'node:test';
import assert from 'node:assert/strict';
import { understandQuestion, arabicToConcepts, normalizeArabic, arabicStems, expandConcepts } from '../src/ubermind-meaning.mjs';
import { detectSituations } from '../src/ubermind-executor.mjs';

test('Egyptian and MSA Arabic are understood as English concepts', () => {
  assert.equal(normalizeArabic('أَنا زَعْلانة'), 'انا زعلانه');
  assert.ok(arabicStems('وشريكي').includes('شريكي'));
  const c = arabicToConcepts('شريكي بيضحك عليا وعايز نسبة أكبر وأنا زعلان');
  for (const w of ['partner', 'cofounder', 'deceive', 'equity', 'upset']) assert.ok(c.includes(w), `${w} in ${c}`);
  assert.ok(arabicToConcepts('مديري بيتجاهلني').includes('boss'));
  assert.ok(arabicToConcepts('مديري بيتجاهلني').includes('ignore'));
});

test('everyday phrasing maps to the concepts beneath it', () => {
  assert.match(expandConcepts('he ghosted me'), /avoidance/);
  assert.match(expandConcepts('she says I am overreacting'), /gaslighting/);
  assert.match(expandConcepts('sign it today or lose the discount'), /urgency/);
  assert.equal(expandConcepts('the weather is nice'), '');
});

test('situations are detected from meaning, in either language', () => {
  const names = q => detectSituations(understandQuestion(q).text).map(s => s.name);
  assert.ok(names('شريكي بيضحك عليا وعايز نسبة أكبر').includes('Partner or cofounder conflict'));
  assert.ok(names('he ghosted me after I lent him money').includes('People and relationships'));
  assert.ok(names('مديري بيتجاهلني وحاسس إني مش محترم').includes('Leadership and team'));
  assert.equal(understandQuestion('hello').arabic, false);
});
