// The pages other people see: the proof for one business, the public report
// without names, and the badge for a website that passed.
import { FIX_TITLES } from './site-fixes.mjs';

const esc = value => String(value ?? '').replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`);
/** Safe inside a script tag. */
const inScript = value => JSON.stringify(value).replace(/[<>&\u2028\u2029]/g, char => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`);
const longDay = at => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const LOOK = `:root{color-scheme:light dark;--bg:#f7f6f2;--card:#fff;--ink:#1b1b1d;--dim:#5f5e5a;--line:#d9d6cd;--go:#13603f;--on:#fff;--bad:#a81720}@media(prefers-color-scheme:dark){:root{--bg:#141415;--card:#1f1f21;--ink:#f1efe9;--dim:#aaa79f;--line:#3a393b;--go:#7fd0a6;--on:#0d1f16;--bad:#ff8f8f}}*{box-sizing:border-box}body{margin:0 auto;max-width:640px;padding:28px 18px 60px;background:var(--bg);color:var(--ink);font:18px/1.5 system-ui,sans-serif;overflow-wrap:anywhere}h1{font-size:28px;line-height:1.2;margin:0 0 8px}h2{font-size:21px;margin:36px 0 8px}p{margin:8px 0}.dim{color:var(--dim);font-size:15px}.bad{color:var(--bad);font-weight:600}video{width:100%;max-height:80vh;border-radius:12px;background:#17171a;margin:14px 0}section{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:16px;margin:14px 0}label{display:block;margin:12px 0 4px}input,textarea,button,.button{width:100%;min-height:48px;padding:12px;font:inherit;border-radius:10px;border:1px solid var(--line);background:var(--bg);color:var(--ink)}input[type=checkbox]{width:24px;min-height:24px;margin:0;flex:none}.check{display:flex;gap:12px;align-items:flex-start}.check label{margin:0}button,.button{display:block;text-align:center;text-decoration:none;background:var(--go);color:var(--on);border-color:var(--go);margin-top:12px}code{white-space:pre-wrap;font-size:15px}td,th{text-align:left;padding:8px 8px 8px 0;border-bottom:1px solid var(--line)}table{width:100%;border-collapse:collapse}.trap{position:absolute;left:-9999px}`;
const shell = ({ title, body, script = '', nonce, hidden = true }) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${hidden ? '<meta name="robots" content="noindex,nofollow">' : ''}<title>${esc(title)}</title><style nonce="${nonce}">${LOOK}</style></head><body>${body}${script ? `<script nonce="${nonce}">${script}</script>` : ''}</body></html>`;

export const PROBLEM_FIX = Object.freeze({
  FORM_SUBMITS_TO_NONEXISTENT_HOST: 'Point the form to an address that exists. Then send one test message and check that it arrives.',
  STRUCTURED_DATA_UNPARSEABLE: 'Correct the broken business details in the page code, then test the page in Google\'s Rich Results Test.',
  TEL_LINK_MALFORMED: 'Write the number in the call button in full, for example tel:+15125550100.',
  BOOKING_PAGE_GONE: 'Replace the booking link with the address of your current booking page.',
  WHATSAPP_NUMBER_BROKEN: 'Write the full number with the country code and without a zero in front, for example wa.me/15125550100.'
});

/* Runs in the visitor's browser. */
function live(facts, business) {
  const tell = what => { try { navigator.sendBeacon(`${location.pathname.replace(/\/$/, '')}/seen`, what); } catch { /* the page works without it */ } };
  if (document.visibilityState === 'visible') tell('open'); else document.addEventListener('visibilitychange', () => tell('open'), { once: true });
  document.querySelector('video')?.addEventListener('play', () => tell('play'), { once: true });
  const form = document.querySelector('#try'); const result = document.querySelector('#arrived');
  form.onsubmit = event => { event.preventDefault(); const data = new FormData(form); result.textContent = `New request for ${business}\nName: ${data.get('name')}\nContact: ${data.get('contact')}\nMessage: ${data.get('message')}`; tell('try'); };
  const ask = document.querySelector('#ask'); if (!ask) return;
  const answer = document.querySelector('#answer'); const SMALL = new Set('the a an is are do does you your i we it to of and or in on for at how what when where who can have has my me with be'.split(' '));
  const words = text => text.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').split(/[^\p{L}\p{N}]+/u).filter(word => word.length > 1 && !SMALL.has(word)).map(word => word.replace(/(?:ing|es|s)$/, ''));
  const commons = new Map(); for (const fact of facts) for (const word of new Set(words(fact))) commons.set(word, (commons.get(word) ?? 0) + 1);
  ask.onsubmit = event => {
    event.preventDefault(); const question = words(new FormData(ask).get('question'));
    const best = facts.map(fact => { const has = new Set(words(fact)); return { fact, score: question.reduce((sum, word) => sum + (has.has(word) ? Math.log(1 + facts.length / commons.get(word)) : 0), 0) }; }).sort((a, b) => b.score - a.score)[0];
    answer.textContent = best?.score > 0 ? `From the website: “${best.fact}”` : 'The website does not say this. Here I would take the question and the contact, so that a person can answer.'; tell('ask');
  };
}

/** The full number that the page shows next to a call link that does not work, or null. */
export function shownNumber(item) {
  if (item.code !== 'TEL_LINK_MALFORMED') return null; const digits = String(item.excerpt ?? '').replace(/^.*?\]/, '').match(/(?:\+?1[\s.-]?)?\(?[2-9]\d{2}\)?[\s.-]?[2-9]\d{2}[\s.-]\d{4}(?!\d)/)?.[0]; if (!digits) return null; const all = digits.replace(/\D/g, '').slice(-10); return { href: `tel:+1${all}`, text: `(${all.slice(0, 3)}) ${all.slice(3, 6)}-${all.slice(6)}` };
}
/** The proof page for one business. `film` says if a film exists next to it. */
export function proofPage({ site, facts = [], film, senderName, contact, payLink, nonce, plain, local = false }) {
  const numbers = [...new Map(site.found.map(shownNumber).filter(Boolean).map(item => [item.href, item])).values()].slice(0, 3);
  const safePay = /^https:\/\//.test(payLink ?? '') ? payLink : null;
  const body = `<h1>${esc(site.name)}: a problem on the website</h1><p class="dim">A check by ${esc(senderName)}, not a page of ${esc(site.name)}. ${esc(site.host)}, seen on ${longDay(site.confirmedAt)}, two times at least an hour apart.</p>
