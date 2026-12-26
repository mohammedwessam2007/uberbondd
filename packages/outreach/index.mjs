#!/usr/bin/env node
// Up to ten messages a day from a list, one by one, ready in your email app.
// It sends nothing. You press send, then tell it which ones went out.
//   node outreach.mjs targets.json            makes today.html
//   node outreach.mjs targets.json sent 3     number 3 went out
//   node outreach.mjs targets.json stop 3     number 3 wants no more messages
import fs from 'node:fs';
import path from 'node:path';
import { deskSummary, mailLink, markAnswer, markSent, sentToday, whyNot } from '../../src/message-desk.mjs';

const [list, action, number] = process.argv.slice(2); if (!list || !fs.existsSync(list)) { console.error('Give me a list: node outreach.mjs targets.json'); process.exit(1); }
const folder = path.dirname(path.resolve(list)); const file = path.join(folder, 'sent.json'); const name = process.env.SENDER_NAME ?? ''; const engine = { config: { messagesPerDay: 10 }, state: { sent: fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {} }, save() { fs.writeFileSync(`${file}.tmp`, JSON.stringify(this.state.sent, null, 1), { mode: 0o600 }); fs.renameSync(`${file}.tmp`, file); } };
const targets = JSON.parse(fs.readFileSync(list, 'utf8')); const now = Date.now(); const who = item => `plugin ${item.slug ?? item.name}`; const esc = value => String(value ?? '').replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`);
if (action) {
  const item = targets[Number(number) - 1]; if (!item) { console.error('No such number.'); process.exit(1); } const ok = action === 'sent' ? markSent(engine, { name: who(item), about: 'plugin' }, now) : ['yes', 'no', 'paid', 'stop'].includes(action) && markAnswer(engine, who(item), action, now);
  console.log(ok ? `Noted: ${item.name}, ${action}. ${sentToday(engine, now)} of 10 today.` : whyNot(engine, who(item), now) ?? 'Mark it as sent first.'); process.exit(ok ? 0 : 1);
}
const open = targets.map((item, index) => ({ item, number: index + 1 })).filter(({ item }) => item.email && item.message && !whyNot(engine, who(item), now)).slice(0, Math.max(0, 10 - sentToday(engine, now))); const text = item => name ? item.message.replaceAll('[YOUR NAME]', name) : item.message;
fs.writeFileSync(path.join(folder, 'today.html'), `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Today</title><style>:root{color-scheme:light dark}body{font:17px/1.5 system-ui;max-width:640px;margin:auto;padding:20px}pre{white-space:pre-wrap;border:1px solid #8886;border-radius:10px;padding:12px;font:inherit}a.go{display:block;text-align:center;background:#1d4ed8;color:#fff;border-radius:12px;padding:14px;text-decoration:none;font-weight:600}</style><h1>Today: ${open.length}</h1><p>Read the page of the plugin first. Then open the message, change what is not true for you, and send it.</p>${open.map(({ item, number: at }) => `<h2>${at}. ${esc(item.name)}</h2><p>${Number(item.installs).toLocaleString('en-US')} ${esc(item.unit ?? 'websites')}, last update ${esc(item.updated)}. <a href="${/^https:/.test(item.page ?? '') ? esc(item.page) : '#'}">Open the plugin</a></p><pre>${esc(text(item))}</pre><a class="go" href="${esc(mailLink({ to: item.email, subject: `Your plugin ${item.name.slice(0, 60)}`, body: text(item) }))}">Open in my email app</a><p>After sending: <code>node outreach.mjs ${esc(path.basename(list))} sent ${at}</code></p>`).join('')}`);
const sum = deskSummary(engine); console.log(`${open.length} messages are ready in ${path.join(folder, 'today.html')}. Sent so far ${sum.sent}, interested ${sum.yes}.`);
