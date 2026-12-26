import test from 'node:test';
import assert from 'node:assert/strict';
import { badEmail, commodity, firstName, flags, isLargeOwner, messageProblems, moneyScore, niche, orphanMessage, ownerReason, payoutBlocked, shortlist } from '../src/orphan-radar.mjs';

const plugin = extra => ({ slug: `chrome/${'a'.repeat(32)}`, shop: 'Chrome', name: 'Lead Exporter for LinkedIn', summary: 'Export leads to CSV', category: 'productivity/workflow', author: 'Kim Example', email: 'kim.example@example.org', website: 'https://example.org/', installs: 40_000, unit: 'users', days: 500, updated: '2025-03-02', rating: 3.2, votes: 124, offersInAppPurchases: false, ...extra });

test('addresses that no person reads are refused', () => {
  for (const email of ['noreply@example.org', 'no-reply@example.org', 'DoNotReply@example.org', 'notifications@github.com', '123+kim@users.noreply.github.com', 'incoming+kim-tool-1-issue-@incoming.gitlab.com', 'support@google.com', 'kim@google.com', 'k@example.org', 'reply+AB12@reply.github.com', '', null, 'not an address']) assert.equal(badEmail(email), true, String(email));
  for (const email of ['kim@example.org', 'support@example.org', 'kim.google@gmail.com']) assert.equal(badEmail(email), false, email);
});

test('a company is found by whole words and clear domain parts only', () => {
  for (const [owner, extra] of [['Acme Labs', {}], ['AcmeStudio', {}], ['Kim', { company: 'Kim GmbH' }], ['Kim', { email: 'kim@acme-media.example' }], ['Kim', { website: 'https://dnslytics.com/x' }], ['Kim', { email: 'kim@acmesoftware.io' }], ['Yikes, Inc.', {}], ['Kim', { slug: 'yikes-easy-forms' }], ['rtowebsites', {}], ['Kim Pontet', {}]]) assert.equal(isLargeOwner(owner, 'Tool', extra), true, `${owner} ${JSON.stringify(extra)}`);
  for (const [owner, extra] of [['Vince', {}], ['Medial Nair', {}], ['Kim', { email: 'kim@gmail.com' }], ['Kim', { email: 'vince@medialab.example' }], ['Kim', { slug: 'social-media-tools', website: 'https://github.com/kim/studio' }], ['Kim', { email: 'kim@proton.me' }]]) assert.equal(isLargeOwner(owner, 'Tool', extra), false, `${owner} ${JSON.stringify(extra)}`);
  for (const [owner, extra] of [['inventool.io', {}], ['FakeBrandCo', { email: 'support@fakebrandco.example' }], ['Purple Teapots', { email: 'support@purpleteapots.example' }], ['support', { email: 'support@madeupbot.example' }], ['Snapthing', { website: 'https://getsnapthing.example/' }], ['pretendsystems', {}], ['Free Apps', {}], ['maker-team', { email: 'apps-external@madeup.example' }]]) assert.equal(isLargeOwner(owner, 'Tool', extra), true, owner);
  for (const [owner, extra] of [['zorbik', { email: 'zorbik@zorbik.example' }], ['Robin_Testwell', { email: 'robin@robin-testwell.example' }], ['Kim Example', { email: 'support@example.org' }]]) assert.equal(isLargeOwner(owner, 'Tool', extra), false, owner);
  const firm = (owner, email, name = 'Price Tool') => ownerReason(owner, name, { email });
  for (const role of ['it', 'support', 'info', 'vote', 'extension', 'extensions', 'apps-external', 'mysupport', 'feedback', 'marketing', 'office']) assert.ok(firm('zorbik', `${role}@madeup.example`), role);
  assert.ok(firm('zorbik', 'snapwidget@snapwidget.example')); assert.ok(firm('zorbik', 'pricetool@elsewhere.example')); for (const owner of ['OR Interactive', 'Madeup Apps', 'The Madeup Team']) assert.ok(firm(owner, 'x1@gmail.com'), owner);
  assert.equal(firm('zorbik', 'zorbik@zorbik.example'), null); assert.equal(firm('Robin', 'contact@sleepy.example'), null); assert.equal(firm('Robin Sample', 'extensions@robinsample.example'), null); assert.equal(firm('zorbik', 'support@gmail.com'), null);
  assert.equal(ownerReason('zorbik', 'Tool', { website: 'http://localhost/x' }), null, 'an address with one word');
  assert.equal(isLargeOwner('Tencent', 'Tool'), true); assert.equal(isLargeOwner('Kim', 'Maps & Custom Web Search'), true); assert.match(ownerReason('Acme Labs', 'Tool'), /labs/); assert.equal(ownerReason('Kim', 'Tool'), null);
});

