import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const VAULT = process.env.UBERMIND_VAULT;
const ready = VAULT && existsSync(join(VAULT, 'brain.json'));

test('UberMind connector: auth, MCP handshake, route → audit → forecast → outcome, library reads, Obsidian mirror', { skip: !ready && 'needs UBERMIND_VAULT' }, async () => {
  const { makeMcpServer, makeTools, TOOLS } = await import('../scripts/ubermind-mcp-server.mjs');
  const home = mkdtempSync(join(tmpdir(), 'um-mcp-')); const token = 'x'.repeat(10) + 'secret-token-1234567890';
  assert.throws(() => makeMcpServer({ token: 'short', impl: {} }), /24 characters/);
  const srv = makeMcpServer({ token, impl: makeTools({ ledgerPath: join(home, 'l.json'), routesDir: join(home, 'routes'), obsidianDir: join(home, 'obsidian') }) });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${srv.address().port}`;
  let id = 0; const rpc = async (method, params, path = `/mcp/${token}`) => { const r = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) }); return r.status === 200 ? r.json() : r.status; };
  const call = async (name, args) => (await rpc('tools/call', { name, arguments: args })).result;
  try {
    assert.equal(await rpc('ping', {}, '/mcp/wrong-token-wrong-token-wrong'), 401);
    assert.equal(await rpc('ping', {}, '/mcp'), 401, 'no bearer, no access');
    assert.equal((await fetch(`${base}/mcp/${token}`)).status, 405);
    const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } });
    assert.equal(init.result.protocolVersion, '2025-06-18'); assert.ok(init.result.capabilities.tools);
    assert.equal((await fetch(`${base}/mcp/${token}`, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) })).status, 202);
    const list = await rpc('tools/list', {}); assert.deepEqual(list.result.tools.map(t => t.name), TOOLS.map(t => t.name));
    const routed = await call('ubermind_route', { question: 'شريكي عايز نسبة أكبر من الشركة وأنا مش موافق' });
    const text = routed.content[0].text; assert.match(text, /UBERMIND EXECUTION PROTOCOL/); assert.match(text, /Partner or cofounder conflict/);
    const did = text.match(/Decision record: (D-\w+)/)[1];
    const audit = await call('ubermind_audit', { decision_id: did, answer: 'Understanding: thin.' }); assert.match(audit.content[0].text, /^FAIL/);
    assert.match((await call('ubermind_forecast', { decision_id: did, result: 'better', confidence: 70 })).content[0].text, /better at 70 %/);
    const bad = await call('ubermind_outcome', { decision_id: did, result: 'better', helped: ['C99'] }); assert.ok(bad.isError); assert.match(bad.content[0].text, /not lenses of/);
    const L0 = JSON.parse(readFileSync(join(home, 'l.json'), 'utf8')); const lens = L0.decisions[0].lenses[0];
    assert.match((await call('ubermind_outcome', { decision_id: did, result: 'better', helped: [lens], note: 'we agreed' })).content[0].text, /outcome: better/);
    const g = (await call('ubermind_get', { id: 'FM0683' })).content[0].text; assert.match(g, /FM0625 and FM0683 share a title/);
    assert.match((await call('ubermind_get', { id: 'C01' })).content[0].text, /Falsifier:/);
    assert.match((await call('ubermind_search', { query: 'betrayal by an ally' })).content[0].text, /"/);
    assert.match((await call('ubermind_obsidian', { decision_id: did })).content[0].text, /## What happened\n\*\*better\*\*/);
    assert.match((await call('ubermind_brief', {})).content[0].text, /1 decisions · 1 with outcomes/);
    assert.match((await call('ubermind_note', { text: 'boundaries before money talks with partners' })).content[0].text, /^N-/);
    assert.equal((await rpc('tools/call', { name: 'nope', arguments: {} })).error.code, -32602);
    assert.equal(readdirSync(join(home, 'obsidian', 'Decisions')).length, 1); assert.equal(readdirSync(join(home, 'obsidian', 'Notes')).length, 1);
  } finally { srv.close(); }
});
