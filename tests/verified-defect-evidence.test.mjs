import test from 'node:test';
import assert from 'node:assert/strict';
import { verifiedDefectAuditItems } from '../src/verified-defect-evidence.mjs';

const site = 'https://plumber.example.test/';
const telFinding = {
  code: 'TEL_LABEL_DIALS_DIFFERENT_NUMBER',
  title: 'The number shown as (555) 123-4567 dials (555) 123-4568 when tapped',
  firstTouchUse: 'MAY_STATE_AS_OBSERVED_FACT',
  evidence: [{ url: site, excerpt: '<a href="tel:5551234568">(555) 123-4567</a>' }],
  thirtySecondDisproof: 'Open the homepage on a phone and tap the number.'
};
const question = { ...telFinding, code: 'ALWAYS_OPEN_CLAIM_VS_DECLARED_HOURS', title: 'Hours may conflict', firstTouchUse: 'ASK_DONT_ASSERT' };
const receipt = findings => ({ website: site, analysis: { verdict: 'OBSERVED', findings } });
const sequence = receipts => { let i = 0; const calls = []; return { calls, probe: async w => { calls.push(w); return receipts[Math.min(i++, receipts.length - 1)]; } }; };

test('a defect that reproduces on an independent second probe becomes pipeline evidence', async () => {
  const s = sequence([receipt([telFinding, question]), receipt([telFinding])]);
  const { items, summary } = await verifiedDefectAuditItems({ website: site, probe: s.probe, now: () => new Date('2026-12-03T00:00:00Z') });
  assert.equal(s.calls.length, 2);
  assert.equal(items.length, 1);
  assert.equal(items[0].code, 'verified-TEL_LABEL_DIALS_DIFFERENT_NUMBER');
  assert.equal(items[0].safeForOutreach, true); assert.ok(items[0].confidence >= 0.8);
  assert.equal(items[0].evidenceUrl, site);
  assert.match(items[0].implication, /different number/);
  assert.equal(summary.discovered, 1); assert.equal(summary.reproduced, 1);
});

test('a defect that does not reproduce is dropped', async () => {
  const s = sequence([receipt([telFinding]), receipt([])]);
  const { items, summary } = await verifiedDefectAuditItems({ website: site, probe: s.probe });
  assert.equal(items.length, 0); assert.equal(summary.notReproduced, 1);
});

test('questions are never evidence and an unobservable second probe yields nothing', async () => {
  const onlyQuestion = sequence([receipt([question])]);
  assert.equal((await verifiedDefectAuditItems({ website: site, probe: onlyQuestion.probe })).items.length, 0);
  assert.equal(onlyQuestion.calls.length, 1);
  const unobservable = sequence([receipt([telFinding]), { website: site, analysis: { verdict: 'NOT_OBSERVABLE_FROM_STATIC_HTML', findings: [] } }]);
  const r = await verifiedDefectAuditItems({ website: site, probe: unobservable.probe });
  assert.equal(r.items.length, 0); assert.equal(r.summary.unobservable, 1);
});