test('warnings come from the listing and the reviews', () => {
  assert.equal(flags(plugin({ offersInAppPurchases: true })).alreadyMonetized, true); assert.equal(flags(plugin({ complaints: [{ text: 'The pro version is gone' }] })).alreadyMonetized, true); assert.equal(flags(plugin()).alreadyMonetized, false);
  assert.equal(flags(plugin({ complaints: [{ text: 'This is adware now' }] })).malwareRisk, true); assert.equal(flags(plugin({ complaints: [{ text: 'I bought a lifetime license and it stopped' }] })).lifetimeTrap, true); assert.equal(flags(plugin({ summary: 'Lifetime value calculator' })).lifetimeTrap, false);
});

test('one-click tools and fun have no money in them', () => {
  for (const name of ['Mute Tab', 'View Image', 'Toggle JavaScript', 'Quick Javascript Switcher', 'Auto Scroll', 'Copy All URLs', 'Page Ruler', 'Measure', 'Image Dimensions', 'Disable Shortcuts', 'Save as WebP', 'AVIF converter', 'Overlay Remover', 'Page load time', 'Edit Anything', 'Docs Quick Create', 'Plain JSON Viewer', 'Mirror Mode for Google Meet', 'Meet Volume Control']) assert.equal(commodity(plugin({ name })), true, name);
  for (const [summary, kind] of [['A REST client for your API', 'testing and developers'], ['Free rank checker', 'SEO and analytics'], ['Fill in OCR text from image', 'documents and typing'], ['A URL extractor', 'data extraction'], ['Images for your ecommerce', 'online sellers']]) assert.equal(niche(plugin({ name: 'Zorbik', summary, category: null }))?.name, kind, summary);
  assert.equal(commodity(plugin()), false); assert.equal(commodity(plugin({ summary: 'Scroll, then measure your reach' })), false);
  assert.equal(niche(plugin()).name, 'recruiting and LinkedIn'); assert.equal(niche(plugin({ name: 'Shopify price tool', summary: '' })).boost, 75);
  for (const name of ['YouTube Downloader', 'Roblox finder', 'Excellent Cats', 'Amazon Prime Video helper', 'Seoul weather', 'SlitherPlus Zoom mod', 'Captcha Solver for Playwright', 'Street View zoom in', 'Snake.io Mod and Bots', 'Skin creator with zoom', 'Trello skins']) assert.equal(niche(plugin({ name, summary: '', category: null })), null, name);
  assert.equal(moneyScore(plugin({ name: 'Cats', summary: '', category: null })), 0); assert.ok(moneyScore(plugin({ name: 'Copy all URLs for SEO', summary: '' })) < 0);
  assert.ok(moneyScore(plugin()) > moneyScore(plugin({ name: 'Gmail notes', summary: '' })), 'the niche counts most');
  assert.ok(moneyScore(plugin({ rating: 2.5 })) > moneyScore(plugin({ rating: 4.4 })));
});

