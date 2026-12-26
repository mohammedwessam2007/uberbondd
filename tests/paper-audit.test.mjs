// Lease checks and deal papers. Every company, person and amount here is made up.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { findClauses, pagesOf, readPaper, sentences } from '../src/clause-finder.mjs';
import { checkBill, leaseReport, readLease } from '../src/lease-audit.mjs';
import { concentration, dealReport, leakCheck, redFlags, release, seal, unseal } from '../src/deal-vault.mjs';

const LEASE = pagesOf('LEASE AGREEMENT. Tenant\'s Proportionate Share means 4.25% of the Building.\n\fOperating Costs shall not include capital improvements, leasing commissions, legal fees or mortgage payments. Controllable Operating Costs shall not increase by more than five percent (5%) over the prior year.\n\fLandlord may charge an administrative fee not to exceed ten percent (10%) of Operating Costs.\n\fTenant may audit the books within ninety (90) days after receipt of the statement. No auditor may be paid on a contingent basis. If the audit shows an overcharge above 4%, Landlord pays the cost of the audit.\n');
const terms = changes => ({ ...readLease(LEASE), confirmed: true, ...changes }); const bill = changes => ({ year: 2025, received: '2026-11-01', sharePercent: 5, tenantBilled: 6900, adminFee: 18000, lastYearControllable: 60000, lines: [{ name: 'Snow removal', amount: 40000, controllable: true }, { name: 'Cleaning', amount: 30000, controllable: true }, { name: 'Property tax', amount: 30000 }, { name: 'Roof replacement', amount: 20000 }], ...changes }); const today = new Date('2026-12-26');

test('the lease gives terms with a page, and they stay suggestions', () => {
  const found = readLease(LEASE); assert.equal(found.confirmed, false); assert.deepEqual([found.sharePercent.value, found.sharePercent.page, found.capPercent.value, found.capPercent.page, found.adminPercent.value, found.auditDays.value, found.noSharePay.page, found.auditCostPercent.value], [4.25, 1, 5, 2, 10, 90, 4, 4]);
  assert.deepEqual(Object.keys(found.excluded).sort(), ['capital improvements', 'leasing costs', 'legal fees', 'loan payments']); assert.throws(() => checkBill(found, bill()), /confirmed/); assert.deepEqual(readLease(pagesOf('Nothing useful here at all.')).sharePercent, null);
  const wrong = readLease(pagesOf('Expenses for Tenant\'s Proportionate Share shall not increase more than five percent (5%) of the prior year. If a dispute after an audit is resolved for Tenant, Landlord shall refund the overpayment within thirty (30) days. Tenant shall deliver a balance sheet prepared by a certified public accountant for review of the Landlord. The deposit is contingent on approval.')); assert.deepEqual([wrong.sharePercent, wrong.auditDays, wrong.certifiedOnly, wrong.noSharePay], [null, null, null, null], 'mistakes that real leases caused'); assert.equal(readLease(pagesOf('The cap is on a non-cumulative basis.')).capCumulative, null);
});

test('the amounts are exact, and no dollar counts twice', () => {
  const result = checkBill(terms(), bill(), { today });
  // kept: 63,000 at the limit + 30,000 tax = 93,000; fee 10% = 9,300; 4.25% of 102,300 = 4,347.75
  assert.deepEqual([result.billed, result.allowed, result.over], [690000, 434775, 255225]); assert.equal(result.steps.reduce((sum, step) => sum + step.cents, 0), result.over); assert.deepEqual(result.steps.map(step => step.cents), [100000, 35000, 43500, 76725]);
  assert.deepEqual([result.deadline, result.late, result.shareOfRefundAllowed, result.ownerPaysAudit], ['2027-01-30', false, false, true]); const text = leaseReport(result); assert.match(text, /\$2,552\.25 too high/); assert.match(text, /lease page 2/); assert.match(text, /fixed price/); assert.doesNotMatch(text, /fraud|cheat|dishonest/i);
});

test('a fair bill gives no claim, and doubts become questions', () => {
  const fair = checkBill(terms(), bill({ sharePercent: 4.25, tenantBilled: 4347.75, adminFee: 9300, lines: [{ name: 'Cleaning', amount: 63000, controllable: true }, { name: 'Property tax', amount: 30000 }] }), { today }); assert.equal(fair.over, 0); assert.match(leaseReport(fair), /No amount above/);
  const lower = checkBill(terms(), bill({ sharePercent: 4, tenantBilled: 3000, adminFee: 0, lines: [{ name: 'Tax', amount: 75000 }] }), { today }); assert.equal(lower.over, 0); assert.match(lower.ask.join(' '), /lower share/); const twice = checkBill(terms(), bill({ lines: [{ name: 'Security', amount: 500 }, { name: 'security ', amount: 500 }], adminFee: 0, tenantBilled: 50 }), { today }); assert.match(twice.ask.join(' '), /stand twice/); assert.ok(!twice.steps.some(step => /twice/.test(step.title)));
  assert.equal(checkBill(terms(), bill({ received: '2026-01-01' }), { today }).late, true); assert.match(checkBill(terms({ auditDays: null }), bill(), { today }).ask.join(' '), /last day to object is unknown/); assert.match(checkBill(terms(), bill({ lastYearControllable: null }), { today }).ask.join(' '), /last year/);
  for (const broken of [{ lines: [] }, { sharePercent: 0 }, { tenantBilled: 'x' }, { lines: [{ name: 'a', amount: '' }] }]) assert.throws(() => checkBill(terms(), bill(broken), { today }));
});

