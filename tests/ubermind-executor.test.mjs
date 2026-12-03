import test from 'node:test';
import assert from 'node:assert/strict';
import { detectSituations, routeExecution, buildProtocol, auditAnswer, auditEmotionalRead, quoteVerifier, repairInstruction } from '../src/ubermind-executor.mjs';
import { EQ_LENSES } from '../src/ubermind-eq.mjs';

const cards = Array.from({ length: 52 }, (_, i) => ({ num: i + 1, title: `Card ${i + 1}`, method: `Method ${i + 1}`, falsifier: `Falsifier ${i + 1}` }));
const greene = [...Array.from({ length: 48 }, (_, i) => ({ key: `G48-${String(i + 1).padStart(2, '0')}`, title: `Law ${i + 1}` })), ...Array.from({ length: 33 }, (_, i) => ({ key: `G33-${String(i + 1).padStart(2, '0')}`, title: `Strategy ${i + 1}` }))];
const eq = EQ_LENSES.map(e => ({ code: e.code, name: e.name, method: e.method, falsifier: e.falsifier, source: e.source, evidence: e.evidence }));
const tensions = [['Risk versus reward', [28, 45, 52], [14, 47, 49], 'basis']];
const passage = 'The price of monopoly is upon every occasion the highest which can be got.';
const passage2 = 'Anger is a short madness, and the angry man should wait before he answers.';
const idea = { id: 'FM0042', title: 'Idea', text: 'Some founder idea.' };
const route = routeExecution({ question: 'My cofounder wants more equity', cards, greene, eq, lexical: { passages: [{ work: 'Wealth', text: passage, ref: 'x:1-2' }, { work: 'Anger', text: passage2, ref: 'y:1-2' }], ideas: [idea] }, tensions });

test('EQ lenses are well-formed, unique and honest about evidence and rights', () => {
  assert.equal(new Set(EQ_LENSES.map(e => e.code)).size, EQ_LENSES.length);
  assert.ok(EQ_LENSES.length >= 40);
  for (const e of EQ_LENSES) {
    assert.match(e.code, /^E\d{2}$/);
    assert.ok(['STRONG', 'MODERATE', 'CONTESTED', 'PHILOSOPHICAL'].includes(e.evidence), e.code);
    assert.ok(Boolean(e.library) !== Boolean(e.reference), `${e.code} must be either library full text or reference only`);
    assert.ok(e.method.length > 40 && e.falsifier.length > 20, e.code);
  }
});

test('situations route the question to doctrines, Greene slots, EQ lenses and counter-lenses', () => {
  assert.equal(detectSituations('my cofounder wants more equity')[0].name, 'Partner or cofounder conflict');
  assert.equal(detectSituations('should I put my savings into one trade')[0].name, 'Investing and risk');
  assert.ok(detectSituations('he keeps gaslighting me and I feel angry').some(s => s.name === 'Emotion and manipulation'));
  assert.ok(route.primary.some(p => p.code === 'C14'));
  assert.ok(route.primary.some(p => p.code === 'G48-02'));
  assert.ok(route.primary.some(p => p.code === 'E22'), 'partner conflict pulls Gottman');
  assert.deepEqual(route.counter.map(c => c.code), ['C28'], 'C14 fired, so the ruin side must be argued');
  assert.equal(route.sweep.length, 133 + EQ_LENSES.length);
  assert.equal(routeExecution({ question: 'zzz', cards, greene, eq }).situations[0].name.startsWith('General'), true);
});

test('protocol demands the emotional read, every lens, the crossover and the full sweep', () => {
  const p = buildProtocol(route);
  assert.ok(p.includes('Emotional read:'));
  for (const x of route.primary) assert.ok(p.includes(`[${x.code}]`));
  assert.ok(p.includes('[C28] COUNTER'));
  assert.ok(p.includes('[FM0042]'));
  for (const k of route.sweep) assert.ok(p.includes(k));
  assert.ok(p.includes(passage) && p.includes('at least 2'));
});

