// The letters and the send page for owners of neglected extensions.
//
// A card may only say what was seen while the published package ran. The proof
// is a log file on the disk, and the patch that the letter offers must have
// passed its own test. It sends nothing: a person presses Send.
import { shopProblems } from './plugin-shop.mjs';

const esc = value => String(value ?? '').replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`);
export const PATCH_LINE = 'I already wrote and tested a clean patch for this—happy to send you the diff free so you can inspect my code first.';
export const MOST_WORDS = 125; export const LONGEST_SUBJECT = 65;
const BANNED = [/as i read it/i, /later, maybe/i, /i saw that the last update/i, /runs well in today/i, /\[[^\]\n]*\]/, /^\s*(hi|hello|hey)\s*[,!.]?\s*$/im, /—\s*—/];
const HYPE = /\b(amazing|incredible|huge|urgent|guaranteed?|revolutionary|game.?changer|skyrocket|act now)\b|!!/i;
export const countWords = text => String(text).split(/\s+/).filter(Boolean).length;

/** The subject and the text for one owner. */
export function patchLetter(card, sender) {
  const deal = card.sells ? 'You get 40% of net new Pro revenue, in writing, and what you earn now stays yours.' : 'If you like it, I would add an optional Pro version. You get 40% of net Pro revenue, in writing.';
  return { subject: card.subject, body: [`Hi ${card.greet || 'there'},`, card.fault, PATCH_LINE, `You could then give me Chrome's Item Manager role, so the listing stays yours. ${deal} Everything free today stays free, no ads or trackers.`, 'A short no is enough and I will not write again.', sender].join('\n\n') };
}

