// Checks a yearly cost bill of a shop, clinic or office against its lease.
//
// Three steps: read the lease and suggest the terms with page and quote; a
// person confirms them; then plain arithmetic in cents finds what was billed
// too much. No AI model decides an amount.
import { findClauses, sentences } from './clause-finder.mjs';

const NUMBER = { five: 5, ten: 10, thirty: 30, 'forty-five': 45, sixty: 60, ninety: 90, 'one hundred twenty': 120, 'one hundred eighty': 180 };
const percentIn = text => { const match = text.match(/(\d{1,3}(?:\.\d{1,4})?)\s?(?:%|percent)/i) ?? text.match(/\((\d{1,3}(?:\.\d{1,4})?)%\)/); return match ? Number(match[1]) : null; };
const daysIn = text => { const digits = text.match(/\(?(\d{1,3})\)?\s+(?:calendar |business )?(days?|months?)/i); if (digits) return Number(digits[1]) * (/month/i.test(digits[2]) ? 30 : 1); const word = Object.keys(NUMBER).find(name => new RegExp(`\\b${name}\\b[^.]{0,8}days`, 'i').test(text)); return word ? NUMBER[word] : null; };
/** Costs that leases often leave out, with the words that show them on a bill. */
export const EXCLUDABLE = Object.freeze({
  'capital improvements': /capital (improvement|expenditure|replacement)|roof replacement|repav|new (roof|hvac)/i, 'leasing costs': /leasing (commission|cost|fee)|broker|tenant improvement/i, 'legal fees': /legal|attorney|litigation/i,
  'loan payments': /mortgage|debt service|loan|interest expense/i, depreciation: /depreciation|amorti[sz]ation/i, 'fines and penalties': /penalt|\bfines?\b|late fee/i, 'head office salaries': /executive|corporate (salar|overhead)|head office|home office/i, advertising: /advertis|marketing|promotion/i
});
/** Suggestions from the lease. Everything stays a suggestion until a person sets confirmed to true. */
export function readLease(pages) {
  const list = sentences(pages); const first = (pattern, value, except) => { const hits = findClauses(list, pattern, except).map(hit => ({ ...hit, value: value ? value(hit.quote) : true })).filter(hit => hit.value !== null); return hits[0] ?? null; };
  const excluded = {}; const lists = findClauses(list, /(shall|do(es)?|will) not include|exclud(e[sd]?|ing)|exclusions?/i); for (const [name, words] of Object.entries(EXCLUDABLE)) { const hit = lists.find(item => words.test(item.quote)); if (hit) excluded[name] = { page: hit.page, quote: hit.quote, value: true }; }
  return { confirmed: false,
    sharePercent: first(/(pro[- ]?rata|proportionate) share/i, percentIn, /increase|exceed|\bcap\b|prior year|administrat\w+ fee/i), capPercent: first(/(controllable|common area|operating|CAM)[^.]*(not|exceed|increase|cap)[^.]*(%|percent)/i, percentIn, /administrat|management fee|proportionate share (is|means)|pro[- ]?rata share (is|means)/i), capCumulative: first(/(?<!non[- ]?)\bcumulative|compounded/i, null),
    adminPercent: first(/(administrat\w+|management) (fee|charge|cost)[^.]*(%|percent)/i, percentIn), auditDays: first(/(audit|inspect|examine|object|dispute|contest)[^.]*(days?|months?)/i, daysIn, /refund|reimburse|overpayment|shall pay|credit(ed)? (against|to)/i), noSharePay: first(/(audit|accountant|examin|inspect)[^.]*contingen(t|cy)|contingen(t|cy)[^.]*(audit|accountant|examin|inspect)/i, null), certifiedOnly: first(/(audit|examin|inspect|review)[^.]*(certified public accountant|\bCPA\b)|(certified public accountant|\bCPA\b)[^.]*(audit|examin|inspect|review) (of |the |such )/i, null, /balance sheet|financial statement|income statement|net worth/i), auditCostPercent: first(/(cost|expense)s? of (the|such) (audit|review|examination)[^.]*(%|percent)|(%|percent)[^.]*(cost|expense)s? of (the|such) (audit|review|examination)/i, percentIn), excluded };
}
const cents = value => { const number = Number(value); if (value === null || value === '' || !Number.isFinite(number) || Math.abs(number) > 1e10) throw new Error(`Not an amount: ${value}`); return Math.round(number * 100); };
const valueOf = term => term && typeof term === 'object' ? term.value : term ?? null; const source = term => term?.page ? `lease page ${term.page}` : 'your terms';
/**
 * Recalculate one year. Each step starts from the result of the step before,
 * so one dollar is never counted twice.
 */