const party = (who, emo) => `Party: ${who}\nEmotions: ${emo} (cue: what was said in the last meeting); confidence medium.\nNeeds/fears: needs fairness and recognition for ${who === 'Me' ? 'shipping the product' : 'the sales pipeline'}; fears losing control.\nFace/status: being seen as the ${who === 'Me' ? 'difficult' : 'weaker'} founder by the team.\nManipulation check: ${who === 'Me' ? 'risk that I use guilt to win the point' : 'watch for urgency framing around the round'}.\nWords to use: '${who === 'Me' ? 'It seems the equity question feels urgent to you' : 'What would make this split feel fair to you?'}'\nWords to avoid: '${who === 'Me' ? 'You always' : 'You owe me'}'.`;

const POOL = 'ledger vesting cliff dilution runway covenant roster pipeline launch audit board escrow milestone tranche option warrant buyback valuation ratchet bridge drag tag lockup clawback deadline sprint quota retention churn margin payroll hiring leverage coalition alliance tempo signal threat repair apology trust boundary candour silence pressure credit blame record memo witness timeline evidence ledgerbook spreadsheet calendar standup review'.split(' ');
const uniq = (i, n) => Array.from({ length: n }, (_, k) => POOL[(i * 7 + k * 3) % POOL.length] + (k % 2 ? 's' : '')).join(' ');

const UNDERSTANDING = 'Understanding:\nSituation in my words: my cofounder is asking for more equity while our trust is already strained, so the request is partly about status and security, not only money.\nHidden concepts: status threat, loss aversion, fairness, dependence\nLens selection: none, the routed lenses already cover status, fairness and dependence for this equity request.';

function goodAnswer({ drop = null, fakeQuote = false, oneParty = false, boiler = false, generic = false, noResult = false, understanding = UNDERSTANDING, extra = [] } = {}) {
  const emo = [understanding, 'Emotional read:', party('Me', 'anger and guilt'), oneParty ? '' : party('Cofounder', 'anxiety about status')].join('\n\n');
  const blocks = [...route.primary, ...extra].filter(x => x.code !== drop).map((x, i) => {
    const lens = `${x.title} ${x.method || ''}`;
    const body = boiler
      ? 'In this situation the lens says to model the equity request against the real contribution, check the documents and the timing, and decide with numbers rather than pressure, keeping the relationship intact.'
      : `Using ${lens}, the ${generic ? 'general position' : "cofounder's equity demand"} looks different: ${uniq(i, 9)}. So step ${i + 1} is to ${uniq(i + 40, 7)} before ${generic ? 'anything else' : 'any equity change'}, because ${uniq(i + 80, 6)}.`;
    return `[${x.code}] APPLY: ${body}\nFalsifier: ${noResult ? 'considered it.' : `it holds unless ${uniq(i + 120, 3)} changes.`}`;
  });
  const counter = route.counter.map(c => `[${c.code}] COUNTER: Losing a cofounder early can be ruinous, so paying a modest premium may remove a catastrophic tail; this side wins if runway is short.`);
  const sweep = route.sweep.map(k => `${k}:${route.primary.some(p => p.code === k) ? 'A' : 'N'}`).join(' ');
  return [emo, ...blocks, ...counter, '[FM0042] NOT RELEVANT: the idea concerns a different domain from this dispute.', `As Smith wrote, "${passage}" and Seneca: "${passage2}"`, fakeQuote ? 'Greene says "never outshine the master and always conceal your intentions"' : '', 'Decision: offer a milestone-based top-up with fresh vesting.', sweep].join('\n\n');
}

test('a fully applied answer passes; quotes are checked against the library', () => {
  const r = auditAnswer(goodAnswer(), route, { verifyQuote: quoteVerifier([passage, passage2]) });
  assert.equal(r.pass, true, r.findings.join('; '));
  assert.equal(r.score, 100);
  assert.deepEqual(r.quotes.map(q => q.verified), [true, true]);
  assert.equal(r.emotional.parties.length, 2);
});