/** Everything wrong with a finished card. An empty list means a person may send it. */
export function cardProblems(card) {
  const problems = []; const add = (broken, text) => { if (broken) problems.push(text); }; const { subject = '', body = '' } = card.letter ?? {}; const words = countWords(body); const short = String(card.name ?? '').split(/\s[-–|(]|[™(]/)[0].trim();
  add(!card.runtimeVerified || !card.proof, 'the fault was not seen while the package ran'); add(!card.patchVerified, 'the patch did not pass its test');
  add(!/^\d+(\.\d+)*$/.test(card.version ?? '') || !card.files?.length, 'no version or file'); add(!subject || subject.length > LONGEST_SUBJECT, `the subject has ${subject.length} letters`); add(words > MOST_WORDS, `${words} words`);
  add(!body.includes(card.version), 'the letter does not name the version'); add(!card.files?.some(file => body.includes(file.split('/').at(-1))) && !card.files?.some(file => body.includes(file)), 'the letter does not name the file');
  add(!body.includes(PATCH_LINE), 'the free patch is not offered'); add(!/Item Manager/.test(body) || !/listing stays yours/.test(body), 'no Item Manager offer'); add(!/40% of net (new )?Pro revenue, in writing/.test(body), 'no 40% in writing'); add(!/stays free, no ads or trackers/.test(body), 'does not say that free stays free');
  add(card.sells && !/net new Pro revenue/.test(body), 'the owner already sells, so only new revenue may be shared');
  for (const rule of BANNED) add(rule.test(`${subject}\n${body}`), `banned words: ${rule.source}`); add(HYPE.test(`${subject} ${body}`), 'hype'); add(short.length > 3 && !body.toLowerCase().includes(short.toLowerCase()), 'the letter does not name the extension');
  add(!(card.priceUsd >= 9 && card.priceUsd <= 29) || card.pro?.length < 3, 'no price from $9 to $29 with three Pro features'); add(!card.shop || shopProblems(card.shop).length > 0, 'the shop settings are wrong');
  return problems;
}

/** Shop settings for this one product. The three secret values come from your own Paddle account. */
export const shopFor = card => ({ environment: 'sandbox', clientToken: '', webhookSecret: '', payLink: '', products: { [card.productId]: { kind: 'software', name: `${card.shortName ?? card.name} Pro`.slice(0, 80), price: `$${card.priceUsd} a month`, priceUsd: card.priceUsd, what: `${card.pro.join(', ').replace(/^./, first => first.toUpperCase())}.`, priceId: '', maxDevices: 3, payLink: '' } } });
export const mailto = ({ email, letter }, address = '') => `mailto:${encodeURIComponent(email).replaceAll('%40', '@')}?subject=${encodeURIComponent(letter.subject)}&body=${encodeURIComponent(address ? `${letter.body}\n${address}` : letter.body)}`;

export function cardsMarkdown(cards) {
  return `# Top ${cards.length} battle cards\n\nEvery fault below was seen while the published package ran, and every patch passed its test. Private: this file has the email addresses of developers.\n\n${cards.map(card => `## ${card.rank}. ${card.name}\n\n- ${card.installs.toLocaleString('en-US')} users, ${card.rating.toFixed(1)} stars from ${card.votes} votes, last update ${card.updated} (${card.days} days)\n- Page: ${card.page}\n- Version ${card.version}, files: ${card.files.join(', ')}\n- Proof: ${card.proof}, patch test: ${card.verify}\n\n**Fault.** ${card.fault}\n${card.danger ? `\n**Careful.** ${card.danger}\n` : ''}\n**Repair (done).** ${card.repair}\n\n**How it was tested.** ${card.tested}\n${card.note ? `\n**Good to know.** ${card.note}\n` : ''}\n**What to sell.** Pro for $${card.priceUsd} a month${card.sells ? ' (it already sells something, so only new revenue is shared)' : ''}: ${card.pro.join(', ')}.\n\n**Letter to ${card.email}** (${countWords(card.letter.body)} words)\n\n> Subject: ${card.letter.subject}\n>\n${card.letter.body.split('\n').map(line => `> ${line}`.trimEnd()).join('\n')}\n\n**Paddle product**\n\n\`\`\`json\n${JSON.stringify(card.shop.products, null, 1)}\n\`\`\`\n`).join('\n')}`;
}

/** Five lines for the owner and the numbers behind them. */
export const handoff = card => `# ${card.name} ${card.version}: patch\n\n1. Fault: ${card.fault}\n2. Repair: ${card.repair}\n3. Files changed: ${card.files.join(', ')} (${card.added} line${card.added === 1 ? '' : 's'} added, ${card.removed} removed). Permissions stay the same.\n4. Apply: unpack the published ${card.version} package, then run \`patch -p1 --binary < fix.diff\` in its folder.\n5. Test: ${card.tested}\n\nBefore: bug reproduced. After: fixed. The full log is in verify.log.\n${card.note ? `\nNote: ${card.note}\n` : ''}`;

/** One page for the phone. It works without internet and keeps your notes on this device only. */
export function sendPack(cards) {
  const row = card => `<article id="c${card.rank}" data-who="${esc(card.slug ?? card.email)}"><header><b>${card.rank}</b><div><h2>${esc(card.name)}</h2><p class="dim">${card.installs.toLocaleString('en-US')} users · ${card.rating.toFixed(1)} stars · v${esc(card.version)}</p></div></header><p>${esc(card.fault)}</p>${card.danger ? `<p class="care">${esc(card.danger)}</p>` : ''}<p class="ok">Fault seen while running · patch tested</p><p class="dim">To ${esc(card.email)}</p><a class="send" href="${esc(mailto(card))}">Open in email</a><div class="two"><button data-copy="subject">Copy subject</button><button data-copy="body">Copy letter</button></div><details><summary>Read the letter</summary><p><b data-text="subject">${esc(card.letter.subject)}</b></p><pre data-text="body">${esc(card.letter.body)}</pre><p class="dim">${esc(card.tested)}</p></details><div class="three" role="group" aria-label="What happened"><button data-mark="Sent">Sent</button><button data-mark="Replied">Replied</button><button data-mark="Passed">Passed</button></div></article>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>Send pack</title><style>:root{color-scheme:dark}*{box-sizing:border-box}body{margin:0 auto;max-width:640px;padding:20px 16px 60px;background:#0f1215;color:#eceff1;font:16px/1.5 system-ui,sans-serif}h1{font-size:24px;margin:0 0 4px}h2{font-size:17px;margin:0;line-height:1.3}article{background:#191e23;border-radius:14px;padding:16px;margin:14px 0}article.done{opacity:.6}header{display:flex;gap:12px;align-items:flex-start}header b{font-size:20px;color:#f5b942;min-width:26px}p{margin:8px 0}.dim{color:#a5b0b8;font-size:14px}.care{border-left:3px solid #f5b942;padding-left:10px;font-size:14px}.ok{color:#7fd19b;font-size:14px}a.send,button,input{display:block;width:100%;min-height:46px;border-radius:10px;border:1px solid #3a444d;background:#232a31;color:inherit;font:inherit;text-align:center;padding:10px}a.send{background:#f5b942;color:#1a1300;font-weight:650;text-decoration:none;border:0}.two,.three{display:grid;gap:8px;margin-top:8px;grid-template-columns:1fr 1fr}.three{grid-template-columns:repeat(3,1fr)}button[aria-pressed=true]{background:#2f6f49;border-color:#2f6f49}pre{white-space:pre-wrap;font:inherit;background:#12161a;border-radius:10px;padding:12px}summary{min-height:44px;padding-top:12px}input{text-align:left;margin-top:6px}:focus-visible{outline:2px solid #f5b942;outline-offset:2px}</style></head><body><h1>Send pack</h1><p class="dim">${cards.length} letters, the best first. At most 10 a day. <span id="count" role="status"></span></p><label class="dim" for="address">Your postal address, needed for letters to people in the USA. It stays on this device and goes under each letter.</label><input id="address" maxlength="200" autocomplete="street-address">
${cards.map(row).join('\n')}
<script>
const KEY='send-pack-1';let box={};try{box=JSON.parse(localStorage.getItem(KEY))||{}}catch(e){}
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(box))}catch(e){}};
const cards=[...document.querySelectorAll('article')];const address=document.getElementById('address');
const text=(card,what)=>card.querySelector('[data-text='+what+']').textContent+(what==='body'&&box.address?'\\n'+box.address:'');
const draw=()=>{let sent=0;for(const card of cards){const mark=box[card.dataset.who]&&box[card.dataset.who].mark;if(mark)sent+=1;card.classList.toggle('done',Boolean(mark));for(const b of card.querySelectorAll('[data-mark]'))b.setAttribute('aria-pressed',String(b.dataset.mark===mark));const link=card.querySelector('a.send');link.href=link.href.split('&body=')[0]+'&body='+encodeURIComponent(text(card,'body'))}document.getElementById('count').textContent=sent+' of '+cards.length+' done.'};
address.value=box.address||'';address.addEventListener('input',()=>{box.address=address.value.trim();save();draw()});
document.addEventListener('click',async event=>{const button=event.target.closest('button');if(!button)return;const card=button.closest('article');
if(button.dataset.mark){const now=box[card.dataset.who]&&box[card.dataset.who].mark;if(now===button.dataset.mark)delete box[card.dataset.who];else box[card.dataset.who]={mark:button.dataset.mark,at:Date.now()};save();draw();return}
const old=button.textContent;let done=true;try{await navigator.clipboard.writeText(text(card,button.dataset.copy))}catch(e){const area=document.createElement('textarea');area.value=text(card,button.dataset.copy);document.body.append(area);area.select();done=document.execCommand('copy');area.remove()}button.textContent=done?'Copied':'Hold the text to copy';setTimeout(()=>{button.textContent=old},1500)});
draw();
</script></body></html>
`;
}
