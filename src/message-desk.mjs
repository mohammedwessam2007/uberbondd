// Keeps order in the messages a person sends: who was written to, who answered,
// who never wants a message again, and how many are left today. It opens the
// email app with the text ready. Pressing send stays with the person.
import { companyKey } from './tender-engine.mjs';

const DAY_MS = 24 * 60 * 60 * 1000;
export const ANSWERS = Object.freeze({ yes: 'Interested', no: 'Said no', paid: 'Paid', stop: 'Never write again' });

export const contactKey = name => companyKey(name);
export const sentToday = (engine, now) => Object.values(engine.state.sent).filter(item => now - item.at < DAY_MS).length;
/** Why a message must wait, or null. */
export function whyNot(engine, name, now) {
  const key = contactKey(name); const before = Object.hasOwn(engine.state.sent, key) ? engine.state.sent[key] : null;
  if (before?.status === 'stop') return 'They asked for no more messages.';
  if (before) return `You wrote to them on ${new Date(before.at).toISOString().slice(0, 10)}.`;
  if (sentToday(engine, now) >= engine.config.messagesPerDay) return `Today's ${engine.config.messagesPerDay} messages are done.`;
  return null;
}
export function markSent(engine, { name, about }, now) {
  if (!contactKey(name) || whyNot(engine, name, now)) return false;
  engine.state.sent[contactKey(name)] = { name: String(name).slice(0, 120), about: String(about).slice(0, 20), at: now, status: 'sent' }; engine.save();
  return true;
}
export function markAnswer(engine, name, status, now) {
  const key = contactKey(name); if (!Object.hasOwn(ANSWERS, status) || !Object.hasOwn(engine.state.sent, key)) return false;
  Object.assign(engine.state.sent[key], { status, answeredAt: now }); engine.save();
  return true;
}
export function deskSummary(engine) {
  const all = Object.values(engine.state.sent); const of = status => all.filter(item => item.status === status).length;
  const rule = about => { const some = all.filter(item => item.about === about); const good = some.filter(item => ['yes', 'paid'].includes(item.status)).length; return some.length >= 20 && good === 0 ? `Stop or change the ${about} message: ${some.length} sent and nobody was interested.` : null; };
  return { sent: all.length, yes: of('yes'), no: of('no'), paid: of('paid'), stop: of('stop'), warnings: ['contract', 'renewal', 'website', 'plugin'].map(rule).filter(Boolean), list: all.sort((a, b) => b.at - a.at) };
}
/** A link that opens the email app with everything filled in. */
export const mailLink = ({ to = '', subject, body }) => `mailto:${encodeURIComponent(to).replace('%40', '@')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.replace(/\n/g, '\r\n'))}`;
