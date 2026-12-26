#!/usr/bin/env node
// Built from UberBond by scripts/build-phone-engine.mjs. Do not edit. Source c555263e7876afd1a8bbe4f292f73d19

// packages/outreach/index.mjs
import fs from "node:fs";
import path from "node:path";

// src/mail-rules.mjs
var OPEN = "You may write once to a general address such as info@. Say who you are and where you found them, and stop when they ask.";
var CLOSED = "Companies there must agree before you email them. Do not send this by email.";
var MAIL_RULES = Object.freeze({
  ...Object.fromEntries(["FRA", "IRL", "GBR", "FIN", "EST", "HRV", "SVN", "HUN", "SWE"].map((code) => [code, { state: "open", text: OPEN }])),
  BEL: { state: "check", text: "Only to a general address such as info@, never to a person. Confirm when someone asks you to stop." },
  NOR: { state: "check", text: "Only to a general address such as post@, never to a person." },
  PRT: { state: "check", text: "First look if the company is on the national list of companies that want no advertising. The consumer office (Dire\xE7\xE3o-Geral do Consumidor) keeps it." },
  ...Object.fromEntries(["AUT", "CZE", "DNK", "DEU", "GRC", "ITA", "LVA", "LIE", "MLT", "NLD", "POL", "ROU", "SVK", "ESP", "CHE"].map((code) => [code, { state: "closed", text: CLOSED }])),
  USA: { state: "address", text: "Allowed when the message is honest, shows your postal address and lets them say stop." },
  CAN: { state: "closed", text: "Canada asks for consent. Some published addresses are an exception, which nobody has checked here." }
});
var UNKNOWN = Object.freeze({ state: "unknown", text: "I do not know the rule of this country. Look it up before you write." });
var WRITABLE = Object.freeze(Object.entries(MAIL_RULES).filter(([code, rule]) => ["open", "check"].includes(rule.state) && code !== "GBR").map(([code]) => code));