export function checkBill(terms, bill, { today = new Date() } = {}) {
  if (terms.confirmed !== true) throw new Error('Read the terms, correct them and set confirmed to true first.');
  if (!Array.isArray(bill.lines) || !bill.lines.length) throw new Error('The bill has no lines.');
  const lines = bill.lines.map(line => ({ name: String(line.name), amount: cents(line.amount), controllable: line.controllable === true })); const billed = cents(bill.tenantBilled); const steps = []; const ask = [];
  const billedShare = Number(bill.sharePercent); if (!(billedShare > 0 && billedShare <= 100)) throw new Error('The bill needs its share in percent.'); const billedAdmin = bill.adminFee ? cents(bill.adminFee) : 0;
  const share = valueOf(terms.sharePercent) ?? billedShare; const part = (amount, percent) => Math.round(amount * percent / 100); const sum = list => list.reduce((total, line) => total + line.amount, 0);
  let kept = lines; let admin = billedAdmin; let now = part(sum(kept) + admin, billedShare);
  const step = (title, next, why) => { if (now - next > 0) steps.push({ title, cents: now - next, why }); now = next; };
  if (billed !== now) { if (billed > now) steps.push({ title: 'The bill does not add up', cents: billed - now, why: `The lines, the fee and the share on the bill give ${show(now)}, not ${show(billed)}.` }); else ask.push(`The bill is ${show(now - billed)} lower than its own lines. That difference is taken off.`); }
  const seen = new Map(); const twice = []; for (const line of kept) { const key = `${line.name.toLowerCase().trim()}|${line.amount}`; if (line.amount > 0 && seen.has(key)) twice.push(line); else seen.set(key, line); }
  if (twice.length) ask.push(`These lines stand twice with the same amount: ${twice.map(line => `${line.name} ${show(line.amount)}`).join(', ')}. Ask for both invoices before you claim them.`);
  for (const [name, term] of Object.entries(terms.excluded ?? {})) { if (!valueOf(term) || !EXCLUDABLE[name]) continue; const out = kept.filter(line => EXCLUDABLE[name].test(line.name)); if (!out.length) continue; kept = kept.filter(line => !out.includes(line)); step(`Costs the lease leaves out: ${name}`, part(sum(kept) + admin, billedShare), `${out.map(line => `${line.name} ${show(line.amount)}`).join(', ')}. See ${source(term)}.`); }
  const cap = valueOf(terms.capPercent); if (cap !== null) {
    const before = bill.lastYearControllable; const marked = kept.filter(line => line.controllable);
    if (before === undefined || before === null || !marked.length) ask.push('The lease limits the yearly increase. Give last year’s controllable costs and mark the controllable lines to check it.');
    else { const limit = Math.round(cents(before) * (1 + cap / 100)); const over = sum(marked) - limit; if (over > 0) { kept = [...kept.filter(line => !line.controllable), { name: 'controllable costs at the limit', amount: limit, controllable: true }]; step('Increase above the limit', part(sum(kept) + admin, billedShare), `Controllable costs may rise by ${cap}%, from ${show(cents(before))} to ${show(limit)}. See ${source(terms.capPercent)}.`); } }
    if (valueOf(terms.capCumulative)) ask.push('The limit may add up over several years. Then unused increases of earlier years count, and this result is too high.');
  }
  const adminLimit = valueOf(terms.adminPercent); if (adminLimit !== null && billedAdmin) { const allowed = Math.min(admin, part(sum(kept), adminLimit)); if (allowed < admin) { admin = allowed; step('Fee above the limit', part(sum(kept) + admin, billedShare), `The fee may be ${adminLimit}% of the costs. See ${source(terms.adminPercent)}.`); } }
  if (share < billedShare) step('Share too high', part(sum(kept) + admin, share), `The bill uses ${billedShare}%, the lease says ${share}%. See ${source(terms.sharePercent)}.`); else if (share > billedShare) ask.push(`The bill uses a lower share (${billedShare}%) than the lease (${share}%). A claim could bring this up.`);
  const over = Math.max(0, billed - now); const received = Date.parse(bill.received ?? ''); const days = valueOf(terms.auditDays); const deadline = Number.isFinite(received) && days ? new Date(received + days * 86_400_000).toISOString().slice(0, 10) : null; const late = deadline ? deadline < today.toISOString().slice(0, 10) : null;
  if (!deadline) ask.push('The last day to object is unknown. Find it before anything else.');
  return { year: bill.year, billed, allowed: Math.min(now, billed), over, steps, ask, deadline, late, shareOfRefundAllowed: !valueOf(terms.noSharePay), certifiedOnly: Boolean(valueOf(terms.certifiedOnly)), ownerPaysAudit: valueOf(terms.auditCostPercent) !== null && now > 0 ? over / billed * 100 > valueOf(terms.auditCostPercent) : null };
}
export const show = amount => `$${(amount / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** A report for the tenant. It asks for papers and never calls the landlord dishonest. */
export function leaseReport(result) {
  return [`# Cost bill ${result.year}`, '', result.over ? `**The bill looks ${show(result.over)} too high.** Billed ${show(result.billed)}, allowed ${show(result.allowed)}.` : 'No amount above the lease was found.', '',
    result.late === true ? `**The last day to object was ${result.deadline}.** Ask a lawyer if anything is still possible.` : result.deadline ? `Object before **${result.deadline}**.` : '', result.shareOfRefundAllowed ? '' : '**The lease seems to forbid a checker who is paid by a share of the refund.** Use a fixed price.', result.certifiedOnly ? '**The lease seems to ask for a certified accountant.** One must sign the check.' : '', '',
    ...result.steps.flatMap(step => [`## ${step.title}: ${show(step.cents)}`, '', step.why, '']), ...(result.ask.length ? ['## Still open', '', ...result.ask.map(text => `- ${text}`), ''] : []), 'This is arithmetic on terms that a person confirmed. It is not legal advice.'].filter((line, index, all) => line !== '' || all[index - 1] !== '').join('\n');
}
