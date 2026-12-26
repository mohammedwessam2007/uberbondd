import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { audit, waitingFile } from '../packages/leak-auditor/index.mjs';
import { verifiedOnly } from '../src/phone-engine.mjs';

const MIN = 60_000; const START = Date.parse('2026-12-26T08:00:00Z');
const problem = (id = 'BOOKING_PAGE_GONE|x', page = 'https://a.example/') => ({ id, problem: 'Booking is gone.', seen: 'The booking page answers 404', page, evidence: '=HYPERLINK("x") <b>"y"</b>' });
const setup = (list = 'a.example\n') => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'leak-')); fs.writeFileSync(path.join(dir, 'sites.csv'), list); return { list: path.join(dir, 'sites.csv'), out: path.join(dir, 'results.csv') }; };
const run = (files, at, problems, extra = {}) => audit({ ...files, now: () => at, check: async () => problems === null ? { readable: false, reason: 'DOWN' } : { readable: true, problems }, ...extra });
const rows = file => fs.readFileSync(file, 'utf8').trim().split('\n').slice(1);

test('only findings with two looks, far enough apart, are verified', () => {
  const good = { checks: 2, firstAt: START, secondAt: START + 10 * MIN };
  assert.deepEqual(verifiedOnly([good]), [good]);
  for (const bad of [{ ...good, checks: 1 }, { ...good, checks: NaN }, { ...good, checks: '2' }, { ...good, checks: undefined }, { ...good, firstAt: undefined }, { ...good, secondAt: NaN }, { ...good, secondAt: START + MIN }, { ...good, secondAt: START - 60 * MIN }, null]) assert.deepEqual(verifiedOnly([bad]), [], JSON.stringify(bad));
  assert.deepEqual(verifiedOnly([good], START), [], 'a second look in the future is a wrong clock'); assert.deepEqual(verifiedOnly(undefined), []);
});

test('one look is never a problem; the second look after the wait is', async () => {
  const files = setup(); const first = await run(files, START, [problem()]);
  assert.deepEqual([first.verified, first.waiting], [0, 1]); assert.equal(rows(files.out).length, 0); assert.match(rows(waitingFile(files.out))[0], /"a\.example","seen once"/);
  assert.equal((await run(files, START + MIN, [problem()], { againMinutes: 1 })).looked, 0, 'never under ten minutes, whatever is asked');
  assert.equal((await run(files, START + 59 * MIN, [problem()])).looked, 0, 'an hour unless told otherwise');
  const second = await run(files, START + 60 * MIN, [problem()]); assert.deepEqual([second.verified, second.waiting], [1, 0]);
  const [header, row] = fs.readFileSync(files.out, 'utf8').split('\n'); assert.match(header, /"checks","first_look","second_look"/); assert.match(row, /"2","2026-12-26T08:00:00.000Z","2026-12-26T09:00:00.000Z"$/); assert.match(row, /"'=HYPERLINK\(""x""\)/);
  assert.equal((await run(files, START + 600 * MIN, [])).looked, 0, 'a verified website is done');
});

test('a problem that is gone, moved to another page, or unread the second time is not verified', async () => {
  const gone = setup(); await run(gone, START, [problem()]); assert.equal((await run(gone, START + 61 * MIN, [])).verified, 0);
  const moved = setup(); await run(moved, START, [problem()]); const after = await run(moved, START + 61 * MIN, [problem(undefined, 'https://a.example/other')]); assert.deepEqual([after.verified, after.waiting], [0, 1], 'the new page starts with its first look');
  const down = setup(); await run(down, START, [problem()]); const unread = await run(down, START + 61 * MIN, null); assert.deepEqual([unread.verified, unread.waiting, unread.unreadable], [0, 1, 1]); assert.equal((await run(down, START + 122 * MIN, [problem()])).verified, 1);
});

test('a wrong clock or a damaged memory never makes a verified row', async () => {
  const files = setup(); await run(files, START + 1000 * MIN, [problem()]); assert.equal((await run(files, START, [problem()])).verified, 0, 'the first look was in the future'); assert.equal((await run(files, START + 5 * MIN, [problem()])).looked, 0); assert.equal((await run(files, START + 61 * MIN, [problem()])).verified, 1);
  fs.writeFileSync(`${files.out}.state.json`, '{"hosts":{"a.example"'); const said = []; assert.equal((await run(files, START + 200 * MIN, [problem()], { log: text => said.push(text) })).verified, 0); assert.match(said.join(' '), /damaged/); const kept = fs.readdirSync(path.dirname(files.out)); assert.ok(kept.some(name => name.startsWith('results.csv.state.json.old-')) && kept.some(name => name.startsWith('results.csv.old-')), 'nothing is thrown away');
});

test('a list made by the old single look is kept aside and not trusted', async () => {
  const files = setup(); fs.writeFileSync(files.out, '"website","result"\n"a.example","problem"\n'); await run(files, START, []); assert.equal(rows(files.out).length, 0); assert.ok(fs.readdirSync(path.dirname(files.out)).some(name => name.startsWith('results.csv.old-')));
});
