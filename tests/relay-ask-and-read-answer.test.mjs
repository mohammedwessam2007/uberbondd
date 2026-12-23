// The whole trip through the real server and the real connector: one assistant
// asks, another takes the task and answers, and the asker reads the answer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ZERO_EXTERNAL_EFFECTS } from '../src/effect-ledgers.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TOKEN = 'relay-test-token-000000000000000000';
const port = 8950 + Math.floor(Math.random() * 400);
const base = `http://127.0.0.1:${port}`;
let server; let dataDir;

test.before(async () => {
  dataDir = await mkdtemp(path.join(tmpdir(), 'relay-trip-'));
  server = spawn(process.execPath, ['server.mjs'], { cwd: root, stdio: 'ignore', env: {
    PATH: process.env.PATH, HOME: dataDir, PORT: String(port), PROCESS_ROLE: 'web', STORE_BACKEND: 'json', DATA_DIR: dataDir,
    APP_BASE_URL: base, ADMIN_TOKEN: 'a-strong-admin-token-value-000000000000', NODE_ENV: 'test', AGENT_RELAY_ENABLED: 'true', UBERBOND_AGENT_RELAY_TOKEN: TOKEN } });
  for (let i = 0; i < 150; i += 1) {
    try { if ((await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(500) })).status) return; } catch { /* not up yet */ }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.fail('the server did not start');
});
test.after(async () => {
  if (server?.exitCode === null) { const gone = once(server, 'exit'); server.kill('SIGKILL'); await gone; }
  await rm(dataDir, { recursive: true, force: true });
});

function connector(t, agent) {
  const child = spawn(process.execPath, ['scripts/uberbond-mcp.mjs'], { cwd: root, stdio: ['pipe', 'pipe', 'ignore'], env: {
    PATH: process.env.PATH, UBERBOND_AGENT_RELAY_ENABLED: 'true', UBERBOND_AGENT_RELAY_URL: base, UBERBOND_AGENT_RELAY_TOKEN: TOKEN, UBERBOND_RELAY_AGENT: agent } });
  t.after(() => child.kill());
  const waiting = new Map(); let next = 1;
  createInterface({ input: child.stdout }).on('line', line => { const message = JSON.parse(line); waiting.get(message.id)?.(message); });
  return async (name, args) => {
    const id = next++; const reply = new Promise(resolve => waiting.set(id, resolve));
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } })}\n`);
    const message = await reply;
    if (message.error) throw new Error(message.error.message);
    return JSON.parse(message.result.content[0].text);
  };
}

test('ask, take, answer, and read the answer', async t => {
  const claude = connector(t, 'claude-code'); const chatgpt = connector(t, 'chatgpt');
  const asked = await claude('uberbond_relay_create', { objective: 'List three risks of the plan', targetAgent: 'chatgpt', requiredOutputs: ['three risks'], acceptanceTests: ['each risk has a reason'] });
  assert.ok(asked.taskId);
  const before = await claude('uberbond_relay_read', { taskId: asked.taskId });
  assert.deepEqual([before.status, before.result], ['queued', null]);

  const held = await chatgpt('uberbond_relay_claim', { workerId: 'chatgpt:1' });
  assert.equal(held.task.taskId, asked.taskId);
  await chatgpt('uberbond_relay_submit', { taskId: asked.taskId, workerId: 'chatgpt:1', status: 'completed', result: {
    outcome: 'Price, time, trust', changedArtifacts: [], testsActuallyRun: [], truthTable: [], externalEffectLedger: { ...ZERO_EXTERNAL_EFFECTS }, decision: 'done' } });

  const after = await claude('uberbond_relay_read', { taskId: asked.taskId });
  assert.deepEqual([after.status, after.result.outcome], ['completed', 'Price, time, trust']);
});

test('an answer is not public, and an unknown task is said to be unknown', async t => {
  assert.equal((await fetch(`${base}/api/agent-relay/tasks/some-task`)).status, 401);
  assert.equal((await fetch(`${base}/api/agent-relay/tasks/some-task`, { headers: { authorization: 'Bearer wrong-token-000000000' } })).status, 401);
  assert.equal((await fetch(`${base}/api/agent-relay/tasks/some-task`, { headers: { authorization: `Bearer ${TOKEN}` } })).status, 404);
  await assert.rejects(() => connector(t, 'claude-code')('uberbond_relay_read', { taskId: 'nobody' }), /relay request failed/);
});
