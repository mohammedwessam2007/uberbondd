import test from 'node:test';
import assert from 'node:assert/strict';
import { detectSituations, routeExecution, buildProtocol, auditAnswer, quoteVerifier, repairInstruction } from '../src/ubermind-executor.mjs';

const cards = Array.from({ length: 52 }, (_, i) => ({ num: i + 1, title: `Card ${i + 1}`, method: `Method ${i + 1}`, falsifier: `Falsifier ${i + 1}` }));
const greene = [...Array.from({ length: 48 }, (_, i) => ({ key: `G48-${String(i + 1).padStart(2, '0')}`, title: `Law ${i + 1}` })), ...Array.from({ length: 33 }, (_, i) => ({ key: `G33-${String(i + 1).padStart(2, '0')}`, title: `Strategy ${i + 1}` }))];
const tensions = [['Risk versus reward', [28, 45, 52], [14, 47, 49], 'basis']];
const passage = 'The price of monopoly is upon every occasion the highest which can be got.';
const route = routeExecution({ question: 'My cofounder wants more equity', cards, greene, lexical: { passages: [{ work: 'Wealth', text: passage, ref: 'x:1-2' }] }, tensions });

test('situations route the question to doctrines, Greene slots and counter-lenses', () => {
  assert.equal(detectSituations('my cofounder wants more equity')[0].name, 'Partner or cofounder conflict');
  assert.equal(detectSituations('should I put my savings into one trade')[0].name, 'Investing and risk');
  assert.ok(route.primary.some(p => p.code === 'C14'));
  assert.ok(route.primary.some(p => p.code === 'G48-02'));
  assert.deepEqual(route.counter.map(c => c.code), ['C28'], 'C14 fired, so the ruin side must be argued');
  assert.equal(route.sweep.length, 133);
  assert.equal(routeExecution({ question: 'zzz', cards, greene }).situations[0].name.startsWith('General'), true);
});

test('protocol lists every primary lens, the counter-lens and all 133 sweep codes', () => {
  const p = buildProtocol(route);
  for (const x of route.primary) assert.ok(p.includes(`[${x.code}]`));
  assert.ok(p.includes('[C28] COUNTER'));
  for (const k of route.sweep) assert.ok(p.includes(k));
  assert.ok(p.includes(passage));
});

function goodAnswer({ drop = null, fakeQuote = false } = {}) {
  const blocks = route.primary.filter(x => x.code !== drop).map(x => `[${x.code}] APPLY: In this situation the lens says to model the equity request against the real contribution, check the documents and the timing, and decide with numbers rather than pressure, keeping the relationship intact where possible.\nFalsifier: checked against the facts; it holds unless runway is short.`);
  const counter = route.counter.map(c => `[${c.code}] COUNTER: Losing a cofounder early can be ruinous, so paying a modest premium may remove a catastrophic tail; this side wins if runway is short.`);
  const sweep = route.sweep.map(k => `${k}:${route.primary.some(p => p.code === k) ? 'A' : 'N'}`).join(' ');
  return [...blocks, ...counter, `As Smith wrote, "${passage}"`, fakeQuote ? 'Greene says "never outshine the master and always conceal your intentions"' : '', 'Decision: offer a milestone-based top-up with fresh vesting.', sweep].join('\n\n');
}

test('a fully applied answer passes; quotes are checked against the library', () => {
  const r = auditAnswer(goodAnswer(), route, { verifyQuote: quoteVerifier([passage]) });
  assert.equal(r.pass, true, r.findings.join('; '));
  assert.equal(r.score, 100);
  assert.deepEqual(r.quotes.map(q => q.verified), [true]);
});

test('skipping one lens, faking a quote, or a lazy answer fails with exact findings', () => {
  const v = quoteVerifier([passage]);
  const skipped = auditAnswer(goodAnswer({ drop: 'C01' }), route, { verifyQuote: v });
  assert.equal(skipped.pass, false);
  assert.ok(skipped.findings.some(f => f.startsWith('C01')));
  const faked = auditAnswer(goodAnswer({ fakeQuote: true }), route, { verifyQuote: v });
  assert.equal(faked.pass, false);
  assert.ok(faked.findings.some(f => f.startsWith('unverified quotation')));
  const lazy = auditAnswer('Talk to your cofounder and be fair. Communication is key.', route, { verifyQuote: v });
  assert.equal(lazy.pass, false);
  assert.equal(lazy.score, 5);
  assert.match(repairInstruction(lazy), /audit FAILED/);
  const thin = auditAnswer(goodAnswer().replace(/Falsifier:[^\n]*/g, ''), route, { verifyQuote: v });
  assert.ok(thin.findings.some(f => f.includes('falsifier not run')));
});
