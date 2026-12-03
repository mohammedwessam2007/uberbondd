import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyUberReply } from '../src/uberreply-taxonomy.mjs';
import { classifyReply } from '../src/ai.mjs';

test('an interested reply that quotes our footer is never suppressed', () => {
  const r = classifyUberReply('Sounds useful, send it over.\n\n> Reply STOP or unsubscribe to opt out.\n> 123 Example St');
  assert.equal(r.label, 'positive'); assert.equal(r.suppressionRecommended, false);
  const r2 = classifyUberReply('Yes please.\n\nOn Mon, Dec 1, 2026 at 10:00 AM Nadia wrote:\nTo unsubscribe, reply STOP.');
  assert.equal(r2.label, 'positive'); assert.equal(r2.suppressionRecommended, false);
});

test('bare STOP, opt me out and Arabic opt-outs are suppressed deterministically', () => {
  for (const body of ['STOP', 'stop.', 'Please opt me out', 'من فضلك أزلني من القائمة', 'لا ترسل لي مرة أخرى', 'إلغاء الاشتراك']) {
    const r = classifyUberReply(body);
    assert.equal(r.label, 'optout', body); assert.equal(r.suppressionRecommended, true, body); assert.ok(r.confidence >= 0.8, body);
  }
  for (const body of ['غير مهتم', 'مش مهتم شكرا']) {
    const r = classifyUberReply(body);
    assert.equal(r.label, 'negative', body); assert.equal(r.suppressionRecommended, true, body);
  }
});

test('asking for details is interest, not an objection; Arabic interest is positive', () => {
  assert.equal(classifyUberReply('Yes, send me more details please').label, 'positive');
  assert.equal(classifyUberReply('مهتم، ابعتلي التفاصيل').label, 'positive');
});

test('classifyReply falls back to the deterministic result when no AI model is authorized', async () => {
  const r = await classifyReply({}, 'Can you stop by on Tuesday?');
  assert.equal(r.label, 'neutral'); assert.equal(r.source, 'deterministic-fallback'); assert.equal(r.suppressionRecommended, false);
});
