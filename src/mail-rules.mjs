// May you write to a company that never asked for it? The answer depends on the
// country of the company, so the engine asks before it shows a message.
//
// This is a reading guide and no legal advice. European rows follow the dated
// comparison at https://dotsland.com/en/b2b-cold-email-map-europe/ (read on
// 26 December 2026), which names the law of each country. They were not
// checked against the laws themselves.
const OPEN = 'You may write once to a general address such as info@. Say who you are and where you found them, and stop when they ask.';
const CLOSED = 'Companies there must agree before you email them. Do not send this by email.';
export const MAIL_RULES = Object.freeze({
  ...Object.fromEntries(['FRA', 'IRL', 'GBR', 'FIN', 'EST', 'HRV', 'SVN', 'HUN', 'SWE'].map(code => [code, { state: 'open', text: OPEN }])),
  BEL: { state: 'check', text: 'Only to a general address such as info@, never to a person. Confirm when someone asks you to stop.' }, NOR: { state: 'check', text: 'Only to a general address such as post@, never to a person.' },
  PRT: { state: 'check', text: 'First look if the company is on the national list of companies that want no advertising. The consumer office (Direção-Geral do Consumidor) keeps it.' },
  ...Object.fromEntries(['AUT', 'CZE', 'DNK', 'DEU', 'GRC', 'ITA', 'LVA', 'LIE', 'MLT', 'NLD', 'POL', 'ROU', 'SVK', 'ESP', 'CHE'].map(code => [code, { state: 'closed', text: CLOSED }])),
  USA: { state: 'address', text: 'Allowed when the message is honest, shows your postal address and lets them say stop.' }, CAN: { state: 'closed', text: 'Canada asks for consent. Some published addresses are an exception, which nobody has checked here.' }
});
const UNKNOWN = Object.freeze({ state: 'unknown', text: 'I do not know the rule of this country. Look it up before you write.' });
/** European countries where a first message can be allowed. */
export const WRITABLE = Object.freeze(Object.entries(MAIL_RULES).filter(([code, rule]) => ['open', 'check'].includes(rule.state) && code !== 'GBR').map(([code]) => code));
export const mailRule = (country, config = {}) => {
  const rule = Object.hasOwn(MAIL_RULES, country ?? '') ? MAIL_RULES[country] : UNKNOWN;
  if (rule.state === 'address' && !config.postalAddress) return { state: 'closed', text: 'American rules want your postal address in the message. Write it as postalAddress in config.json first.' };
  return rule;
};
/** The end that every first message needs. */
export const politeEnd = (body, config) => `${body}${config.postalAddress ? `\n${config.postalAddress}` : ''}\n\nIf you do not want to hear from me again, tell me and I will stop.`;
