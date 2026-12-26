// Small facts about a website that anyone can see, each with a ready fix.
//
// They come from the page that was read anyway and from public DNS records, so
// they cost the website no extra visit. Each one states what is missing. None
// says that a law was broken or that mail goes to spam: that cannot be seen
// from outside.
const attribute = (tag, name) => { const match = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i')); return match ? match[1] ?? match[2] ?? match[3] : null; };
const has = (tag, name) => new RegExp(`\\s${name}(?=[\\s=>/])`, 'i').test(tag);
const escapeRx = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const FIX_TITLES = Object.freeze({
  NO_DMARC: 'no DMARC record, so other people can send email in this name more easily',
  NO_SPF: 'no SPF record, so mail services cannot see which servers may send its email',
  TWO_SPF: 'more than one SPF record, which mail services treat as an error',
  FIELD_WITHOUT_NAME: 'a form field without a name for screen readers',
  IMAGE_WITHOUT_TEXT: 'images without a text for screen readers',
  PAGE_WITHOUT_LANGUAGE: 'a page that does not say its language',
  ZOOM_BLOCKED: 'a page that stops visitors from zooming in'
});

/** What the page code itself shows. */
export function pageFixes(html) {
  const code = String(html ?? '').replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|template|noscript)\b[\s\S]*?<\/\1\s*>/gi, '');
  const fixes = [];
  const page = code.match(/<html\b[^>]*>/i)?.[0];
  if (page && !attribute(page, 'lang')?.trim() && !attribute(page, 'xml:lang')?.trim()) fixes.push({ code: 'PAGE_WITHOUT_LANGUAGE', count: 1, fix: 'Write the language in the first tag, for example: <html lang="en">' });

  const images = [...code.matchAll(/<img\b[^>]*>/gi)].map(match => match[0]).filter(tag => !has(tag, 'alt') && !has(tag, 'aria-label') && !has(tag, 'aria-labelledby') && !has(tag, 'title') && !/\s(?:role\s*=\s*["']?(?:presentation|none)|aria-hidden\s*=\s*["']?true)/i.test(tag) && !/\s(?:width|height)\s*=\s*["']?[01]["'\s>]/i.test(tag));
  if (images.length) fixes.push({ code: 'IMAGE_WITHOUT_TEXT', count: images.length, fix: 'Add alt="what the picture shows" to each image. For decoration use alt="".' });

  const wrapped = [...code.matchAll(/<label\b[^>]*>([\s\S]*?)<\/label\s*>/gi)].map(match => match[1]).join('\n');
  const fields = [...code.matchAll(/<(?:input|select|textarea)\b[^>]*>/gi)].map(match => match[0]).filter(tag => {
    if (/^<input/i.test(tag) && /^(hidden|submit|button|reset|image)$/i.test(attribute(tag, 'type') ?? '')) return false;
    if (['aria-label', 'aria-labelledby', 'title', 'placeholder'].some(name => attribute(tag, name)?.trim())) return false;
    if (/\s(?:aria-hidden\s*=\s*["']?true|hidden(?=[\s>])|tabindex\s*=\s*["']?-1)|display\s*:\s*none/i.test(tag)) return false;
    const id = attribute(tag, 'id');
    return !(id && new RegExp(`<label\\b[^>]*\\sfor\\s*=\\s*["']?${escapeRx(id)}["'\\s>]`, 'i').test(code)) && !wrapped.includes(tag);
  });
  if (fields.length) fixes.push({ code: 'FIELD_WITHOUT_NAME', count: fields.length, fix: 'Give each field a label, for example: <label for="email">Email</label> <input id="email" type="email">' });

  const view = [...code.matchAll(/<meta\b[^>]*>/gi)].map(match => match[0]).find(tag => /^viewport$/i.test(attribute(tag, 'name') ?? ''));
  const content = view ? attribute(view, 'content') ?? '' : ''; const largest = Number(content.match(/maximum-scale\s*=\s*([\d.]+)/i)?.[1] ?? 10);
  if (/user-scalable\s*=\s*(no|0)\b/i.test(content) || largest < 2) fixes.push({ code: 'ZOOM_BLOCKED', count: 1, fix: '<meta name="viewport" content="width=device-width, initial-scale=1">' });
  return fixes;
}

/** Public DNS over https, because Node on a phone has no DNS settings file. */
export async function publicDns(name, type, fetchImpl = fetch) {
  const response = await fetchImpl(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`, { headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`DNS answered ${response.status}`);
  const answer = await response.json();
  if (![0, 3].includes(answer.Status)) throw new Error(`DNS status ${answer.Status}`);
  const number = { TXT: 16, MX: 15 }[type];
  return (answer.Answer ?? []).filter(item => item.type === number).map(item => type === 'TXT' ? String(item.data).replace(/^"|"$/g, '').replace(/"\s+"/g, '') : String(item.data));
}
const MAIL_SERVICE = [[/google(mail)?\.com\.?$/i, 'Google', 'include:_spf.google.com'], [/protection\.outlook\.com\.?$/i, 'Microsoft', 'include:spf.protection.outlook.com'], [/zoho\.(com|eu)\.?$/i, 'Zoho', 'include:zoho.com']];

/** The mail records of a domain. Empty when it takes no mail or DNS gives no clear answer. */
export async function mailFixes(host, dns = publicDns) {
  try {
    const servers = (await dns(host, 'MX')).filter(item => !/^\d+\s+\.$/.test(item));
    if (!servers.length) return [];
    const parent = host.split('.').slice(1).join('.');
    const [texts, own, above] = await Promise.all([dns(host, 'TXT'), dns(`_dmarc.${host}`, 'TXT'), parent.includes('.') ? dns(`_dmarc.${parent}`, 'TXT') : []]);
    const fixes = []; const spf = texts.filter(text => /^v=spf1(\s|$)/i.test(text));
    if (![...own, ...above].some(text => /^v=DMARC1\s*;/i.test(text))) fixes.push({ code: 'NO_DMARC', count: 1, fix: `Add a TXT record. Name: _dmarc.${host}  Value: v=DMARC1; p=none  (this only watches; make it stricter later)` });
    if (spf.length > 1) fixes.push({ code: 'TWO_SPF', count: spf.length, fix: `Join the ${spf.length} SPF records into one and delete the others.` });
    if (!spf.length) {
      const service = MAIL_SERVICE.find(([pattern]) => servers.some(server => pattern.test(server)));
      fixes.push({ code: 'NO_SPF', count: 1, fix: service ? `Its mail runs on ${service[1]}. Starting value for a TXT record on ${host}: v=spf1 ${service[2]} ~all  Add every other service that sends mail for it before you save.` : `Add a TXT record on ${host} that starts with v=spf1 and names every service that sends its mail.` });
    }
    return fixes;
  } catch { return []; }
}
