import test from 'node:test';
import assert from 'node:assert/strict';
import { buildContraPaymentStep } from '../src/contra-payment-step.mjs';
import { compileUberReplyAsyncCloseDecision } from '../src/uberreply-four-offer-genome.mjs';

const prospect = { name: 'Example Plumbing', website: 'https://plumber.example.test/', issue: { title: 'The number shown as (555) 123-4567 dials (555) 123-4568 when tapped', evidenceUrl: 'https://plumber.example.test/' } };

test('a price question produces a ready-to-paste Contra project with the offer price and no payment authority', () => {
  const decision = compileUberReplyAsyncCloseDecision({ offerId: 'LEAD_TO_BOOKING_LEAK_AUDIT', replyState: 'PRICE' });
  const step = buildContraPaymentStep({ prospect, decision, at: new Date('2026-12-03T00:00:00Z') });
  assert.equal(step.provider, 'contra'); assert.equal(step.status, 'OWNER_ACTION_REQUIRED');
  assert.equal(step.priceUsd, 1500);
  assert.match(step.projectTitle, /Agency Revenue Leak Proof Pack — Example Plumbing/);
  assert.ok(step.scope.some(line => line.includes('(555) 123-4568')));
  assert.equal(step.plan.projectType, 'ONE_TIME_FIXED_ESCROW');
  assert.equal(step.paymentRequestAuthority, 'NONE'); assert.equal(step.externalEffectAuthority, 'NONE');
});

test('a yes also prepares the project; no, not-now and wrong-person never do', () => {
  const yes = compileUberReplyAsyncCloseDecision({ offerId: 'LEAD_TO_BOOKING_LEAK_AUDIT', replyState: 'YES' });
  assert.ok(buildContraPaymentStep({ prospect, decision: yes }));
  for (const replyState of ['NO', 'STOP', 'NOT_NOW', 'WRONG_PERSON']) {
    const d = compileUberReplyAsyncCloseDecision({ offerId: 'LEAD_TO_BOOKING_LEAK_AUDIT', replyState });
    assert.equal(buildContraPaymentStep({ prospect, decision: d }), null, replyState);
  }
  assert.equal(buildContraPaymentStep({ prospect, decision: null }), null);
});
