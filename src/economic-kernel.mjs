// The economic kernel: it counts, for each money line (a "pod"), what was really
// found, sent, answered and paid, and says when to stop one. It reads files
// that other parts wrote. It sends nothing and invents no number.
import fs from 'node:fs';
import path from 'node:path';
import { contactKey, markAnswer, markSent, whyNot } from './message-desk.mjs';
import { assertPrivateFolder, verifiedOnly } from './phone-engine.mjs';
import { SALES_FILE, SHOP_FILE, clearedSales } from './plugin-shop.mjs';

export const LEDGER_FILE = 'kernel-ledger.json';
export const TRIAL_DAYS = 14; const MANY_MESSAGES = 20; const DAY_MS = 86_400_000;
const METHODS = ['hunt', 'prove', 'produce', 'deliver', 'measure'];
const isObject = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/** A pod hunts targets, proves them, produces work, prepares it for a person (deliver never sends) and measures. */
export function definePod(pod) {
  if (!/^[a-z][a-z0-9-]{1,39}$/.test(pod?.name ?? '')) throw new Error('A pod needs a name of small letters, digits and -.');
  if (!Array.isArray(pod.products) || !pod.products.every(id => typeof id === 'string' && id)) throw new Error(`${pod.name}: list the product ids that earn for this pod.`);
  for (const method of METHODS) if (typeof pod[method] !== 'function') throw new Error(`${pod.name}: ${method}() is missing.`);
  return Object.freeze({ ...pod, products: Object.freeze([...pod.products]) });
}

/** The text of a file. Missing is null and counts as zero; unreadable is said aloud. */
function fileText(context, name) {
  try { return fs.readFileSync(path.join(context.folder, name), 'utf8'); } catch (error) { if (error.code !== 'ENOENT') context.warnings.add(`${name} could not be read. It counts as zero.`); return null; }
}
function fileJson(context, name, good) {
  const text = fileText(context, name); if (text === null) return null;
  try { const value = JSON.parse(text); if (good(value)) return value; } catch { /* said below */ }
  context.warnings.add(`${name} is damaged. It counts as zero.`); return null;
}
/** The messages a person marked as sent, in the form of the message desk. */
const sentIn = (context, name) => Object.entries(fileJson(context, name, isObject) ?? {}).filter(([, item]) => Number.isFinite(item?.at)).map(([key, item]) => ({ key, ...item }));
const unsent = (targets, sent, keyOf) => { const done = new Set(sent.map(item => item.key)); return targets.filter(item => !done.has(contactKey(keyOf(item)))); };
const oneEach = (list, keyOf) => [...new Map(list.map(item => [keyOf(item), item])).values()];

