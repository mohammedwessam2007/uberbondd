import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { config as baseConfig } from '../src/config.mjs';
import { JsonStore } from '../src/store.mjs';
import { Pipeline } from '../src/pipeline.mjs';

const site = 'https://plumber.example.test/';
const telFinding = {
  code: 'TEL_LABEL_DIALS_DIFFERENT_NUMBER',
  title: 'The number shown as (555) 123-4567 dials (555) 123-4568 when tapped',
  firstTouchUse: 'MAY_STATE_AS_OBSERVED_FACT',
  evidence: [{ url: site, excerpt: '<a href="tel:5551234568">(555) 123-4567</a>' }],
  thirtySecondDisproof: 'Open the homepage on a phone and tap the number.'
};
const fakeCrawl = async website => ({
  website, startedAt: new Date().toISOString(), errors: [],
  pages: [{ url: website, status: 200, title: 'Example Plumbing', html: '<html><body><h1>Example Plumbing</h1><a href="tel:5551234568">(555) 123-4567</a><a href="mailto:office@plumber.example.test">Email</a></body></html>', text: 'Example Plumbing (555) 123-4567 office@plumber.example.test', links: [], forms: [], screenshots: {}, metrics: {} }]
});

async function run(flag) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ub-e2e-'));
  const store = new JsonStore(dir); await store.init();
  const cfg = structuredClone({ ...baseConfig, dataDir: dir, storeBackend: 'json', allowLocalFixtures: true, evidence: { verifiedDefects: flag } });
  cfg.ai = { ...cfg.ai, provider: 'rules' };
  cfg.leadGeneration = { ...(cfg.leadGeneration || {}), providerCallsEnabled: false };
  await store.add('campaigns', { id: 'camp-1', name: 'test', approved: true, minScore: 0, niche: 'plumbing', createdAt: new Date().toISOString() });
  await store.add('prospects', { id: 'p-1', campaignId: 'camp-1', website: site, name: 'Example Plumbing', niche: 'plumbing', status: 'queued', createdAt: new Date().toISOString() });
  let probes = 0;
  const pipeline = new Pipeline(store, cfg, {
    crawlSite: fakeCrawl,
    inquiryProbe: async () => { probes += 1; return { website: site, analysis: { verdict: 'OBSERVED', findings: [telFinding] } }; },
    sendEmail: async () => { throw new Error('dry run: nothing may be sent'); }
  });
  const prospect = await store.get('prospects', 'p-1');
  let error = null;
  try { await pipeline.processProspect(prospect); } catch (e) { error = e; }
  const after = await store.get('prospects', 'p-1');
  const messages = await store.list('messages');
  fs.rmSync(dir, { recursive: true, force: true });
  return { after, probes, error, messages };
}

test('with the flag on, a reproduced lead-path defect becomes the pitched issue and nothing is sent', async () => {
  const { after, probes, error, messages } = await run(true);
  assert.equal(error, null, String(error?.stack || error));
  assert.equal(probes, 2, 'probe + independent re-probe');
  assert.equal(after.issue?.code, 'verified-TEL_LABEL_DIALS_DIFFERENT_NUMBER');
  assert.equal(after.issue?.safeForOutreach, true);
  assert.equal(messages.length, 0);
});

test('with the flag off, the probe is never called', async () => {
  const { probes, error } = await run(false);
  assert.equal(error, null, String(error?.stack || error));
  assert.equal(probes, 0);
});
