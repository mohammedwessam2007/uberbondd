// Watches the websites of paying clients and says what changed.
//
// A change is reported only after a second look at least an hour later, so a
// short break or a slow server does not cause a false alarm.
export const CONFIRM_AFTER_MS = 60 * 60 * 1000; const DAY_MS = 24 * 60 * 60 * 1000;

/** What matters about a website on one day. */
export const snapshot = ({ readable, paths, problems, fixes }) => readable ? { up: true, phones: paths.phones, emails: paths.emails, booking: paths.booking, forms: paths.forms > 0, problems: problems.map(item => item.code).sort(), fixes: fixes.map(item => item.code).sort() } : { up: false };

/** The differences in plain words. `worse` marks those that can cost customers. */
export function changes(before, after, words = code => code) {
  if (!after.up) return before.up ? [{ worse: true, text: 'The website does not open.' }] : [];
  if (!before.up) return [{ worse: false, text: 'The website opens again.' }];
  const list = []; const lost = (a, b) => a.filter(item => !b.includes(item));
  for (const [key, name] of [['phones', 'phone number'], ['emails', 'email address'], ['booking', 'booking link']]) {
    for (const item of lost(before[key], after[key])) list.push({ worse: after[key].length === 0, text: `The ${name} ${item} is gone from the website.` });
    for (const item of lost(after[key], before[key])) list.push({ worse: false, text: `There is a new ${name}: ${item}.` });
  }
  if (before.forms !== after.forms) list.push(after.forms ? { worse: false, text: 'There is a contact form again.' } : { worse: true, text: 'The contact form is gone.' });
  for (const code of lost(after.problems, before.problems)) list.push({ worse: true, text: `New problem: ${words(code)}` });
  for (const code of lost(before.problems, after.problems)) list.push({ worse: false, text: `Solved: ${words(code)}` });
  for (const code of lost(after.fixes, before.fixes)) list.push({ worse: false, text: `New small problem: ${words(code)}` });
  for (const code of lost(before.fixes, after.fixes)) list.push({ worse: false, text: `Solved: ${words(code)}` });
  return list;
}
export const watchDue = (item, now) => item.maybe ? now - item.maybe.at >= CONFIRM_AFTER_MS : !item.last || now - item.last.at >= DAY_MS;

/** Put one look into the record. Returns the confirmed changes. */
export function recordLook(item, seen, now, words) {
  item.looks = (item.looks ?? 0) + 1; item.since ??= now;
  if (!item.last) { item.last = { at: now, seen }; item.log = []; return []; }
  const different = changes(item.last.seen, seen, words);
  if (!different.length) { item.last = { at: now, seen }; delete item.maybe; return []; }
  if (item.maybe && JSON.stringify(item.maybe.seen) === JSON.stringify(seen)) {
    item.log.push(...different.map(change => ({ ...change, at: now }))); item.log = item.log.slice(-200); item.last = { at: now, seen }; delete item.maybe;
    return different;
  }
  item.maybe = { at: now, seen };
  return [];
}
/** The report for the client. */
export function watchReport(item, { senderName, now, words = code => code, days = 30 }) {
  const day = at => new Date(at).toISOString().slice(0, 10); const recent = (item.log ?? []).filter(change => now - change.at < days * DAY_MS); const seen = item.last?.seen;
  if (!seen) return null;
  return [`Website report for ${item.host}`, `${day(Math.max(item.since, now - days * DAY_MS))} to ${day(now)}. Looked ${item.looks} times since ${day(item.since)}.`, '', 'NOW', seen.up ? `- The website opens. ${seen.phones.length} phone number${seen.phones.length === 1 ? '' : 's'}, ${seen.booking.length} booking link${seen.booking.length === 1 ? '' : 's'}, contact form: ${seen.forms ? 'yes' : 'none found'}.` : '- The website does not open.',
    ...(seen.up ? [...seen.problems, ...seen.fixes].map(code => `- Still open: ${words(code)}`) : []), '', 'WHAT CHANGED', ...(recent.length ? recent.map(change => `- ${day(change.at)}: ${change.text}`) : ['- Nothing.']), '', 'I look from outside, once a day. I cannot see if a form message arrives: please send yourself one test message each month.', '', senderName].join('\n');
}