const pluginName = item => `plugin ${item.slug ?? item.name}`;
export const orphanSniper = definePod({
  name: 'orphan-sniper', products: ['plugin-rescue', 'plugin-care'],
  hunt(context) { return fileJson(context, 'targets-monetizable.json', Array.isArray) ?? []; },
  prove(context) { return oneEach(this.hunt(context).filter(item => item?.name && /^https:\/\//.test(item.page ?? '')), item => contactKey(pluginName(item))); },
  produce(context) { return unsent(this.prove(context).filter(item => item.email && item.message), this.measure(context).sent, pluginName); },
  deliver(context) { return context.paused ? [] : this.produce(context).slice(0, 10).map(item => ({ to: item.email, subject: item.subject ?? `Your plugin ${String(item.name).slice(0, 60)}`, text: item.message })); },
  measure(context) { return { sent: sentIn(context, 'sent.json').filter(item => item.about !== 'website') }; }
});

/** One row of the CSV that the leak auditor writes: every cell is in quotes. */
const cells = line => [...line.matchAll(/"((?:[^"]|"")*)"/g)].map(match => match[1].replaceAll('""', '"'));
export const leakAuditor = definePod({
  name: 'leak-auditor', products: ['site-repair', 'leak-check'],
  hunt(context) {
    const [head, ...lines] = (fileText(context, 'results.csv') ?? '').split('\n').filter(Boolean); if (!head) return [];
    const names = cells(head); if (!names.includes('checks')) { context.warnings.add('results.csv has no checks column, so nothing in it counts. Run the leak auditor again.'); return []; }
    return lines.map(line => Object.fromEntries(cells(line).map((value, index) => [names[index], value])));
  },
  prove(context) {
    const rows = this.hunt(context).map(row => ({ ...row, checks: Number(row.checks || NaN), firstAt: Date.parse(row.first_look), secondAt: Date.parse(row.second_look) }));
    return oneEach(verifiedOnly(rows, context.now).filter(row => row.website), row => row.website);
  },
  produce(context) { return unsent(this.prove(context), this.measure(context).sent, row => row.website); },
  deliver(context) { return context.paused ? [] : this.produce(context).slice(0, 10).map(row => ({ website: row.website, page: row.page, problem: row.problem, next: 'Open the page yourself before you write.' })); },
  measure(context) { return { sent: sentIn(context, 'leak-sent.json') }; }
});

/** The frozen tools are not here: they earn nothing until someone says so. */
export const PODS = Object.freeze([orphanSniper, leakAuditor]);

/** Money that stayed, for each pod and apart for the rest. One sale counts once. */
function money(context, pods) {
  const books = fileJson(context, SALES_FILE, value => isObject(value) && isObject(value.keys)); const seen = new Set();
  // Real keys first, so that a test key never hides a real sale with the same number.
  const keys = Object.values(books?.keys ?? {}).filter(item => Array.isArray(item?.sales)).sort((a, b) => Boolean(a.test) - Boolean(b.test))
    .map(item => ({ ...item, sales: item.sales.filter(sale => sale && !(sale.id && seen.has(sale.id)) && (seen.add(sale.id), true)) }));
  const sum = (list, until = Infinity) => clearedSales({ adjustments: books?.adjustments, keys: Object.fromEntries(list.map((item, index) => [index, until === Infinity ? item : { ...item, sales: item.sales.filter(sale => Date.parse(sale.at) <= until) }])) });
  // A product says itself who earned it: "pod" in shop.json, or else software is a plugin and a service is a website repair.
  const catalog = fileJson(context, SHOP_FILE, isObject)?.products ?? {}; const byKind = { software: 'orphan-sniper', service: 'leak-auditor' };
  const owner = item => { const product = Object.hasOwn(catalog, item.product ?? '') ? catalog[item.product] : null; return pods.find(pod => pod.products.includes(item.product) || pod.name === (product?.pod ?? byKind[product?.kind]))?.name ?? null; };
  return { of: (name, until) => sum(keys.filter(item => owner(item) === name), until), lastSale: name => Math.max(0, ...keys.filter(item => owner(item) === name).flatMap(item => item.sales.filter(sale => Object.values(sum([{ ...item, sales: [sale] }])).some(value => value > 0)).map(sale => Date.parse(sale.at) || 0))) };
}

const goodLedger = value => isObject(value) && isObject(value.pods) && Object.values(value.pods).every(pod => isObject(pod) && Array.isArray(pod.spend) && pod.spend.every(item => Number.isSafeInteger(item?.cents) && item.cents > 0));
/** A damaged ledger is kept aside and reported. It is never silently started again. */
function openLedger(context) {
  const file = path.join(context.folder, LEDGER_FILE);
  if (fs.existsSync(file)) {
    try { const value = JSON.parse(fs.readFileSync(file, 'utf8')); if (goodLedger(value)) return value; } catch { /* kept below */ }
    const kept = `kernel-ledger.broken-${context.now}.json`; fs.renameSync(file, path.join(context.folder, kept));
    context.warnings.add(`The ledger was damaged. It is kept as ${kept}. Spending written there is not in this report.`);
  }
  return { version: 1, pods: {} };
}
function saveLedger(folder, ledger) {
  const file = path.join(folder, LEDGER_FILE); const temporary = `${file}.${process.pid}.tmp`; const handle = fs.openSync(temporary, 'w', 0o600);
  try { fs.fchmodSync(handle, 0o600); fs.writeFileSync(handle, `${JSON.stringify(ledger, null, 1)}\n`); fs.fsyncSync(handle); } finally { fs.closeSync(handle); }
  fs.renameSync(temporary, file);
}
function open(folder, now) {
  assertPrivateFolder(folder); fs.mkdirSync(folder, { recursive: true });
  const context = { folder: path.resolve(folder), now, warnings: new Set() }; const ledger = openLedger(context);
  for (const pod of PODS) if (!Object.hasOwn(ledger.pods, pod.name)) ledger.pods[pod.name] = { startedAt: now, spend: [] };
  return { context, ledger };
}

/** Write down money that was spent, in US cents. */
export function recordSpend(folder, name, cents, note = '', { now = Date.now() } = {}) {
  if (!PODS.some(pod => pod.name === name)) throw new Error(`Unknown pod. Choose: ${PODS.map(pod => pod.name).join(', ')}`);
  if (!Number.isSafeInteger(cents) || cents <= 0) throw new Error('Cents must be a whole number above 0.');
  const { context, ledger } = open(folder, now); ledger.pods[name].spend.push({ at: now, cents, note: String(note).slice(0, 200) }); saveLedger(context.folder, ledger);
  return [...context.warnings];
}

/** Write down that you sent a website owner a message, or what they answered. The outreach tool does this for plugins. */
export function noteWebsite(folder, website, answer = null, { now = Date.now() } = {}) {
  assertPrivateFolder(folder); const file = path.join(path.resolve(folder), 'leak-sent.json'); const context = { folder: path.resolve(folder), warnings: new Set() }; const sent = fileJson(context, 'leak-sent.json', isObject) ?? {}; if (context.warnings.size) throw new Error([...context.warnings][0]);
  const engine = { config: { messagesPerDay: 10 }, state: { sent }, save() { fs.writeFileSync(`${file}.tmp`, JSON.stringify(sent, null, 1), { mode: 0o600 }); fs.renameSync(`${file}.tmp`, file); } };
  if (!(answer ? markAnswer(engine, website, answer, now) : markSent(engine, { name: website, about: 'website' }, now))) throw new Error(answer ? 'Mark it as sent first.' : whyNot(engine, website, now) ?? 'That did not work.');
}

function nextStep(row) {
  if (row.state === 'paused') return 'Stop spending on this pod. Change the offer or drop it.';
  if (row.yes && !Object.values(row.revenueCents).some(Boolean)) return `Send the price and the pay link to the ${row.yes} who said yes.`;
  if (row.ready) return `Open and check ${Math.min(10, row.ready)} of ${row.ready} targets, then send those messages yourself.`;
  if (!row.verifiedTargets) return `Find targets: run ${row.name}.`;
  return 'Answer every reply yourself, and write down each answer.';
}

/** Count everything, keep it in the ledger and hand it back. */
export function kernelReport(folder, { now = Date.now() } = {}) {
  const { context, ledger } = open(folder, now); const cash = money(context, PODS);
  const pods = PODS.map(pod => {
    const kept = ledger.pods[pod.name]; const { sent } = pod.measure(context); const targets = pod.prove(context);
    if (sent.length) kept.firstSentAt = Math.min(kept.firstSentAt ?? Infinity, ...sent.map(item => item.at));
    const first = kept.firstSentAt ?? null; const revenueCents = cash.of(pod.name); const earned = Object.values(revenueCents).some(value => value > 0);
    const replies = sent.filter(item => Number.isFinite(item.answeredAt) || ['yes', 'no', 'paid', 'stop'].includes(item.status)).length;
    const spentCents = kept.spend.reduce((sum, item) => sum + item.cents, 0); const trialEnd = first === null ? null : first + TRIAL_DAYS * DAY_MS;
    const tried = trialEnd !== null && now >= trialEnd;
    const state = first === null ? 'not started' : !tried ? 'too early' : !replies && !earned && (spentCents > 0 || sent.length >= MANY_MESSAGES) ? 'paused' : 'running';
    let return14 = null;
    if (tried) { return14 = { ...cash.of(pod.name, trialEnd) }; const spent = kept.spend.filter(item => item.at <= trialEnd).reduce((sum, item) => sum + item.cents, 0); return14.USD = (return14.USD ?? 0) - spent; }
    const row = { name: pod.name, startedAt: kept.startedAt, verifiedTargets: targets.length, sent: sent.length, replies, yes: sent.filter(item => ['yes', 'paid'].includes(item.status)).length, revenueCents, spentCents,
      daysWithoutRevenue: Math.max(0, Math.floor((now - Math.max(cash.lastSale(pod.name), kept.startedAt)) / DAY_MS)), return14, state, paused: state === 'paused' };
    row.ready = row.paused ? 0 : pod.produce(context).length; row.next = nextStep(row); Object.assign(kept, row);
    return { ...row, spend: kept.spend };
  });
  saveLedger(context.folder, ledger);
  return { day: new Date(now).toISOString().slice(0, 10), pods, unassignedCents: cash.of(null), warnings: [...context.warnings] };
}

const amounts = cents => Object.entries(cents).map(([currency, value]) => `${currency} ${(value / 100).toFixed(2)}`).join(', ') || '0';
export function formatReport(report) {
  return [`UberBond money report, ${report.day}`, ...report.warnings.map(text => `WARNING: ${text}`), ...report.pods.flatMap(pod => ['', `${pod.name}: ${pod.state}`,
    `  ${pod.verifiedTargets} verified targets > ${pod.sent} sent > ${pod.replies} replies > ${pod.yes} yes`,
    `  in: ${amounts(pod.revenueCents)} | spent: ${amounts({ USD: pod.spentCents })} | days without money: ${pod.daysWithoutRevenue}`,
    `  result of the first ${TRIAL_DAYS} days: ${pod.return14 ? amounts(pod.return14) : 'too early'}`, `  next: ${pod.next}`]),
    '', `Money that belongs to no pod: ${amounts(report.unassignedCents)}`].join('\n');
}
