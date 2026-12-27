// One quiet line about Pro inside your own popup or options page.
//
//   mountProBanner(document.querySelector('#pro'), license, { text: 'Pro adds export to Excel.' });
//
// It opens nothing by itself, covers nothing, counts nothing and loads nothing
// from outside. "Hide" hides it for good on this device.

const HIDDEN = 'proBannerHidden';
const STYLE = 'pro-banner{display:block;font:14px/1.45 system-ui,sans-serif;border:1px solid #8886;border-radius:10px;padding:12px;margin:12px 0}pro-banner p{margin:0 0 8px}pro-banner form{display:flex;gap:8px;flex-wrap:wrap}pro-banner input{flex:1 1 150px;min-width:0}pro-banner input,pro-banner button,pro-banner a{font:inherit;min-height:36px;box-sizing:border-box;padding:7px 11px;border-radius:7px;border:1px solid #8889;color:inherit;background:transparent}pro-banner a{display:inline-block;text-decoration:none;font-weight:600}pro-banner :focus-visible{outline:2px solid;outline-offset:2px}pro-banner [role=status]:empty{display:none}pro-banner [role=status]{margin:8px 0 0}';

/** It never throws: the free parts of your page may wait for it. */
export async function mountProBanner(place, license, { text = 'Pro adds more. Everything that is free stays free.', price = '', storage = globalThis.chrome?.storage?.local, onChange = () => {} } = {}) {
  const make = (tag, fill = {}, attributes = {}) => { const node = Object.assign(page.createElement(tag), fill); for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value); return node; };
  const state = await license.status(); if (!place) return state; const page = place.ownerDocument; let hidden = false; try { hidden = Boolean((await storage?.get(HIDDEN))?.[HIDDEN]); } catch { /* show the line */ }
  // Somebody whose Pro ended must learn why, even when the line was hidden before.
  if (state.pro || (hidden && state.reason === 'none')) { place.replaceChildren(); return state; }
  const box = make('pro-banner', {}, { role: 'region', 'aria-label': 'Pro version' }); const line = make('p', { textContent: text });
  const buy = make('a', { href: license.buyUrl, target: '_blank', rel: 'noopener noreferrer', textContent: price ? `Get Pro, ${price}` : 'Get Pro' }); const hide = make('button', { type: 'button', textContent: 'Hide' });
  const form = make('form'); const field = make('input', { name: 'key', autocomplete: 'off', spellcheck: false, placeholder: 'key_…' }, { 'aria-label': 'License key' }); const send = make('button', { type: 'submit', textContent: 'Use key' }); const answer = make('p', { textContent: state.reason === 'none' ? '' : state.message }, { role: 'status', 'aria-live': 'polite' });
  form.append(field, send, buy, hide); box.append(make('style', { textContent: STYLE }), line, form, answer); place.replaceChildren(box);
  form.addEventListener('submit', async event => { event.preventDefault(); send.disabled = true; answer.textContent = 'Checking…'; const result = await license.activate(field.value); send.disabled = false; answer.textContent = result.message; if (result.pro) { form.remove(); line.remove(); onChange(result); } });
  hide.addEventListener('click', async () => { place.replaceChildren(); try { await storage?.set({ [HIDDEN]: true }); } catch { /* hidden until the page is opened again */ } });
  return state;
}