test('the shortlist keeps only the worthwhile and says why it dropped the rest', () => {
  const bad = { email: { email: 'noreply@example.org' }, few: { installs: 14_999 }, many: { installs: 300_001 }, fresh: { days: 364 }, firm: { company: 'Acme Ltd' }, trader: { trader: true }, toggle: { name: 'Copy all URLs for LinkedIn' }, malware: { complaints: [{ text: 'malware', broken: false }] }, life: { complaints: [{ text: 'lifetime deal is gone', broken: true }] }, fine: { rating: 4.7 }, unrated: { rating: null }, fun: { name: 'Cat pictures', summary: '', category: null } };
  const { kept, dropped } = shortlist([plugin(), plugin({ name: 'Gmail notes', summary: '', slug: 'b', rating: 4.8, complaints: [{ text: 'does not work', broken: true }] }), ...Object.entries(bad).map(([slug, extra]) => plugin({ slug, ...extra }))]);
  assert.deepEqual(kept.map(item => item.slug), [plugin().slug, 'b']); assert.deepEqual(dropped.map(item => item.slug), Object.keys(bad)); assert.ok(dropped.every(item => item.reasons.length)); assert.ok(kept[0].why.includes('recruiting and LinkedIn'));
});

test('a first name is used only when it is surely one', () => {
  for (const [author, name] of [['Zoé Inventée', 'Zoé'], ['sameer fakename', 'Sameer'], ['Priya Sample', 'Priya'], ['KIM SAMPLE', 'Kim'], ['Mohamed', 'Mohamed'], ['Ifeoma Testcase', 'Ifeoma'], ['Jon Madeup (Toolco)', 'Jon'], ['Robin_Testwell', 'Robin'], ['ahmed-sample', 'Ahmed'], ['kim_sample', 'Kim'], ['Robin_Cash', 'Robin'], ['Jean-Pierre Testcase', 'Jean-Pierre']]) assert.equal(firstName(author), name, author);
  for (const author of ['zorbikwocky', 'theinventedring', 'Acme Labs', 'Study Outlaws', 'Madeup AI', 'J.P.', 'JD', 'kim@example.org', 'FakeShark', 'Quick Notes', 'zzvq', 'Web Tools Team', 'The Extension Guy', 'user123', 'sample-person', 'Purple Teapots', 'OR Interactive', '', null]) assert.equal(firstName(author), 'there', String(author));
});

test('the letter is short, honest and offers the Item Manager role', () => {
  const text = orphanMessage(plugin({ complaints: [{ date: '2026-01-01', broken: true, text: 'The export button does not work since the last change to the site and nothing is saved at all when I press it twice' }] }), 'Mohamed');
  assert.match(text, /^Hi Kim,\n\nA recent user of Lead Exporter for LinkedIn wrote: “The export button[\s\S]*The last version is from March 2025\./); assert.match(text, /first, free[\s\S]*Item Manager[\s\S]*listing stays yours[\s\S]*40% of net Pro revenue, in writing[\s\S]*stays free, with no ads and no trackers[\s\S]*will not write again\.\n\nMohamed$/);
  assert.ok(text.split(/\s+/).length < 130, String(text.split(/\s+/).length)); assert.deepEqual(messageProblems(text, plugin()), []); assert.doesNotMatch(text, /runs well|\d years? of experience|I have (done|built)/);
  const sells = plugin({ offersInAppPurchases: true, author: 'zorbikwocky', email: 'zorbikwocky@example.org', detail: 'The export of version 1.2 stops after ten rows.' }); const other = orphanMessage(sells, 'Mohamed'); assert.match(other, /^Hi there,[\s\S]*Only new Pro revenue is shared, 40% of the net to you[\s\S]*stays yours/); assert.doesNotMatch(other, /a paid version/); assert.deepEqual(messageProblems(other, sells), []);
  assert.match(orphanMessage(plugin({ detail: 'Your export breaks on the new search page.' }), 'M'), /Your export breaks on the new search page\./);
  const found = orphanMessage(plugin({ detail: 'The button sends code to a server that no longer answers, so the check cannot work. '.repeat(3).trim() }), 'Mohamed'); assert.ok(found.split(/\s+/).length < 130, String(found.split(/\s+/).length)); assert.deepEqual(messageProblems(found, plugin()), []); assert.match(found, /Item Manager[\s\S]*40% of net Pro revenue/);
  const firefox = orphanMessage(plugin({ shop: 'Firefox' }), 'M'); assert.doesNotMatch(firefox, /Item Manager/); assert.match(firefox, /developer on the add-on page, and you stay the owner/);
  // Without a fault that somebody saw, the letter is refused. It never falls back to the date or the stars.
  const unseen = orphanMessage(plugin(), 'Mohamed'); assert.doesNotMatch(unseen, /last update|stars from/); assert.deepEqual(messageProblems(unseen, plugin()), ['placeholder in square brackets']);
  const long = plugin({ name: 'Extremely Long Name '.repeat(6), offersInAppPurchases: true, wanted: true }); assert.ok(orphanMessage(long, 'Mohamed').split(/\s+/).length < 130);
});

