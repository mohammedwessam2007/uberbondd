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

test('Arabizi (Franco-Arabic) is read through consonant skeletons', async () => {
  const { arabiziToConcepts, arabicSkeleton, arabiziSkeleton } = await import('../src/ubermind-meaning.mjs');
  assert.equal(arabiziSkeleton('sharky'), arabicSkeleton('شريكي').replace(/$/, ''));
  assert.match(arabiziToConcepts('sharky 3ayez nesba akbar'), /partner/);
  assert.match(arabiziToConcepts('ana 5ayef'), /afraid|fear/);
  assert.equal(arabiziToConcepts('the weather is nice'), '');
});

test('understanding benchmark: held-out sets stay above their measured floor', async () => {
  const { runBench } = await import('../scripts/ubermind-bench.mjs');
  const t3 = runBench({ split: 'test3' });
  const base = runBench({ split: 'test3', wordsOnly: true });
  assert.ok(t3.hit2 >= 70, `test3 top-2 ${t3.hit2}%`);
  assert.ok(t3.hit2 >= base.hit2 + 30, `meaning layer must beat words-only by 30 points (${t3.hit2} vs ${base.hit2})`);
  assert.ok(Number(t3.falseAlarms.split('/')[0]) <= 1, `false alarms ${t3.falseAlarms}`);
});

test('negated emotions are not heard; negation that is the meaning is kept', async () => {
  const { maskNegatedEmotions } = await import('../src/ubermind-meaning.mjs');
  const sit = q => detectSituations(understandQuestion(q).text).map(s => s.name);
  assert.equal(maskNegatedEmotions('I am not anxious at all'), 'I am not at all');
  assert.deepEqual(sit('I am not anxious at all'), []);
  assert.deepEqual(sit('مش زعلان منه'), []);
  assert.ok(sit('انا زعلان منه').includes('Emotion and manipulation'));
  assert.ok(sit("I'm not angry, just disappointed").includes('Emotion and manipulation'));
  assert.match(understandQuestion('the client won\'t pay').text, /unpaid|invoice/);
});

test('plain Latin words never ride a two-consonant Arabizi skeleton', async () => {
  const { arabiziToConcepts } = await import('../src/ubermind-meaning.mjs');
  assert.doesNotMatch(arabiziToConcepts('sabah el 5eer'), /quit|proud|equity/);
  assert.match(arabiziToConcepts('ana 5ayef'), /afraid/);
});

test('always-on mode skips the full protocol for short questions with no situation', async () => {
  const { needsProtocol } = await import('../scripts/ubermind-hook.mjs');
  const general = { situations: [{ name: 'General (no specific situation detected)' }] };
  const real = { situations: [{ name: 'Negotiation' }] };
  assert.equal(needsProtocol('what time is it in Tokyo', general), false);
  assert.equal(needsProtocol('what time is it in Tokyo', general, { forced: true }), true);
  assert.equal(needsProtocol('my supplier raised prices', real), true);
});
