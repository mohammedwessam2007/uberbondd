// After a buyer says yes or asks the price, turn the async-close decision into a
// ready-to-paste Contra project for the owner. Contra projects are created by
// hand in the Contra app (no API), so this module only prepares text: it never
// contacts the buyer, never creates a project and never requests payment.

import { getUberReplyOffer } from './uberreply-four-offer-genome.mjs';
import { defaultContraFirstCashProjectPlan } from './contra-collection-readiness.mjs';

export const CONTRA_PAYMENT_STEP_VERSION = 'uberbond.contra-payment-step-1.0.0';
const PAYMENT_ACTIONS = new Set(['SCOPE_PRICE_PAYMENT_ONBOARDING', 'ARTIFACT_THEN_SCOPE_PRICE']);
const text = (value, n = 400) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

export function buildContraPaymentStep({ prospect = {}, decision = null, at = new Date() } = {}) {
  if (!decision?.ok || !PAYMENT_ACTIONS.has(decision.nextAction)) return null;
  const offer = getUberReplyOffer(decision.offerId);
  if (!offer) return null;
  const priceUsd = Number(decision.priceUsd) > 0 ? Number(decision.priceUsd) : Number(offer.standardPriceUsd) || null;
  const business = text(prospect.name || prospect.company || prospect.website, 120);
  const issue = prospect.issue || null;
  const scope = [
    text(offer.promise, 300),
    issue?.title ? `Starting point already observed on ${text(issue.evidenceUrl || prospect.website, 200)}: ${text(issue.title, 200)}` : null,
    'Deliverables are accepted by the client inside Contra before escrow is released.'
  ].filter(Boolean);
  return Object.freeze({
    version: CONTRA_PAYMENT_STEP_VERSION,
    provider: 'contra',
    status: 'OWNER_ACTION_REQUIRED',
    ownerAction: 'Create this project in the Contra app, then send the client the Contra link yourself.',
    projectTitle: text(`${offer.publicName} — ${business}`, 160),
    scope,
    priceUsd,
    plan: defaultContraFirstCashProjectPlan({ priceUsd }),
    preparedAt: at.toISOString(),
    // Preparation is not a payment request, an invoice or an accepted price.
    paymentRequestAuthority: 'NONE',
    externalEffectAuthority: 'NONE'
  });
}
