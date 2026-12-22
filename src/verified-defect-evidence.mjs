// Bridge from the verified-defect engine (inquiry-path probe + independent
// re-probe) to the outreach pipeline's audit items.
//
// A defect becomes evidence only if a second, independent probe reproduces the
// same claim key. Everything else is dropped: the pipeline must never pitch a
// defect that does not repeat. Network access is injected (probe), so this
// module itself performs no I/O.

import { sellableFindingsFromProbe, inquiryReprobeVerifier } from './inquiry-findings.mjs';

export const VERIFIED_DEFECT_EVIDENCE_VERSION = 'uberbond.verified-defect-evidence-1.0.0';

const IMPLICATION = Object.freeze({
  TEL_LABEL_DIALS_DIFFERENT_NUMBER: 'A visitor who taps the phone number reaches a different number from the one shown.',
  TEL_LINK_MALFORMED: 'A visitor who taps the phone link on a mobile phone may not be able to call.',
  FORM_SUBMITS_TO_NONEXISTENT_HOST: 'Enquiries sent through the contact form go to a server that does not exist.',
  STRUCTURED_DATA_UNPARSEABLE: 'Search engines and AI assistants cannot read the business details on the site.',
  MACHINE_READABLE_PHONE_DIVERGES: 'Search engines and AI assistants are given a different phone number from the one shown.'
});

/**
 * probe(website) -> inquiry-path probe receipt (e.g. probeInquiryPath bound to
 * its options). Returns audit items for reproduced defects only, plus a small
 * summary for logging.
 */
export async function verifiedDefectAuditItems({ website, probe, now = () => new Date() } = {}) {
  if (typeof probe !== 'function') throw new TypeError('probe function required');
  const first = await probe(website);
  const findings = sellableFindingsFromProbe(first);
  const summary = { version: VERIFIED_DEFECT_EVIDENCE_VERSION, website, discovered: findings.length, reproduced: 0, notReproduced: 0, unobservable: 0 };
  if (!findings.length) return { items: [], summary };
  // A fresh verifier has an empty cache, so this is a second, independent probe.
  const verify = inquiryReprobeVerifier({ probe });
  const items = [];
  for (const finding of findings) {
    const check = await verify(finding);
    if (check.outcome === 'UNOBSERVABLE') { summary.unobservable += 1; continue; }
    if (check.outcome !== 'REPRODUCED') { summary.notReproduced += 1; continue; }
    summary.reproduced += 1;
    const evidence = Array.isArray(check.evidence) && check.evidence.length ? check.evidence : finding.evidence;
    const first = evidence?.[0] || {};
    items.push({
      code: `verified-${finding.code}`,
      title: String(finding.claim || finding.code),
      severity: 4,
      confidence: 0.95,
      category: 'Lead path',
      evidenceUrl: first.url || website,
      evidenceExcerpt: String(first.excerpt || '').slice(0, 320),
      screenshots: {},
      implication: IMPLICATION[finding.code] || 'A customer trying to contact this business may not reach it.',
      service: 'Lead-path repair',
      safeForOutreach: true,
      verified: { claimKey: finding.claimKey, disproof: finding.disproof || null, reproducedAt: now().toISOString(), verifierId: finding.verifierId || null }
    });
  }
  return { items, summary };
}
