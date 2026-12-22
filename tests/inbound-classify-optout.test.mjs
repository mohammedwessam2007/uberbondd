import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyInboundEvent, ownWords } from '../src/inbound-classify.mjs';

const reply = (body, extra = {}) => classifyInboundEvent({ headers: { subject: 'Re: quick question', 'in-reply-to': '<abc@example.test>', ...extra }, body });

test('plain-language opt-outs from a person are caught without a List-Unsubscribe header', () => {
  for (const body of [
    'Not interested, please remove me from your list',
    'Please take me off your list.',
    'Stop emailing us.',
    "Don't contact me again",
    'No more emails please',
    'STOP',
    'unsubscribe',
    'Please opt me out',
    'من فضلك أزلني من القائمة',
    'غير مهتم، شكراً',
    'لا ترسل لي رسائل مرة أخرى'
  ]) {
    assert.deepEqual(reply(body), { category: 'unsubscribe', confidence: 'high' }, body);
  }
});

test('the quoted footer of our own email never turns a real reply into an opt-out', () => {
  const quotedArrow = 'Sounds useful, send it over.\n\n> Reply STOP or unsubscribe to opt out.\n> 123 Example St';
  assert.equal(reply(quotedArrow).category, 'reply');
  const quotedOn = 'Yes please send the report.\n\nOn Mon, Dec 1, 2026 at 10:00 AM Nadia <n@example.test> wrote:\nTo unsubscribe, reply STOP.';
  assert.equal(reply(quotedOn).category, 'reply');
  const quotedOutlook = 'Interested. What does it cost?\n-----Original Message-----\nFrom: Nadia\nunsubscribe here';
  assert.equal(reply(quotedOutlook).category, 'reply');
});

test('ordinary uses of "stop" and "remove" are not opt-outs', () => {
  assert.equal(reply('Can you stop by on Tuesday?').category, 'reply');
  assert.equal(reply('We want to stop losing leads, tell me more').category, 'reply');
  assert.equal(reply('Please remove the old phone number from our site').category, 'reply');
});

test('bounces, complaints and out-of-office keep their earlier precedence', () => {
  assert.equal(classifyInboundEvent({ headers: { from: 'MAILER-DAEMON@x.test', subject: 'Undelivered Mail' }, body: 'remove me' }).category, 'bounce');
  assert.equal(classifyInboundEvent({ headers: { subject: 'This is spam' }, body: 'stop emailing' }).category, 'complaint');
  assert.equal(classifyInboundEvent({ headers: { subject: 'Out of office' }, body: 'I am away until Monday.' }).category, 'out-of-office');
});

test('ownWords strips quoted history', () => {
  assert.equal(ownWords('hello\n> quoted line').trim(), 'hello');
  assert.equal(ownWords('top\nOn Tue, X wrote:\nold').trim(), 'top');
});
