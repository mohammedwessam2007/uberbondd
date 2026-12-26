// The private page of the engine. Only this phone can open it.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { mailRule, politeEnd } from './mail-rules.mjs';
import { builderMessage, businessMessage, countryOfArea, fixSheet, hideTender, howToCheck, overview, plainProblem, removeProof, setVerdict } from './phone-engine.mjs';
import { ANSWERS, deskSummary, mailLink, markAnswer, markSent, sentToday, whyNot } from './message-desk.mjs';
import { deleteRequest, introduce, offerText } from './buyer-desk.mjs';
import { bidChecklist, bidTask, daysLeft, money, renewalMessage, tenderMessage } from './tender-engine.mjs';
import { badge } from './proof-pages.mjs';
import { graphSummary, profile, searchNames } from './contract-graph.mjs';
import { orphanMessage } from './orphan-radar.mjs';
import { gapVerdict } from './market-gaps.mjs';
import { watchReport } from './site-watch.mjs';

const VIEWS = [['', 'Today'], ['contracts', 'Contracts'], ['websites', 'Websites'], ['messages', 'Messages'], ['more', 'More']];
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

export function renderPage(engine, token, now = Date.now(), view = '', { search = '', note = '' } = {}) {
  const all = overview(engine); const { state, config } = engine; const desk = deskSummary(engine); const sender = config.senderName;
  const button = (fields, label, kind = '') => `<form method="post" action="/do"><input type="hidden" name="token" value="${esc(token)}"><input type="hidden" name="view" value="${esc(view)}">${Object.entries(fields).map(([name, value]) => `<input type="hidden" name="${name}" value="${esc(value)}">`).join('')}<button class="${kind}">${esc(label)}</button></form>`;
  const copyBox = (text, label) => `<textarea readonly rows="7" aria-label="${esc(label)}">${esc(text)}</textarea><button type="button" class="copy">${esc(label)}</button>`;
  const link = (href, label) => `<a class="open" rel="noreferrer noopener" target="_blank" href="${esc(href)}">${esc(label)}</a>`;
  const fold = (title, inside) => `<details><summary>${esc(title)}</summary>${inside}</details>`;
  const none = text => `<p class="dim">${esc(text)}</p>`;
  /** A message with its buttons, or the reason why it must wait. */
  const write = ({ name, about, subject, body, to = '', country = null }) => { const wait = whyNot(engine, name, now); if (wait) return none(wait); const rule = mailRule(country, config); if (rule.state === 'closed') return `<p class="bad">${esc(country ?? '')} ${esc(rule.text)}</p>`; body = politeEnd(body, config); return `${none(`${country ?? ''} ${rule.text}`.trim())}${copyBox(body, 'Copy message')}<a class="open" href="${esc(mailLink({ to, subject, body }))}">Open in my email app</a>${button({ action: 'sent', name, about }, 'I sent it')}`; };
  const person = company => `${company.name} · won ${company.wins}${company.small ? ' · small' : ''}`;

  const contract = item => `<article><h3>${esc(item.title)}</h3><p>${esc(money(item))} · ${daysLeft(item, now)} days left${item.usualBids ? ` · usually ${item.usualBids} bid${item.usualBids === 1 ? '' : 's'}` : ''}</p><p class="dim">${esc(item.buyer)} · ${esc(item.country)} · closes ${esc(item.deadline)}</p>${fold('Checklist', copyBox(bidChecklist(item), 'Copy checklist'))}${fold('Task for Claude', copyBox(bidTask(item), 'Copy task'))}${item.winners.length ? fold(`Companies that won this kind before: ${item.winners.length}`, item.winners.map(company => fold(person(company), `${write({ name: company.name, about: 'contract', subject: `Open contract: ${item.title.split(' – ').pop().slice(0, 70)}`, body: tenderMessage(item, company, sender), country: item.country })}${company.website ? link(company.website, 'Open their website') : ''}`)).join('')) : none('No earlier winner found in this country.')}${link(item.page, 'Open the contract')}${button({ action: 'hide', number: item.number }, 'Not for me')}</article>`;
  const renewal = item => `<article><h3>${esc(item.title)}</h3><p>Ends ${esc(item.ends)}${item.bids ? ` · ${item.bids} bid${item.bids === 1 ? '' : 's'} last time` : ''}${item.value ? ` · ${esc(money(item))}` : ''}</p><p class="dim">${esc(item.buyer)} · ${esc(item.country)} · held by ${esc(item.winners.slice(0, 3).join(', '))}</p>${item.rivals.length ? fold(`Others who win this kind: ${item.rivals.length}`, item.rivals.map(company => fold(person(company), write({ name: company.name, about: 'renewal', subject: `Contract ending ${item.ends}`, body: renewalMessage(item, company, sender), country: item.country }))).join('')) : ''}${link(item.page, 'Open the notice')}${button({ action: 'hide', number: item.number }, 'Not for me')}</article>`;

  const judge = site => `<article><h3>${esc(site.name)}</h3><p class="dim">${esc(site.host)} · ${esc(site.kind)} · ${esc(site.area)}${site.builder ? ` · built by ${esc(site.builder.name)}` : ''}${site.adTags?.length ? ` · has a tag for ${esc(site.adTags.join(' and '))}` : ''}</p>${site.found.map(item => `<p>${esc(plainProblem(item.code))}</p><p class="dim">How to check: ${esc(howToCheck(item.code))}</p>${fold('What I saw', `<p>${esc(item.title)}</p><code>${esc(item.excerpt)}</code>`)}${link(item.page, 'Open the page')}`).join('')}<div class="row">${button({ action: 'verdict', host: site.host, verdict: 'real' }, 'Real', 'real')}${button({ action: 'verdict', host: site.host, verdict: 'not_real' }, 'Not real')}</div></article>`;
  const proofLink = site => site.proof?.state === 'ready' && engine.address ? `${engine.address}/p/${site.proof.id}/` : null;
  const proof = site => { const { proof: made } = site; if (!made || made.state === 'removed') return none(`${site.host}: the proof was removed.`); if (made.state === 'wanted') return none(`${site.host}: the proof comes in the next round.`); const page = proofLink(site); const seen = Object.entries(made.seen ?? {}).map(([what, item]) => `${{ open: 'opened', play: 'film played', try: 'form tried', ask: 'question asked' }[what]} ${item.times}×`).join(', ');
    return `<p><strong>${esc(site.host)}</strong></p>${made.film ? `<video controls playsinline preload="none" src="/film/${esc(made.id)}.mp4"></video><a class="open" download="${esc(site.host)}.mp4" href="/film/${esc(made.id)}.mp4">Save the film</a>` : made.noFilm ? none(`No film: ${made.noFilm}`) : ''}${page ? copyBox(page, 'Copy the page address') : ''}${seen ? `<p>${esc(seen)}</p>` : ''}${button({ action: 'remove-proof', host: site.host }, 'Remove proof')}`; };
  const fixedLink = site => config.publicAddress && engine.address === config.publicAddress ? proofLink(site) : null;
  const builder = item => { const text = builderMessage(item, sender); const sheet = fixSheet(item); return `<article><h3>${esc(item.name)}</h3><p class="dim">${esc(item.host)} · ${item.sites} read · ${item.real.length} real · ${item.waiting} to judge · ${item.fixable.length} with small fixes</p>${text ? write({ name: item.host, about: 'website', subject: `A problem on ${item.real[0].host}`, body: text, to: state.builderMail[item.host] ?? '', country: countryOfArea(item.real[0].area) }) : ''}${item.real.length ? fold('Proof', item.real.map(proof).join('')) : ''}${sheet ? fold('Ready fixes', copyBox(sheet, 'Copy fix sheet')) : ''}${link(item.url, 'Open their website')}</article>`; };
  const alone = site => `<article><h3>${esc(site.name)}</h3><p class="dim">${esc(site.host)} · its website names no builder</p>${write({ name: site.host, about: 'website', subject: `A problem on ${site.host}`, body: businessMessage(site, sender, fixedLink(site)), to: site.email ?? '', country: countryOfArea(site.area) })}${fold('Proof', proof(site))}</article>`;
  const watched = item => { const report = watchReport(item, { senderName: sender, now, words: plainProblem }); return `<article><h3>${esc(item.host)}</h3>${report ? `<p>${item.last.seen.up ? 'Opens' : 'Does not open'} · ${(item.log ?? []).length} changes so far</p>${fold('Report for the client', copyBox(report, 'Copy report'))}` : none('The first look comes soon.')}</article>`; };
  const request = item => `<article><h3>${esc(item.need)}</h3><p class="dim">${esc(item.area)}${item.when ? ` · ${esc(item.when)}` : ''}${item.budget ? ` · ${esc(item.budget)}` : ''} · given to ${item.given.length} of 3</p>${fold('Offer for a business, without the name', copyBox(offerText(item, sender), 'Copy offer'))}${fold('Person', `<p>${esc(item.name)}<br>${esc(item.contact)}</p>${none(`Agreed on ${new Date(item.consent.at).toISOString().slice(0, 10)}: “${item.consent.text}”`)}`)}${item.given.length < 3 ? `<form method="post" action="/do"><input type="hidden" name="token" value="${esc(token)}"><input type="hidden" name="view" value="more"><input type="hidden" name="action" value="introduce"><input type="hidden" name="id" value="${esc(item.id)}"><label>Business that said yes<input name="business" required maxlength="120"></label><button>Make the introduction</button></form>` : ''}${item.given.map(given => none(`Given to ${given.name}`)).join('')}${button({ action: 'delete-request', id: item.id }, 'Delete this request')}</article>`;
  const plugin = item => `<article><h3>${esc(item.name)}</h3><p>${item.installs.toLocaleString('en-US')} ${esc(item.unit ?? 'websites')} · last update ${esc(item.updated)}</p><p class="dim">by ${esc(item.author)}${item.wanted ? ' · the owner looks for someone to take over' : ''}${item.unanswered ? ` · ${item.unanswered} open question${item.unanswered === 1 ? '' : 's'}` : ''}${item.tested ? ` · tested up to WordPress ${esc(item.tested)}` : ''}${item.rating ? ` · ${item.rating.toFixed(1)} stars` : ''}</p>${fold('Write to the owner', write({ name: `plugin ${item.slug}`, about: 'plugin', subject: `Your plugin ${item.name.slice(0, 60)}`, body: orphanMessage(item, sender) }))}${link(item.page, 'Open the plugin')}${item.profile ? link(item.profile, 'Open the owner’s profile') : ''}${button({ action: 'hide', number: item.slug }, 'Not for me')}</article>`;
  const sentCard = item => `<article><h3>${esc(item.name)}</h3><p class="dim">${esc(item.about)} · ${new Date(item.at).toISOString().slice(0, 10)}${ANSWERS[item.status] ? ` · ${ANSWERS[item.status]}` : ' · no answer yet'}</p><div class="row wrap">${Object.entries(ANSWERS).filter(([key]) => key !== item.status).map(([key, label]) => button({ action: 'answer', name: item.name, status: key }, label)).join('')}</div></article>`;

  const parts = {
    '': () => { const jobs = [[all.toJudge.length, 'Problems to judge', 'websites'], [all.tenders.length, 'Open contracts', 'contracts'], [all.renewals.length, 'Contracts that end soon', 'contracts'], [all.requests.length, 'People who want an offer', 'more']].filter(([count]) => count);
      return `<p><strong>${esc(all.decision)}</strong></p>${desk.warnings.map(text => `<p class="bad">${esc(text)}</p>`).join('')}<h2>Next</h2>${jobs.map(([count, label, to]) => `<a class="open" href="/${to}">${label}: ${count}</a>`).join('') || none('Nothing needs you right now.')}<h2>So far</h2><p>Messages: ${desk.sent} sent, ${desk.yes} interested, ${desk.paid} paid. Today ${sentToday(engine, now)} of ${config.messagesPerDay}.</p><p class="dim">Read ${all.read} · waiting ${all.waitingToCheck} · second check due ${all.secondCheckDue} · could not read ${all.unreadable} · today ${state.checkedToday} of ${config.sitesPerDay}</p>${engine.address ? `<h2>Your public address</h2>${copyBox(engine.address, 'Copy address')}${config.publicAddress === engine.address ? '' : none('It changes when you restart. Send the film itself, not this link.')}` : ''}`; },
    contracts: () => `<h2>Open contracts (${all.tenders.length})</h2>${all.tenders.slice(0, 20).map(contract).join('') || none('No open contract yet.')}<h2>Ending soon (${all.renewals.length})</h2>${none('Public contracts are often offered again when they end, but not always.')}${all.renewals.slice(0, 20).map(renewal).join('')}`,
    websites: () => `<h2>Your turn (${all.toJudge.length})</h2>${all.toJudge.slice(0, 20).map(judge).join('') || none('No problem is waiting for you.')}<h2>Businesses to write to (${all.alone.length})</h2>${all.alone.slice(0, 20).map(alone).join('') || none('None yet.')}<h2>Who built these websites (${all.builders.length})</h2>${all.builders.slice(0, 20).map(builder).join('') || none('No builder found yet. Only some websites name theirs.')}`,
    messages: () => `<h2>Messages (${desk.sent})</h2>${desk.warnings.map(text => `<p class="bad">${esc(text)}</p>`).join('')}${desk.list.slice(0, 100).map(sentCard).join('') || none('You have not sent a message yet.')}`,
    more: () => { const sum = graphSummary(engine.graph); const found = search ? profile(engine.graph, search) : null; const names = search && !found ? searchNames(engine.graph, search) : []; const ready = Object.values(state.sites).filter(badge);
      const rows = (title, list) => list.length ? `<p class="dim">${title}</p><p>${list.map(item => `${esc(item.name)} (${item.times})`).join('<br>')}</p>` : '';
      return `<h2>People who want an offer (${all.requests.length})</h2>${all.requests.slice(0, 30).map(request).join('') || none('Nobody yet. They write on your public address, under /request.')}<h2>Clients you watch (${all.watch.length})</h2>${all.watch.map(watched).join('') || none('Write client websites in watch.txt, one on each line.')}<h2>Look up a company</h2>${none(`${sum.awards} contracts, ${sum.companies} companies, ${sum.buyers} public buyers.${sum.oneBid === null ? '' : ` In ${sum.oneBid}% only one company bid.`}`)}<form method="get" action="/more"><label>Company or public buyer<input name="q" value="${esc(search)}" maxlength="150"></label><button>Look up</button></form>${found ? `<article><h3>${esc(found.name)}</h3><p>Won ${found.won}${found.alone ? `, ${found.alone} without a rival` : ''}. Bought ${found.bought}.</p>${rows('Works for', found.buyers)}${rows('Buys from', found.suppliers)}${rows('Others who win the same work', found.rivals)}${found.ending.length ? `<p class="dim">Contracts with an end date</p><p>${found.ending.map(item => `${esc(item.ends)}: ${esc(item.title)}`).join('<br>')}</p>` : ''}</article>` : names.length ? `<p>${names.map(item => `<a href="/more?q=${encodeURIComponent(item.name)}">${esc(item.name)}</a> (${item.times})`).join('<br>')}</p>` : search ? none('Not on the map yet.') : ''}<h2>Plugins that nobody looks after (${all.plugins.length})</h2>${none('Many websites use them. Some are simply finished and need nothing, so read the open questions first.')}${all.plugins.length ? fold('Show the best 20', all.plugins.slice(0, 20).map(plugin).join('')) : ''}<h2>Are there free gaps on prediction markets?</h2><p>${esc(gapVerdict(state.studies))}</p>${state.studies.length ? none(`Last study: ${state.studies.at(-1).baskets} baskets in ${state.studies.at(-1).events} events, $${state.studies.at(-1).total.toFixed(2)} after fees. This part only reads prices. It cannot trade.`) : ''}<h2>Websites that passed (${ready.length})</h2>${none(engine.address ? `Their badge is at ${engine.address}/badge/WEBSITE.svg` : 'They can get a badge when you share your public address.')}`; }
  };
  const minutes = state.lastRoundAt ? Math.max(0, Math.round((now - state.lastRoundAt) / 60000)) : null;
  const nonce = crypto.createHash('sha256').update(`style:${token}`).digest('base64url').slice(0, 22);
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Phone engine</title><style nonce="${nonce}">
:root{color-scheme:light dark;--bg:#f6f5f1;--card:#fff;--ink:#1c1b19;--dim:#66625a;--line:#dcd8ce;--go:#13603f;--on:#fff;--bad:#a81720}
@media(prefers-color-scheme:dark){:root{--bg:#141412;--card:#1f1e1b;--ink:#f0ede5;--dim:#a8a398;--line:#38352f;--go:#7fd0a6;--on:#0d1f16;--bad:#ff8f8f}}
*{box-sizing:border-box}body{margin:0 auto;max-width:640px;padding:20px 16px 60px;background:var(--bg);color:var(--ink);font:17px/1.45 system-ui,sans-serif;overflow-wrap:anywhere}
h1{font-size:24px;margin:0 0 4px}h2{font-size:19px;margin:32px 0 10px}h3{font-size:17px;margin:0}p{margin:6px 0}a{color:inherit}.dim{color:var(--dim);font-size:14px}.bad{color:var(--bad);font-weight:600}
nav{display:flex;justify-content:space-between;overflow-x:auto;margin:14px -8px 0;padding:0 0 8px;border-bottom:1px solid var(--line)}nav a{flex:none;min-height:44px;padding:11px 9px;border-radius:10px;text-decoration:none;font-size:15px}nav a[aria-current]{background:var(--go);color:var(--on)}
article{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px;margin:0 0 12px}.row{display:flex;gap:10px;margin-top:12px}.row form{flex:1}.wrap{flex-wrap:wrap}.wrap form{flex:1 1 40%}
button,.open{display:block;width:100%;min-height:48px;padding:12px;border-radius:10px;border:1px solid var(--line);background:transparent;color:var(--ink);font:inherit;text-align:center;text-decoration:none;margin-top:8px}
.real,.copy{background:var(--go);color:var(--on);border-color:var(--go)}code{display:block;font-size:13px;white-space:pre-wrap}textarea,input{width:100%;font:16px/1.4 system-ui,sans-serif;padding:10px;border-radius:8px;border:1px solid var(--line);background:var(--bg);color:var(--ink);margin-top:12px}video{width:100%;max-height:70vh;border-radius:10px;background:#17171a;margin-top:8px}summary{min-height:40px;padding:8px 0;color:var(--dim)}
</style></head><body><h1>Phone engine</h1><p>${esc(state.lastNote)}${minutes === null ? '' : ` <span class="dim">${minutes} min ago</span>`}</p><nav>${VIEWS.map(([key, label]) => `<a href="/${key}"${key === view ? ' aria-current="page"' : ''}>${label}</a>`).join('')}</nav>${note ? `<article>${copyBox(note, 'Copy introduction')}</article>` : ''}
${(parts[view] ?? parts[''])()}
<p class="dim">This engine sends no message by itself. Before you send one, check the rules for the country you write to. Map data © OpenStreetMap contributors. Contracts from TED, © European Union.</p>
<script nonce="${nonce}">for(const b of document.querySelectorAll('.copy'))b.onclick=async()=>{const t=b.previousElementSibling;try{await navigator.clipboard.writeText(t.value)}catch{t.select();document.execCommand('copy')}b.textContent='Copied'}</script></body></html>`;
  return { html, csp: `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; media-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'` };
}

/** Everything a tap can do. Returns true, false, or a text to show. */
function act(engine, fields, now) {
  const get = name => fields.get(name) ?? '';
  switch (get('action')) {
    case 'verdict': return setVerdict(engine, get('host'), get('verdict'));
    case 'hide': return hideTender(engine, get('number'));
    case 'remove-proof': return removeProof(engine, get('host'));
    case 'sent': return markSent(engine, { name: get('name'), about: get('about') }, now);
    case 'answer': return markAnswer(engine, get('name'), get('status'), now);
    case 'introduce': return introduce(engine, get('id'), get('business'), now) ?? false;
    case 'delete-request': return deleteRequest(engine, get('id'));
    default: return false;
  }
}

/** Request handler for the page. It answers only on this phone's own address. */
export function pageHandler(engine, { token, port, wake = () => {}, now = () => Date.now() }) {
  const allowedHosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
  const send = (response, status, body, headers = {}) => { response.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff', ...headers }); response.end(body); };
  const show = (response, view, extra) => { const page = renderPage(engine, token, now(), view, extra); send(response, 200, page.html, { 'content-security-policy': page.csp }); };
  return async (request, response) => {
    if (!allowedHosts.has(request.headers.host)) return send(response, 403, 'Refused');
    const url = new URL(request.url, `http://127.0.0.1:${port}`); const view = url.pathname.slice(1);
    if (request.method === 'GET' && VIEWS.some(([key]) => key === view)) return show(response, view, { search: (url.searchParams.get('q') ?? '').slice(0, 150) });
    const film = /^film\/([a-f0-9]{24})\.mp4$/.exec(view);
    if (request.method === 'GET' && film) { const file = path.join(engine.dir, 'films', `${film[1]}.mp4`); if (!fs.existsSync(file)) return send(response, 404, 'No film'); return send(response, 200, fs.readFileSync(file), { 'content-type': 'video/mp4' }); }
    if (request.method !== 'POST' || view !== 'do') return send(response, 404, 'Not found');
    let body = '';
    for await (const chunk of request) { body += chunk; if (body.length > 4000) return send(response, 413, 'Too large', { connection: 'close' }); }
    const fields = new URLSearchParams(body);
    if (fields.get('token') !== token) return send(response, 403, 'Refused');
    const done = act(engine, fields, now()); const back = VIEWS.some(([key]) => key === fields.get('view')) ? fields.get('view') : '';
    if (!done) return send(response, 409, 'That is no longer possible. Go back and open the page again.');
    if (fields.get('verdict') === 'real') wake();
    return typeof done === 'string' ? show(response, back, { note: done }) : send(response, 303, '', { location: `/${back}` });
  };
}