// src/tender-engine.mjs
var TENDER_DEFAULTS = Object.freeze({
  tenderTypes: ["72413000", "72415000", "72212000", "72230000", "79530000", "79822500", "79340000", "79341000", "80420000", "92111000", "79416000", "72212200"],
  tenderCountries: [],
  openCountriesOnly: true,
  tenderLanguage: "ENG",
  tenderMinDays: 14,
  tendersPerDay: 5,
  renewalFromDays: 45,
  renewalToDays: 270
});
var DAY_MS = 24 * 60 * 60 * 1e3;
var companyKey = (name2) => String(name2).toLowerCase().normalize("NFKD").replace(new RegExp("\\p{M}+", "gu"), "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

// src/message-desk.mjs
var DAY_MS2 = 24 * 60 * 60 * 1e3;
var ANSWERS = Object.freeze({ yes: "Interested", no: "Said no", paid: "Paid", stop: "Never write again" });
var contactKey = (name2) => companyKey(name2);
var sentToday = (engine2, now2) => Object.values(engine2.state.sent).filter((item) => now2 - item.at < DAY_MS2).length;
function whyNot(engine2, name2, now2) {
  const key = contactKey(name2);
  const before = Object.hasOwn(engine2.state.sent, key) ? engine2.state.sent[key] : null;
  if (before?.status === "stop") return "They asked for no more messages.";
  if (before) return `You wrote to them on ${new Date(before.at).toISOString().slice(0, 10)}.`;
  if (sentToday(engine2, now2) >= engine2.config.messagesPerDay) return `Today's ${engine2.config.messagesPerDay} messages are done.`;
  return null;
}
function markSent(engine2, { name: name2, about }, now2) {
  if (!contactKey(name2) || whyNot(engine2, name2, now2)) return false;
  engine2.state.sent[contactKey(name2)] = { name: String(name2).slice(0, 120), about: String(about).slice(0, 20), at: now2, status: "sent" };
  engine2.save();
  return true;
}
function markAnswer(engine2, name2, status, now2) {
  const key = contactKey(name2);
  if (!Object.hasOwn(ANSWERS, status) || !Object.hasOwn(engine2.state.sent, key)) return false;
  Object.assign(engine2.state.sent[key], { status, answeredAt: now2 });
  engine2.save();
  return true;
}
function deskSummary(engine2) {
  const all = Object.values(engine2.state.sent);
  const of = (status) => all.filter((item) => item.status === status).length;
  const rule = (about) => {
    const some = all.filter((item) => item.about === about);
    const good = some.filter((item) => ["yes", "paid"].includes(item.status)).length;
    return some.length >= 20 && good === 0 ? `Stop or change the ${about} message: ${some.length} sent and nobody was interested.` : null;
  };
  return { sent: all.length, yes: of("yes"), no: of("no"), paid: of("paid"), stop: of("stop"), warnings: ["contract", "renewal", "website", "plugin"].map(rule).filter(Boolean), list: all.sort((a, b) => b.at - a.at) };
}
var mailLink = ({ to = "", subject, body }) => `mailto:${encodeURIComponent(to).replace("%40", "@")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.replace(/\n/g, "\r\n"))}`;

// packages/outreach/index.mjs
var [list, action, number] = process.argv.slice(2);
if (!list || !fs.existsSync(list)) {
  console.error("Give me a list: node outreach.mjs targets.json");
  process.exit(1);
}
var folder = path.dirname(path.resolve(list));
var file = path.join(folder, "sent.json");
var name = process.env.SENDER_NAME ?? "";
var engine = { config: { messagesPerDay: 10 }, state: { sent: fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {} }, save() {
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(this.state.sent, null, 1), { mode: 384 });
  fs.renameSync(`${file}.tmp`, file);
} };
var targets = JSON.parse(fs.readFileSync(list, "utf8"));
var now = Date.now();
var who = (item) => `plugin ${item.slug ?? item.name}`;
var esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
if (action) {
  const item = targets[Number(number) - 1];
  if (!item) {
    console.error("No such number.");
    process.exit(1);
  }
  const ok = action === "sent" ? markSent(engine, { name: who(item), about: "plugin" }, now) : ["yes", "no", "paid", "stop"].includes(action) && markAnswer(engine, who(item), action, now);
  console.log(ok ? `Noted: ${item.name}, ${action}. ${sentToday(engine, now)} of 10 today.` : whyNot(engine, who(item), now) ?? "Mark it as sent first.");
  process.exit(ok ? 0 : 1);
}
var open = targets.map((item, index) => ({ item, number: index + 1 })).filter(({ item }) => item.email && item.message && !whyNot(engine, who(item), now)).slice(0, Math.max(0, 10 - sentToday(engine, now)));
var text = (item) => name ? item.message.replaceAll("[YOUR NAME]", name) : item.message;
fs.writeFileSync(path.join(folder, "today.html"), `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Today</title><style>:root{color-scheme:light dark}body{font:17px/1.5 system-ui;max-width:640px;margin:auto;padding:20px}pre{white-space:pre-wrap;border:1px solid #8886;border-radius:10px;padding:12px;font:inherit}a.go{display:block;text-align:center;background:#1d4ed8;color:#fff;border-radius:12px;padding:14px;text-decoration:none;font-weight:600}</style><h1>Today: ${open.length}</h1><p>Read the page of the plugin first. Then open the message, change what is not true for you, and send it.</p>${open.map(({ item, number: at }) => `<h2>${at}. ${esc(item.name)}</h2><p>${Number(item.installs).toLocaleString("en-US")} ${esc(item.unit ?? "websites")}, last update ${esc(item.updated)}. <a href="${/^https:/.test(item.page ?? "") ? esc(item.page) : "#"}">Open the plugin</a></p><pre>${esc(text(item))}</pre><a class="go" href="${esc(mailLink({ to: item.email, subject: `Your plugin ${item.name.slice(0, 60)}`, body: text(item) }))}">Open in my email app</a><p>After sending: <code>node outreach.mjs ${esc(path.basename(list))} sent ${at}</code></p>`).join("")}`);
var sum = deskSummary(engine);
console.log(`${open.length} messages are ready in ${path.join(folder, "today.html")}. Sent so far ${sum.sent}, interested ${sum.yes}.`);