test('every broken rule of a letter is named', () => {
  assert.deepEqual(messageProblems('Hi,\n\n[YOUR NAME] a paid version runs well in today’s Chrome', plugin({ offersInAppPurchases: true })), ['bare greeting', 'placeholder in square brackets', 'no Item Manager offer', 'no 40% share', 'no free fix', 'offers a paid version to one that already sells', 'says "runs well in today"']);
  const good = orphanMessage(plugin({ detail: 'The export of version 1.2 stops after ten rows.' }), 'M'); assert.deepEqual(messageProblems(`${good} I saw that the last update of it was in May. As I read it, it fails.`, plugin()), ['talks about the last update instead of a fault', 'sounds unsure']);
  assert.ok(messageProblems('word '.repeat(151), {}).includes('over 150 words'));
});

test('a tool that a person saw selling already gets no offer of a first paid version', () => {
  const plugin = { shop: 'Chrome', name: 'Sheet Helper', author: 'Anna Schmidt', email: 'anna@example.com', installs: 20_000, updated: '2025-01-02', rating: 3.4, votes: 50, offersInAppPurchases: false };
  assert.equal(flags(plugin).alreadyMonetized, false); assert.equal(flags({ ...plugin, alreadySells: true }).alreadyMonetized, true); assert.match(orphanMessage({ ...plugin, alreadySells: true }, 'Sam'), /what you earn now stays yours/);
});

test('owners that Paddle cannot pay, looks and one-decimal ratings stay off the list', () => {
  for (const email of ['kim@mail.ru', 'kim@yandex.ru', 'kim@yandex.com', 'kim@madeup.ru', 'kim@madeup.by', 'KIM@MADEUP.RU']) assert.equal(payoutBlocked(email), true, email);
  for (const email of ['kim@gmail.com', 'kim@ruby.example', 'kim.ru@example.org', 'kim@mail.ru.example.org', 'yandex@example.org', '', null]) assert.equal(payoutBlocked(email), false, String(email));
  for (const name of ['Salesforce Colored Favicons', 'More Colors for Calendar!', 'AI Social Media Post Generator', 'AliDownloader | Download AliExpress Images']) assert.equal(commodity(plugin({ name })), true, name); assert.equal(commodity(plugin({ name: 'Color Palette Exporter' })), false);
  const reasons = extra => shortlist([plugin(extra)]).dropped[0]?.reasons.join('; ') ?? ''; assert.match(reasons({ email: 'kim@yandex.ru' }), /payments probably do not reach/);
  // The store shows 4.46 as 4.5. Only a user who says that it is broken outweighs a good rating.
  assert.equal(reasons({ rating: 4.44 }), ''); assert.notEqual(reasons({ rating: 4.46 }), ''); assert.equal(reasons({ rating: 4.46, complaints: [{ date: '2026-01-01', broken: true, text: 'It stopped working' }] }), '');
});

test('a first name also comes from an address with a dot, and only when it is a common one', () => {
  for (const [author, email, name] of [['', 'kim.sample@gmail.com', 'Kim'], ['balvin.sample', '', 'Balvin'], ['zorbikwocky', 'abel.sample@gmail.com', 'Abel'], ['Robin Testwell', 'kim.sample@gmail.com', 'Robin'], ['', 'extensions.sample@gmail.com', 'there'], ['', 'zorbik.sample@gmail.com', 'there'], ['', 'kimsample@gmail.com', 'there'], ['', '', 'there']]) assert.equal(firstName(author, email), name, `${author} ${email}`);
});