test('skipping a lens, one-sided emotions, missing fields, fake or too few quotes all fail', () => {
  const v = quoteVerifier([passage, passage2]);
  const skipped = auditAnswer(goodAnswer({ drop: 'E22' }), route, { verifyQuote: v });
  assert.equal(skipped.pass, false);
  assert.ok(skipped.findings.some(f => f.startsWith('E22')));
  const faked = auditAnswer(goodAnswer({ fakeQuote: true }), route, { verifyQuote: v });
  assert.ok(faked.findings.some(f => f.startsWith('unverified quotation')));
  const one = auditAnswer(goodAnswer({ oneParty: true }), route, { verifyQuote: v });
  assert.equal(one.pass, false);
  assert.ok(one.findings.some(f => f.startsWith('emotional read')));
  const noAvoid = auditEmotionalRead(goodAnswer().replace(/Words to avoid[^\n]*/g, ''));
  assert.equal(noAvoid.ok, false);
  assert.match(noAvoid.why, /Words to avoid/);
  const fewQuotes = auditAnswer(goodAnswer().replace(/ and Seneca: "[^"]*"/, ''), route, { verifyQuote: v });
  assert.ok(fewQuotes.findings.some(f => f.includes('verified library quotation')));
  const lazy = auditAnswer('Talk to your cofounder and be fair. Communication is key.', route, { verifyQuote: v });
  assert.equal(lazy.pass, false);
  assert.ok(lazy.score <= 5);
  assert.match(repairInstruction(lazy), /audit FAILED/);
  const thin = auditAnswer(goodAnswer().replace(/Falsifier:[^\n]*/g, ''), route, { verifyQuote: v });
  assert.ok(thin.findings.some(f => f.includes('falsifier not run')));
});

test('quality gates: boilerplate, generic, resultless falsifiers and copied party reads fail', () => {
  const v = quoteVerifier([passage, passage2]);
  const boiler = auditAnswer(goodAnswer({ boiler: true }), route, { verifyQuote: v });
  assert.equal(boiler.pass, false);
  assert.ok(boiler.primary.every(p => p.boilerplate.length), 'every templated block is caught');
  const generic = auditAnswer(goodAnswer({ generic: true }), route, { verifyQuote: v });
  assert.ok(generic.findings.some(f => f.includes('generic')), generic.findings.join('; '));
  const noResult = auditAnswer(goodAnswer({ noResult: true }), route, { verifyQuote: v });
  assert.ok(noResult.findings.some(f => f.includes('no result stated')));
  const twin = goodAnswer().replace(/Party: Cofounder[\s\S]*?Words to avoid[^\n]*/, party('Cofounder2', 'anger and guilt').replace('Cofounder2', 'Cofounder').replace(/the sales pipeline|weaker|watch for urgency framing around the round|What would make this split feel fair to you\?|You owe me/g, m => ({ 'the sales pipeline': 'shipping the product', weaker: 'difficult', 'watch for urgency framing around the round': 'risk that I use guilt to win the point', 'What would make this split feel fair to you?': 'It seems the equity question feels urgent to you', 'You owe me': 'You always' })[m]));
  assert.equal(auditEmotionalRead(twin).ok, false);
});

test('quotes pair in order: text between two separate quotations is not a quotation', async () => {
  const { extractQuotes } = await import('../src/ubermind-executor.mjs');
  const t = 'He said "overreacting" to deflect, and as Seneca wrote, "Anger is a short madness, and the angry man should wait before he answers."';
  assert.deepEqual(extractQuotes(t), ['Anger is a short madness, and the angry man should wait before he answers.']);
});

test('understanding stage: required, and lenses selected by meaning must be fully applied', () => {
  const v = quoteVerifier([passage, passage2]);
  const none = auditAnswer(goodAnswer({ understanding: '' }), route, { verifyQuote: v });
  assert.equal(none.pass, false); assert.ok(none.findings.some(f => f.startsWith('understanding')));
  const pick = UNDERSTANDING.replace(/Lens selection:.*$/, 'Lens selection: E50 because pressure to conform shapes my response to the equity ask; C52 because ruin matters.');
  const lazyPick = auditAnswer(goodAnswer({ understanding: pick }), route, { verifyQuote: v });
  assert.equal(lazyPick.pass, false, 'selected lenses without blocks fail');
  assert.ok(lazyPick.findings.some(f => f.startsWith('E50')) && lazyPick.findings.some(f => f.startsWith('C52')));
  const extra = route.catalog.filter(c => c.code === 'E50' || c.code === 'C52');
  const full = auditAnswer(goodAnswer({ understanding: pick, extra }), route, { verifyQuote: v });
  assert.equal(full.pass, true, full.findings.join('; '));
  assert.deepEqual(full.understanding.selected.sort(), ['C52', 'E50']);
});