${site.found.map(item => `<p class="bad">${esc(plain(item.code))}</p>`).join('')}${film ? '<video controls playsinline muted preload="metadata" src="film.mp4"></video>' : ''}
${site.found.map(item => `<section><h2>What I saw</h2><p>${esc(item.title)}</p><p class="dim">On ${esc(item.page)}</p><code>${esc(String(item.excerpt ?? '').replace(/ \[[A-Z_]+\] ?/, ' behind '))}</code><h2>The fix</h2><p>${esc(PROBLEM_FIX[item.code])}</p></section>`).join('')}
${numbers.length ? `<h2>Concept of the fix</h2><section><p><b>This is an example made by ${esc(senderName)}. It is not the website of ${esc(site.name)}, and ${esc(site.name)} did not order it.</b></p>${numbers.map(item => `<a class="button" href="${esc(item.href)}">Call ${esc(item.text)}</a><p class="dim">The link behind the button:</p><code>&lt;a href="${esc(item.href)}"&gt;${esc(item.text)}&lt;/a&gt;</code>`).join('')}<p class="dim">The button really dials that business. Look at the number in your phone app and close it again.</p></section>` : ''}
<h2>Check it yourself</h2><p>Send yourself one test message, or press the button on your own phone. I looked from outside, so only you can see if a message arrives another way.</p>
<h2>Try a form that works</h2><p class="dim">This is an example. It sends nothing. It only shows what you would receive.</p><section><form id="try"><label for="n">Name</label><input id="n" name="name" required maxlength="60"><label for="c">Phone or email</label><input id="c" name="contact" required maxlength="80"><label for="m">Message</label><textarea id="m" name="message" rows="3" required maxlength="400"></textarea><button>Send the example</button></form><p><code id="arrived" role="status"></code></p></section>
${facts.length >= 5 ? '<h2>Try answers from your own website</h2><p class="dim">An example that repeats sentences from the public website. It is a program, not a person, and it never invents an answer.</p><section><form id="ask"><label for="q">Ask what a customer would ask</label><input id="q" name="question" required maxlength="160"><button>Ask</button></form><p id="answer" role="status"></p></section>' : ''}
${contact || safePay ? `<h2>Want me to fix it?</h2>${safePay ? `<a class="button" rel="noopener" href="${esc(safePay)}">Order the fix</a>` : ''}${contact ? `<p>Write to ${esc(contact)}.</p>` : ''}` : ''}
<p class="dim">${local ? 'This page is only a file. Nothing here is reported to anyone.' : `${esc(senderName)} can see that this page was opened, that the film was played and that the examples were tried. No name, address or message is saved. This page is not in search engines and is removed when you ask.`}</p>`;
  return shell({ title: `Website check for ${site.name}`, body, nonce, script: `(${live})(${inScript(facts)},${inScript(site.name)})` });
}

/** Numbers without names, or null before there are enough websites. */
export function reportNumbers(engine) {
  const sites = Object.values(engine.state.sites).filter(site => ['fine', 'problem'].includes(site.status) && site.fixes && !(site.status === 'problem' && site.verdict === null));
  if (sites.length < 40) return null;
  const counts = new Map(); const add = (code, kind) => { const key = `${kind} ${code}`; counts.set(key, (counts.get(key) ?? 0) + 1); };
  for (const site of sites) { if (site.verdict === 'real') for (const code of new Set(site.found.map(item => item.code))) add(code, 'problem'); for (const code of new Set(site.fixes.map(item => item.code))) add(code, 'small'); }
  // A very small number could point at one business.
  const rows = [...counts].map(([key, count]) => ({ kind: key.split(' ')[0], code: key.split(' ')[1], count })).filter(row => row.count >= 3).sort((a, b) => b.count - a.count).map(row => ({ ...row, percent: Math.round(row.count / sites.length * 100) }));
  const days = sites.map(site => site.checkedAt); return { websites: sites.length, from: Math.min(...days), to: Math.max(...days), clean: Math.round(sites.filter(site => site.verdict !== 'real' && !site.fixes.length).length / sites.length * 100), rows };
}
export function reportPage({ numbers, senderName, nonce, plain }) {
  if (!numbers) return shell({ title: 'Report', nonce, body: '<h1>The report is not ready</h1><p>It appears after 40 websites.</p>' });
  return shell({ title: 'How small businesses can be reached online', nonce, hidden: false, body: `<h1>I checked ${numbers.websites} small business websites</h1><p>${numbers.clean}% had none of the problems I look for.</p><table><thead><tr><th>Problem</th><th>Share</th></tr></thead><tbody>${numbers.rows.map(row => `<tr><td>${esc(row.kind === 'problem' ? plain(row.code) : FIX_TITLES[row.code])}</td><td>${row.percent}%</td></tr>`).join('')}</tbody></table><h2>How I counted</h2><p>Checked from ${longDay(numbers.from)} to ${longDay(numbers.to)}. The businesses come from OpenStreetMap or from a list of mine. They are not a random sample, so this does not describe all businesses. A problem in contact paths was seen twice and confirmed by a person. Problems on fewer than three websites are left out. No business is named.</p><p class="dim">By ${esc(senderName)}. Business list © OpenStreetMap contributors, ODbL.</p>` });
}

/** A badge for a website where nothing was found. Null for all others. */
export function badge(site) {
  if (site?.status !== 'fine' || !site.fixes || site.fixes.length) return null;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="260" height="56" role="img" aria-label="Contact paths checked ${longDay(site.checkedAt)}"><rect width="260" height="56" rx="10" fill="#13603f"/><path d="M18 29l8 8 15-17" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><g fill="#fff" font-family="system-ui,sans-serif"><text x="54" y="25" font-size="15" font-weight="600">Contact paths checked</text><text x="54" y="43" font-size="13">${longDay(site.checkedAt)}, no problem found</text></g></svg>`;
}

