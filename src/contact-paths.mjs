// The ways a customer can reach a business from its website, and which of them
// are dead. It reads the page and asks a booking page if it still exists. It
// never books, writes or calls.
import { decodeEntities, visibleText } from './inquiry-path-coherence.mjs';
import { fetchPublicPinned } from './inquiry-public-http.mjs';

const BOOKING = /(^|\.)(calendly\.com|cal\.com|acuityscheduling\.com|as\.me|setmore\.com|simplybook\.me|youcanbook\.me|appointlet\.com|zcal\.co|savvycal\.com)$/i;
const GENERAL = /^(info|contact|hello|hi|office|sales|support|admin|enquiries|inquiries|mail|team|service|bookings?|studio)@/i;
const unique = list => [...new Set(list)];

export function contactPaths(html, pageUrl) {
  const code = String(html ?? '').replace(/<!--[\s\S]*?-->/g, ''); const phones = []; const emails = []; const booking = []; const whatsapp = [];
  for (const match of code.matchAll(/<a\b[^>]*?\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)) {
    const href = decodeEntities(match[1] ?? match[2] ?? match[3] ?? '').trim();
    if (/^tel:/i.test(href)) { const digits = href.slice(4).replace(/[^\d+]/g, ''); if (digits) phones.push(digits); continue; }
    if (/^mailto:/i.test(href)) { let address = href.slice(7).split('?')[0].trim().toLowerCase(); try { address = decodeURIComponent(address); } catch { continue; } if (/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(address)) emails.push(address); continue; }
    let url; try { url = new URL(href, pageUrl); } catch { continue; }
    if (!/^https?:$/.test(url.protocol)) continue;
    if (BOOKING.test(url.hostname) && url.pathname.length > 1) booking.push(url.href);
    if (/^(www\.)?wa\.me$/i.test(url.hostname)) whatsapp.push(url.href);
  }
  const forms = [...code.matchAll(/<form\b[^>]*>([\s\S]*?)<\/form\s*>/gi)].filter(match => /<textarea|type\s*=\s*["']?(?:email|tel)/i.test(match[1])).length;
  const adTags = [['Meta ads', /connect\.facebook\.net\/[^"']*fbevents\.js|\bfbq\s*\(/i], ['Google Ads', /['"=]AW-\d{6,}/], ['TikTok ads', /analytics\.tiktok\.com|\bttq\.load/i]].filter(([, pattern]) => pattern.test(code)).map(([name]) => name);
  return { phones: unique(phones).sort(), emails: unique(emails).sort(), booking: unique(booking).sort(), whatsapp: unique(whatsapp).sort(), forms, adTags };
}
export function joinPaths(all) {
  const together = key => unique(all.flatMap(item => item[key])).sort();
  return { phones: together('phones'), emails: together('emails'), booking: together('booking'), whatsapp: together('whatsapp'), forms: all.reduce((sum, item) => sum + item.forms, 0), adTags: together('adTags') };
}
/** A shared address such as info@. Addresses of single people are left alone. */
export const generalEmail = paths => paths?.emails.find(address => GENERAL.test(address)) ?? null;

/** Booking pages that say they do not exist, and WhatsApp links with an impossible number. */
export async function deadPaths(paths, { fetchImpl = fetchPublicPinned } = {}) {
  const dead = [];
  for (const href of paths.whatsapp) {
    const number = new URL(href).pathname.slice(1).replace(/\/$/, '');
    if (/^\+?[\d\s().-]+$/.test(decodeURIComponent(number)) && (/^\+?0/.test(number) || number.replace(/\D/g, '').length < 7)) dead.push({ code: 'WHATSAPP_NUMBER_BROKEN', key: href, title: 'WhatsApp link with an impossible number', excerpt: href });
  }
  for (const href of paths.booking.slice(0, 3)) {
    try {
      const response = await fetchImpl(href, { redirect: 'manual', headers: { 'user-agent': 'Mozilla/5.0 (compatible; UberBondLinkCheck/1.0; read-only)' }, signal: AbortSignal.timeout(15_000) });
      await response.body?.cancel?.().catch(() => {});
      // A refusal or a busy server says nothing about the page. Only "not found" and "gone" count.
      if ([404, 410].includes(response.status)) dead.push({ code: 'BOOKING_PAGE_GONE', key: href, title: `The booking page answers ${response.status}`, excerpt: href });
    } catch { /* no answer is not proof */ }
  }
  return dead;
}

/** Plain sentences of a page, for the answers demo. */
export function pageFacts(html, limit = 80) {
  const body = String(html ?? '').replace(/<(script|style|noscript|template|svg|nav)\b[\s\S]*?<\/\1\s*>/gi, ' ').replace(/<\/(p|div|li|h[1-6]|td|section|article|address)>|<br\s*\/?>/gi, '$&\n');
  return unique(body.split('\n').flatMap(part => visibleText(part).replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+(?=[A-Z0-9])/)).map(text => text.trim()).filter(text => text.length >= 20 && text.length <= 280 && text.split(' ').length >= 4)).slice(0, limit);
}
