// Requests from real people who want an offer, and who agreed to be contacted.
//
// Someone fills in a form that says plainly what happens. The desk shows the
// businesses the request without the name or number. Contact details go out only
// for a request with consent, to three businesses at most, and are deleted after
// thirty days.
import crypto from 'node:crypto';

const DAY_MS = 24 * 60 * 60 * 1000;
export const KEEP_DAYS = 30; export const MOST_BUSINESSES = 3;
const clean = (value, max) => String(value ?? '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
export const consentText = sender => `I agree that ${sender} gives my request, name and contact to up to ${MOST_BUSINESSES} businesses, so that they can contact me about this request only. I can take this back at any time.`;

/** Save a request. Returns why it was refused, or the request. */
export function addRequest(engine, fields, now) {
  if (clean(fields.website, 50)) return { refused: 'spam' }; // A field that people cannot see.
  const need = clean(fields.need, 400); const area = clean(fields.area, 80); const name = clean(fields.name, 80); const contact = clean(fields.contact, 120);
  if (need.length < 10 || !area || !name) return { refused: 'Please fill in what you need, where, and your name.' };
  if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(contact) && !/^\+?[\d\s().-]{7,20}$/.test(contact)) return { refused: 'Please write an email address or a phone number.' };
  if (fields.consent !== 'yes') return { refused: 'Without your yes I may not pass the request on.' };
  const requests = Object.values(engine.state.requests);
  if (requests.filter(item => now - item.at < DAY_MS).length >= 100) return { refused: 'Too many requests today. Please try again tomorrow.' };
  if (requests.some(item => item.contact.toLowerCase() === contact.toLowerCase() && item.need === need)) return { refused: 'I already have this request.' };
  const id = crypto.randomBytes(8).toString('hex');
  engine.state.requests[id] = { id, at: now, need, area, when: clean(fields.when, 60), budget: clean(fields.budget, 60), name, contact, consent: { text: consentText(engine.config.senderName), at: now }, given: [] }; engine.save();
  return engine.state.requests[id];
}
export function forgetOldRequests(engine, now) {
  let gone = 0; for (const [id, item] of Object.entries(engine.state.requests)) if (now - item.at >= KEEP_DAYS * DAY_MS) { delete engine.state.requests[id]; gone += 1; }
  return gone;
}
export function deleteRequest(engine, id) { if (!Object.hasOwn(engine.state.requests, id)) return false; delete engine.state.requests[id]; engine.save(); return true; }

/** The request as a business may see it before it says yes. */
export function offerText(request, senderName) {
  const hide = text => [request.name, ...request.name.split(' ').filter(part => part.length > 2)].reduce((all, part) => all.replace(new RegExp(`(?<![\\p{L}\\p{N}])${part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'giu'), '[name]'), text)
    .replace(/[^\s@]+@[^\s@]+\.[a-z]{2,}/gi, '[email]').replace(/(?:https?:\/\/|www\.)\S+/gi, '[link]').replace(/\+?\d[\d\s().-]{6,}\d/g, '[number]');
  return ['Hi,', '', 'Someone asked me for an offer, and agreed to be contacted by up to three businesses:', '', `Needs: ${hide(request.need)}`, `Where: ${hide(request.area)}`, ...(request.when ? [`When: ${hide(request.when)}`] : []), ...(request.budget ? [`Budget: ${hide(request.budget)}`] : []), '', 'Do you want to talk to this person? If you do, I will tell you how it works and what it costs before you pay anything.', '', senderName].join('\n');
}
/** Hand the contact to one business. Null without consent, twice, or after three. */
export function introduce(engine, id, business, now) {
  const request = Object.hasOwn(engine.state.requests, id) ? engine.state.requests[id] : null; const name = clean(business, 120);
  if (!request?.consent?.at || !name || request.given.length >= MOST_BUSINESSES || request.given.some(item => item.name.toLowerCase() === name.toLowerCase()) || now - request.at >= KEEP_DAYS * DAY_MS) return null;
  request.given.push({ name, at: now }); engine.save();
  return introduction(request, name, engine.config.senderName);
}
export const introduction = (request, business, senderName) => [`Hi ${business},`, '', `${request.name} asked for: ${request.need}`, `Where: ${request.area}`, `Contact: ${request.contact}`, '', 'They agreed on ' + new Date(request.consent.at).toISOString().slice(0, 10) + ' to be contacted about this request only. Please do not use the contact for anything else, and delete it if they ask.', '', senderName].join('\n');