/** The form for people who want offers. */
export function requestPage({ consent, senderName, nonce, message = '', done = false, values = {} }) {
  const field = (name, label, max, extra = '') => `<label for="${name}">${label}</label><input id="${name}" name="${name}" maxlength="${max}" value="${esc(values[name])}" ${extra}>`;
  return shell({ title: 'Ask for offers', nonce, hidden: false, body: done ? '<h1>Thank you</h1><p>I have your request. I will pass it to three businesses at most. I delete it after 30 days, or earlier when you ask.</p>' : `<h1>Tell me what you need</h1><p>${esc(senderName)} passes your request to up to three businesses. You choose if you want one of them. It is free for you. A business may pay ${esc(senderName)} for the contact.</p>${message ? `<p class="bad" role="alert">${esc(message)}</p>` : ''}<form method="post" action="/request"><label for="need">What do you need?</label><textarea id="need" name="need" rows="4" maxlength="400" required>${esc(values.need)}</textarea>${field('area', 'Which city or area?', 80, 'required')}${field('when', 'When? (optional)', 60)}${field('budget', 'Budget? (optional)', 60)}${field('name', 'Your name', 80, 'required autocomplete="name"')}${field('contact', 'Email or phone', 120, 'required')}<div class="trap" aria-hidden="true"><label for="website">Leave empty</label><input id="website" name="website" tabindex="-1" autocomplete="off"></div><p class="check"><input type="checkbox" id="consent" name="consent" value="yes" required><label for="consent">${esc(consent)}</label></p><button>Send my request</button></form>` });
}