const PAPERS = [{ name: 'Supply Blue Harbor.txt', scans: [], pages: ['SUPPLY AGREEMENT between Blue Harbor Foods Inc. and Kestrel Tools GmbH. Contact: Maria Lopez, maria@blueharbor.example, +1 (512) 555-0100. Blue Harbor may terminate this Agreement for convenience with 30 days notice.', 'Neither party may assign this Agreement without prior written consent. Upon a change of control of Blue\nHarbor Foods Inc., Kestrel Tools may end it. 12 Harbor Point Road. IBAN DE89 3704 0044 0532 0130 00.'] }, { name: 'scan.pdf', scans: [1], pages: [' '] }];

test('red flags come with paper, page and a question, and pictures are named', () => {
  const flags = redFlags(PAPERS); assert.deepEqual([...new Set(flags.map(flag => flag.title))].sort(), ['May leave at any time', 'Sale of the company', 'Transfer needs a yes']); assert.equal(flags.find(flag => flag.title === 'Sale of the company').page, 2);
  const customers = concentration([{ name: 'A', amount: '600', ends: '2027-03-01' }, { name: 'a ', amount: '100', ends: '' }, { name: 'B', amount: '300', ends: '2029-01-01' }], { today }); assert.deepEqual([customers.customers, customers.first, customers.firstFive, customers.endsWithinYear, customers.noEndDate], [2, 70, 100, 60, 1]); assert.throws(() => concentration([{ name: 'A', amount: 'x' }]));
  const text = dealReport({ papers: PAPERS, flags, customers }); assert.match(text, /scan\.pdf: page 1/); assert.match(text, /largest customer brings 70%/);
});

test('no name leaves in the copy, and the copy opens again', () => {
  const { sealed, key } = seal(PAPERS, { names: ['Kestrel'] }); const text = JSON.stringify(sealed); assert.doesNotMatch(text, /Harbor Foods|Kestrel|Lopez|blueharbor|555|DE89|Point Road|Supply Blue/i); assert.match(text, /\[COMPANY-1\]/);
  const check = leakCheck(sealed, key); assert.deepEqual([check.known, check.shapes], [[], []]); assert.throws(() => release(sealed, key, 'x'), /words to review/); assert.ok(release(sealed, key, check.fingerprint).length > 100);
  assert.equal(unseal(sealed[0].pages[0], key).replace(/\s+/g, ' '), PAPERS[0].pages[0]); assert.throws(() => release([{ name: 'p', pages: ['Call Kestrel Tools'] }], key, 'x'), /Still inside/); assert.throws(() => release([{ name: 'p', pages: ['a@b.example'] }], {}, 'x'), /MAIL/);
  const hidden = seal([{ name: 'a', pages: ['Zorblax signed it.'] }]); assert.deepEqual(leakCheck(hidden.sealed, hidden.key).review, ['Zorblax'], 'an unknown name is shown to a person'); assert.doesNotMatch(seal([{ name: 'a', pages: ['Call (512) 555-0100, 512.555.0100, +44 20 7946 0958 or +15125550100. On 2026-12-26.'] }]).sealed[0].pages[0], /555|7946/); assert.match(seal([{ name: 'a', pages: ['Paid on 2026-12-26.'] }]).sealed[0].pages[0], /2026-12-26/); assert.throws(() => seal([{ name: 'a', pages: ['[NAME-1]'] }]), /already hold marks/); assert.equal(unseal('[NAME-9] [CONSTRUCTOR-1]', key), '[NAME-9] [CONSTRUCTOR-1]');
});

test('the commands work on a real PDF and never write over a file', { skip: spawnSync('pdftotext', ['-v']).error ? 'no pdftotext' : false }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paper-audit-')); fs.mkdirSync(path.join(dir, 'papers')); const line = 'Customer may terminate this Agreement for convenience at any time.'; const stream = `BT /F1 12 Tf 40 700 Td (${line}) Tj ET`; const objects = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R 6 0 R]/Count 2>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 800]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>', `<</Length ${stream.length}>>stream\n${stream}\nendstream`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 800]>>'];
  let pdf = '%PDF-1.4\n'; const at = objects.map((text, index) => { const start = pdf.length; pdf += `${index + 1} 0 obj${text}endobj\n`; return start; }); const start = pdf.length; pdf += `xref\n0 7\n0000000000 65535 f \n${at.map(number => `${String(number).padStart(10, '0')} 00000 n \n`).join('')}trailer<</Size 7/Root 1 0 R>>\nstartxref\n${start}\n%%EOF`; fs.writeFileSync(path.join(dir, 'papers/a.pdf'), pdf);
  const paper = readPaper(path.join(dir, 'papers/a.pdf')); assert.deepEqual([paper.pages.length, paper.scans], [2, [2]]); const run = (...args) => spawnSync(process.execPath, [path.resolve('scripts/paper-audit.mjs'), ...args], { cwd: dir, encoding: 'utf8' });
  assert.equal(run('deal', 'papers').status, 0); assert.match(fs.readFileSync(path.join(dir, 'first-look.md'), 'utf8'), /May leave at any time[\s\S]*a\.pdf, page 1/); assert.equal(run('deal', 'papers').status, 1); assert.equal(run('nothing').status, 2); const out = run('seal', 'papers').stdout; assert.match(out, /pictures/); const print = out.match(/key\.json ([a-f0-9]{64})/)[1]; assert.equal(run('release', 'sealed.json', 'key.json', print).status, 0); assert.equal(fs.statSync(path.join(dir, 'key.json')).mode & 0o777, 0o600);
});

test('sentences keep their page and small dots do not cut them', () => { const list = sentences(['Fee is 4.25% of cost. Paid to Sample Inc. every', 'month. Second one here.']); assert.deepEqual(list.map(item => item.page), [1, 1, 2]); assert.match(list[1].text, /Inc\. every month/); assert.equal(findClauses(list, /fee/i)[0].page, 1); });
