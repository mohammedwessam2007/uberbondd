#!/usr/bin/env node
// Built from UberBond by scripts/build-phone-engine.mjs. Do not edit. Source f4c473fb7a176d2379befc2e9f74eb93

// packages/leak-auditor/index.mjs
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

// src/discovery.mjs
var DISCOVERY_CATEGORIES = Object.freeze({
  clinic: [
    { key: "amenity", values: ["clinic"] },
    { key: "healthcare", values: ["clinic"] }
  ],
  dentist: [
    { key: "amenity", values: ["dentist"] },
    { key: "healthcare", values: ["dentist"] }
  ],
  medical: [
    { key: "healthcare", values: ["doctor", "clinic", "dentist", "physiotherapist", "psychotherapist"] },
    { key: "amenity", values: ["doctors", "clinic", "dentist"] }
  ],
  pharmacy: [{ key: "amenity", values: ["pharmacy"] }],
  veterinary: [{ key: "amenity", values: ["veterinary"] }],
  hospital: [
    { key: "amenity", values: ["hospital"] },
    { key: "healthcare", values: ["hospital"] }
  ],
  hotel: [{ key: "tourism", values: ["hotel", "motel", "guest_house", "hostel"] }],
  restaurant: [{ key: "amenity", values: ["restaurant", "cafe"] }],
  gym: [{ key: "leisure", values: ["fitness_centre", "sports_centre"] }],
  beauty: [{ key: "shop", values: ["beauty", "hairdresser", "cosmetics"] }],
  lawyer: [{ key: "office", values: ["lawyer"] }],
  accountant: [{ key: "office", values: ["accountant", "tax_advisor"] }],
  real_estate: [{ key: "office", values: ["estate_agent"] }],
  trades: [{ key: "craft", values: ["plumber", "hvac", "roofer", "electrician"] }]
});

// src/inquiry-path-coherence.mjs
import crypto from "node:crypto";

// src/effect-ledgers.mjs
var CANONICAL_EFFECT_KEYS = Object.freeze([
  "providerCalls",
  "messages",
  "purchases",
  "deployments",
  "credentialChanges",
  "dnsChanges",
  "productionMutations",
  "spendCents"
]);
var ZERO_CANONICAL_EFFECTS = Object.freeze({
  providerCalls: 0,
  messages: 0,
  purchases: 0,
  deployments: 0,
  credentialChanges: 0,
  dnsChanges: 0,
  productionMutations: 0,
  spendCents: 0
});
var ZERO_EXTERNAL_EFFECTS = ZERO_CANONICAL_EFFECTS;
var CONSEQUENCE_EFFECT_KEYS = Object.freeze([
  "customerMessages",
  "providerCalls",
  "spendCents",
  "deployments",
  "dnsChanges",
  "credentialChanges",
  "paymentMutations",
  "productionMutations"
]);
var ZERO_CONSEQUENCE_EFFECTS = Object.freeze({
  customerMessages: 0,
  providerCalls: 0,
  spendCents: 0,
  deployments: 0,
  dnsChanges: 0,
  credentialChanges: 0,
  paymentMutations: 0,
  productionMutations: 0
});
var ZERO_BUSINESS_EFFECTS = Object.freeze({
  messages: 0,
  purchases: 0,
  deployments: 0,
  credentialChanges: 0,
  dnsChanges: 0,
  productionMutations: 0,
  businessSpendCents: 0
});
var EFFECT_LEDGER_FIELDS = Object.freeze({
  externalEffectLedger: ZERO_EXTERNAL_EFFECTS,
  externalEffects: ZERO_EXTERNAL_EFFECTS,
  businessEffectLedger: ZERO_BUSINESS_EFFECTS
});
var EFFECT_OBSERVATION = Object.freeze({
  NOT_OBSERVED: "NOT_OBSERVED",
  UNKNOWN: "UNKNOWN"
});
var EFFECT_STATES = Object.freeze({
  ZERO_EFFECT: "ZERO_EFFECT",
  EFFECT_OCCURRED: "EFFECT_OCCURRED",
  EFFECT_UNKNOWN: "EFFECT_UNKNOWN",
  EFFECT_NOT_OBSERVED: "EFFECT_NOT_OBSERVED"
});

// src/inquiry-path-coherence.mjs
var INQUIRY_PATH_COHERENCE_VERSION = "uberbond.inquiry-path-coherence-1.0.0";
var FINDING_CLASSES = Object.freeze(["CONTRADICTION", "MALFORMATION", "ABSENCE", "OBSERVATION"]);
var CALL_TRACKING_FINGERPRINTS = Object.freeze([
  ["CallRail", /cdn\.callrail\.com|callrail\.com\/.*swap|swap\.js\b/i],
  ["CallTrackingMetrics", /tctm\.co|calltrackingmetrics/i],
  ["WhatConverts", /whatconverts/i],
  ["Invoca", /invoca(?:cdn)?\.(?:com|net)|solutions\.invocacdn/i],
  ["Marchex", /marchex/i],
  ["Avanser", /avanser/i],
  ["Google forwarding number", /_googWcmGet|phone_conversion_number/i],
  ["DialogTech/Infinity", /dialogtech|infinity-tracking|infinitycdn/i]
]);
var BOOKING_AND_LEAD_FINGERPRINTS = Object.freeze([
  ["ServiceTitan", /servicetitan/i],
  ["Housecall Pro", /housecallpro/i],
  ["Jobber", /getjobber|jobber\.com|clienthub/i],
  ["Workiz", /workiz/i],
  ["FieldEdge", /fieldedge/i],
  ["Service Fusion", /servicefusion/i],
  ["Calendly", /calendly\.com/i],
  ["Acuity", /acuityscheduling/i],
  ["GoHighLevel/LeadConnector", /leadconnectorhq|msgsndr\.com|gohighlevel/i],
  ["Podium", /podium\.com|podium-widget/i],
  ["Birdeye", /birdeye/i],
  ["Hatch", /usehatchapp|hatchapp/i],
  ["HubSpot Forms", /hsforms|js\.hs-scripts|hubspot\.com\/forms/i],
  ["Jotform", /jotform/i],
  ["Typeform", /typeform\.com/i],
  ["Gravity Forms", /gform_wrapper|gravityforms/i],
  ["WPForms", /wpforms/i],
  ["Contact Form 7", /wpcf7/i]
]);
var NON_BUSINESS_NUMBER_RX = /\bfax\b|licens|regulat|\bboard\b|commission|department of|\bp\.?\s?o\.? box\b|\.gov\b|attorney general|consumer protection/i;
var SHELL_TITLE_RX = /one moment|just a moment|attention required|checking your browser|access denied|verify you are human|please wait/i;
var CAPTCHA_RX = /g-recaptcha|recaptcha\/api|hcaptcha|cf-turnstile|challenges\.cloudflare\.com\/turnstile/i;
var ALWAYS_OPEN_RX = /\b24\s*\/\s*7\b|\b24\s*hours?\s+a\s+day\b|\bopen\s+24\b|\bavailable\s+24\b|\bround[-\s]the[-\s]clock\b|\b24-hour\s+emergency\b/i;
var NANP_RX = /(?<![\d\w])(?:\+?1[\s.\-]?)?\(?([2-9]\d{2})\)?[\s.\-]?([2-9]\d{2})[\s.\-]([0-9]{4})(?!\d)/g;
var sha256 = (value) => crypto.createHash("sha256").update(value).digest("hex");
var clip = (value, max = 220) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
var clone = (value) => structuredClone(value);
var NAMED_ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "-", mdash: "-", hellip: "...", rsquo: "'", lsquo: "'", rdquo: '"', ldquo: '"', middot: "\xB7", bull: "\u2022", copy: "\xA9", reg: "\xAE", trade: "\u2122" };
function decodeEntities(value) {
  return String(value ?? "").replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, body) => {
    if (body[0] === "#") {
      const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code < 1114112 ? String.fromCodePoint(code) : whole;
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? whole;
  });
}
function parseAttributes(source) {
  const attributes = {};
  for (const match of String(source ?? "").matchAll(/([^\s=\/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
    attributes[match[1].toLowerCase()] = decodeEntities(match[2] ?? match[3] ?? match[4] ?? "");
  }
  return attributes;
}
function stripInvisible(html) {
  return String(html ?? "").replace(/<!--[\s\S]*?-->/g, " ").replace(/<(script|style|noscript|svg|template|iframe)\b[\s\S]*?<\/\1\s*>/gi, " ");
}
function visibleText(html) {
  return clip(decodeEntities(stripInvisible(html).replace(/<[^>]+>/g, " ")), 2e6);
}
function dialsAnyway(raw) {
  const text = String(raw ?? "").trim();
  if (/^[2-9]11$|^988$/.test(text)) return true;
  const plain = text.replace(/[^\da-z]/gi, "").replace(/^1(?=\d{3})/, "");
  if (/^\d{3}[\da-z]{7}$/i.test(plain) && /[a-z]/i.test(plain) && /^\d{3}\d*[a-z]+\d*$/i.test(plain)) return true;
  return /^8(?:00|33|44|55|66|77|88)[\da-z]{7,9}$/i.test(plain);
}
function normalizeTelHref(href) {
  let raw = String(href ?? "").trim().replace(/^tel:/i, "").replace(/^\/\//, "");
  try {
    raw = decodeURIComponent(raw);
  } catch {
  }
  raw = raw.split(/[;,?]/)[0];
  if (/[a-z]/i.test(raw.replace(/^\+/, ""))) return { ok: false, reason: "LETTERS_IN_TEL_HREF", raw };
  const plus = raw.trim().startsWith("+");
  let digits = raw.replace(/\D/g, "");
  if (plus && !digits.startsWith("1")) return digits.length >= 7 ? { ok: false, reason: "NON_NANP_NOT_ANALYZED", raw } : { ok: false, reason: "TOO_FEW_DIGITS", raw };
  if (digits.length === 11 && digits.startsWith("1")) digits = digits.slice(1);
  if (digits.length !== 10) return { ok: false, reason: digits.length < 10 ? "TOO_FEW_DIGITS" : "TOO_MANY_DIGITS", raw };
  if (!/^[2-9]\d{2}[2-9]\d{6}$/.test(digits)) return { ok: false, reason: "INVALID_NANP_DIGITS", raw };
  return { ok: true, key: digits };
}
function phonesInText(text) {
  const found = [];
  for (const match of String(text ?? "").matchAll(NANP_RX)) {
    const key = `${match[1]}${match[2]}${match[3]}`;
    found.push({ key, display: match[0].trim(), index: match.index, fictional: match[2] === "555" && /^01\d\d$/.test(match[3]) });
  }
  return found;
}
var formatNanp = (key) => /^\d{10}$/.test(key) ? `(${key.slice(0, 3)}) ${key.slice(3, 6)}-${key.slice(6)}` : String(key);
function diagnoseJsonLd(body, error) {
  const position = Number((String(error?.message ?? "").match(/after JSON at position (\d+)/) ?? [])[1]);
  if (!Number.isFinite(position)) return { repair: null, discarded: null };
  let prefix;
  try {
    prefix = JSON.parse(body.slice(0, position));
  } catch {
    return { repair: null, discarded: null };
  }
  const line = body.slice(0, position).split("\n").length;
  const stray = clip(body.slice(position), 40);
  const types = [].concat(prefix?.["@type"] ?? []).map(String);
  return {
    repair: `Delete the stray characters ${JSON.stringify(stray)} after the end of the JSON object (line ${line} of the block).`,
    discarded: { types: types.slice(0, 6), name: clip(prefix?.name, 80) || null, telephone: clip(prefix?.telephone ?? prefix?.contactPoint?.telephone, 40) || null, declaresHours: Boolean(prefix?.openingHours || prefix?.openingHoursSpecification), declaresAddress: Boolean(prefix?.address) }
  };
}
function collectJsonLd(html) {
  const blocks = [];
  for (const match of String(html ?? "").matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    if (!/application\/ld\+json/i.test(parseAttributes(match[1]).type ?? "")) continue;
    try {
      blocks.push({ ok: true, value: JSON.parse(match[2].trim()) });
    } catch (error) {
      blocks.push({ ok: false, error: clip(error.message, 120), excerpt: clip(match[2], 160), ...diagnoseJsonLd(match[2].trim(), error) });
    }
  }
  const entities = [];
  const walk = (node, depth = 0) => {
    if (depth > 12 || node === null || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach((item) => walk(item, depth + 1));
      return;
    }
    if (node.telephone || node.openingHours || node.openingHoursSpecification) entities.push(node);
    for (const value of Object.values(node)) walk(value, depth + 1);
  };
  blocks.filter((block) => block.ok).forEach((block) => walk(block.value));
  return { blocks, entities };
}
var DAY_CODES = ["mo", "tu", "we", "th", "fr", "sa", "su"];
var FULL_DAYS = { monday: "mo", tuesday: "tu", wednesday: "we", thursday: "th", friday: "fr", saturday: "sa", sunday: "su" };
var fullDayCode = (value) => FULL_DAYS[String(value ?? "").toLowerCase().replace(/^https?:\/\/schema\.org\//, "")] ?? null;
var coversWholeDay = (opens, closes) => /^00:00/.test(String(opens ?? "")) && /^(23:59|24:00|00:00)/.test(String(closes ?? ""));
function schemaDeclaresAlwaysOpen(entities) {
  const days = /* @__PURE__ */ new Set();
  let declared = false;
  for (const entity of entities) {
    for (const spec of [].concat(entity.openingHoursSpecification ?? [])) {
      if (!spec || typeof spec !== "object") continue;
      declared = true;
      if (!coversWholeDay(spec.opens, spec.closes)) continue;
      for (const day2 of [].concat(spec.dayOfWeek ?? [])) {
        const code = fullDayCode(day2);
        if (code) days.add(code);
      }
    }
    for (const line of [].concat(entity.openingHours ?? [])) {
      const value = String(line ?? "").trim().toLowerCase();
      if (!value) continue;
      declared = true;
      const [dayPart, timePart] = value.split(/\s+/);
      if (timePart && !coversWholeDay(...timePart.split("-"))) continue;
      const range = dayPart.match(/^([a-z]{2})-([a-z]{2})$/);
      if (range) {
        const from = DAY_CODES.indexOf(range[1]);
        const to = DAY_CODES.indexOf(range[2]);
        if (from >= 0 && to >= from) DAY_CODES.slice(from, to + 1).forEach((day2) => days.add(day2));
      } else dayPart.split(",").map((day2) => day2.trim()).filter((day2) => DAY_CODES.includes(day2)).forEach((day2) => days.add(day2));
    }
  }
  if (!declared) return null;
  return DAY_CODES.every((day2) => days.has(day2));
}
function extractForms(html, pageUrl) {
  const forms = [];
  for (const match of String(html ?? "").matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form\s*>/gi)) {
    const attributes = parseAttributes(match[1]);
    const body = match[2];
    const fields = [...body.matchAll(/<(input|select|textarea)\b([^>]*)>/gi)].map((field) => ({ tag: field[1].toLowerCase(), ...parseAttributes(field[2]) })).filter((field) => !["hidden", "submit", "button", "image", "reset"].includes(String(field.type ?? "").toLowerCase()));
    let actionUrl = null;
    let actionHost = null;
    const rawAction = String(attributes.action ?? "").trim();
    if (rawAction && !/^(javascript:|#)/i.test(rawAction)) {
      try {
        const resolved = new URL(rawAction, pageUrl);
        actionUrl = resolved.href;
        actionHost = resolved.hostname.toLowerCase();
      } catch {
        actionUrl = rawAction;
      }
    }
    forms.push({
      method: String(attributes.method ?? "get").toLowerCase(),
      actionUrl,
      actionHost,
      visibleFieldCount: fields.length,
      requiredFieldCount: fields.filter((field) => "required" in field || field["aria-required"] === "true").length,
      hasCaptcha: CAPTCHA_RX.test(body),
      looksLikeSearch: fields.length <= 1 && fields.every((field) => /search|^s$|^q$/i.test(`${field.name ?? ""} ${field.type ?? ""}`))
    });
  }
  return forms;
}
function extractInquirySurface({ url, html, fetchedAt = null, status = null } = {}) {
  const source = String(html ?? "");
  const sourceSha256 = sha256(source);
  const telLinks = [];
  const mailtoLinks = [];
  const markup = source.replace(/<!--[\s\S]*?-->/g, " ").replace(/<(script|style|template)\b[\s\S]*?<\/\1\s*>/gi, " ");
  for (const match of markup.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi)) {
    const attributes = parseAttributes(match[1]);
    const href = String(attributes.href ?? "").trim();
    const anchorText = clip(visibleText(match[2]) || attributes["aria-label"] || attributes.title || "", 160);
    if (!anchorText && !/<\w/.test(match[2])) continue;
    if (/\{\{|\$\{|<|\[|%5B|'/i.test(href)) continue;
    if (/^tel:/i.test(href)) telLinks.push({ href: clip(href, 120), anchorText, normalized: normalizeTelHref(href), textPhones: phonesInText(anchorText).map((phone) => phone.key) });
    else if (/^mailto:/i.test(href)) mailtoLinks.push({ href: clip(href, 160), anchorText });
  }
  const text = visibleText(source);
  const visiblePhones = phonesInText(text).map((phone) => {
    const before = text.slice(Math.max(0, phone.index - 80), phone.index);
    return { ...phone, role: NON_BUSINESS_NUMBER_RX.test(before) ? "REGULATORY_OR_FAX" : "BUSINESS", excerpt: clip(text.slice(Math.max(0, phone.index - 60), phone.index + phone.display.length + 60), 180) };
  });
  const { blocks, entities } = collectJsonLd(source);
  const schemaPhones = entities.flatMap((entity) => [].concat(entity.telephone ?? []).map((value) => ({ raw: clip(value, 60), normalized: normalizeTelHref(String(value)), entityType: clip([].concat(entity["@type"] ?? "Thing").join("/"), 60), entityName: clip(entity.name, 80) })));
  const alwaysOpenMatch = text.match(ALWAYS_OPEN_RX);
  const technical = [
    ...[...source.matchAll(/\b(?:src|href|action|class|data-[a-z-]+)\s*=\s*["']([^"']*)["']/gi)].map((match) => match[1]),
    ...[...source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi)].map((match) => match[1])
  ].join("\n");
  const fingerprint = (list) => list.filter(([, rx]) => rx.test(technical)).map(([name]) => name);
  const title = clip(decodeEntities((source.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i) ?? [])[1] ?? ""), 160);
  const forms = extractForms(source, url);
  const empty = text.length < 200 && !telLinks.length && !forms.length && !blocks.length && !visiblePhones.length;
  const observability = SHELL_TITLE_RX.test(title) ? "BOT_CHALLENGE_OR_INTERSTITIAL" : empty && /location(?:\.href)?\s*=|http-equiv=["']?refresh/i.test(source) ? "REDIRECT_STUB" : empty ? "NO_STATIC_CONTENT" : "STATIC_HTML_READABLE";
  return {
    url: String(url ?? ""),
    fetchedAt,
    status,
    sourceSha256,
    byteLength: Buffer.byteLength(source),
    title,
    observability,
    telLinks,
    mailtoLinks,
    visiblePhones,
    schema: { blockCount: blocks.length, invalidBlocks: blocks.filter((block) => !block.ok), phones: schemaPhones, alwaysOpen: schemaDeclaresAlwaysOpen(entities) },
    alwaysOpenClaim: alwaysOpenMatch ? clip(text.slice(Math.max(0, alwaysOpenMatch.index - 60), alwaysOpenMatch.index + alwaysOpenMatch[0].length + 60), 180) : null,
    forms,
    callTracking: fingerprint(CALL_TRACKING_FINGERPRINTS),
    leadStack: fingerprint(BOOKING_AND_LEAD_FINGERPRINTS)
  };
}
function finding({ code, findingClass, severity, confidence, title, why, disproof, evidence, runtimeCaveat = null }) {
  const assertable = findingClass !== "OBSERVATION" && confidence >= 0.85 && !runtimeCaveat;
  return {
    code,
    class: findingClass,
    severity,
    confidence: Number(confidence.toFixed(2)),
    title,
    why,
    thirtySecondDisproof: disproof,
    evidence: evidence.slice(0, 6),
    runtimeCaveat,
    firstTouchUse: assertable ? "MAY_STATE_AS_OBSERVED_FACT" : "ASK_DONT_ASSERT"
  };
}
function nearMissTypo(a, b) {
  if (!/^\d{10}$/.test(a) || !/^\d{10}$/.test(b) || a === b) return null;
  const diff = [...a].map((digit, index) => digit !== b[index] ? index : -1).filter((index) => index >= 0);
  if (diff.length === 1) return "one digit different";
  if (diff.length === 2 && diff[1] === diff[0] + 1 && a[diff[0]] === b[diff[1]] && a[diff[1]] === b[diff[0]]) return "two adjacent digits swapped";
  return null;
}
function analyzeInquiryCoherence({ pages = [], hostResolution = {}, runtimeWitness = {}, business = null } = {}) {
  const fetched = pages.filter((page) => page && page.sourceSha256 && (page.status === null || page.status >= 200 && page.status < 300));
  const usable = fetched.filter((page) => (page.observability ?? "STATIC_HTML_READABLE") === "STATIC_HTML_READABLE");
  const unobservable = fetched.filter((page) => !usable.includes(page)).map((page) => ({ url: page.url, observability: page.observability, sourceSha256: page.sourceSha256 }));
  const findings = [];
  const callTracking = [...new Set(usable.flatMap((page) => page.callTracking))];
  const swapCaveat = callTracking.length ? `CLIENT_SIDE_NUMBER_SWAP_POSSIBLE: ${callTracking.join(", ")} script detected; numbers may be rewritten in the browser after load.` : null;
  const ev = (page, excerpt) => ({ url: page.url, excerpt: clip(excerpt, 220), sourceSha256: page.sourceSha256 });
  const mismatches = usable.flatMap((page) => page.telLinks.filter((link2) => link2.normalized.ok && link2.textPhones.length && !link2.textPhones.includes(link2.normalized.key)).map((link2) => ({ page, link: link2 })));
  const mismatchKeys = /* @__PURE__ */ new Map();
  for (const item of mismatches) {
    const key = `${item.link.textPhones[0]}>${item.link.normalized.key}`;
    if (!mismatchKeys.has(key)) mismatchKeys.set(key, []);
    mismatchKeys.get(key).push(item);
  }
  const resolvedAtRuntime = [];
  const ownListed = /* @__PURE__ */ new Set([
    ...usable.flatMap((page) => page.visiblePhones.filter((phone) => !phone.fictional && phone.role !== "REGULATORY_OR_FAX").map((phone) => phone.key)),
    ...usable.flatMap((page) => page.schema.phones.filter((phone) => phone.normalized.ok).map((phone) => phone.normalized.key)),
    ...usable.flatMap((page) => page.telLinks.filter((link2) => link2.normalized.ok && link2.textPhones.includes(link2.normalized.key)).map((link2) => link2.normalized.key))
  ]);
  for (const items of mismatchKeys.values()) {
    const { link: link2 } = items[0];
    const label = link2.textPhones[0];
    const target = link2.normalized.key;
    const witnessed = items.map(({ page }) => runtimeWitness[page.url]).filter((entry) => Array.isArray(entry?.telLinks));
    const persists = witnessed.some((entry) => entry.telLinks.some((item) => item.normalized?.ok && item.normalized.key === target && item.textPhones?.includes(label)));
    if (witnessed.length && !persists) {
      resolvedAtRuntime.push({ label: formatNanp(label), target: formatNanp(target), pages: items.map(({ page }) => page.url) });
      continue;
    }
    const typo = nearMissTypo(label, target);
    const dialsOwnListedNumber = ownListed.has(target);
    const caveat = dialsOwnListedNumber ? null : persists || typo ? null : swapCaveat;
    if (dialsOwnListedNumber) {
      findings.push(finding({
        code: "TEL_LABEL_DIALS_DIFFERENT_NUMBER",
        findingClass: "OBSERVATION",
        severity: 2,
        confidence: 0.9,
        title: `A call button labelled ${formatNanp(label)} dials ${formatNanp(target)}, which the site also lists as its own number`,
        why: "The caller still reaches a line the business publishes, so this is probably deliberate routing (for example a location label sent to central dispatch). Worth confirming the printed number is answered too; not a defect to assert.",
        disproof: `Confirm ${formatNanp(target)} is the line the business wants these calls on; if so, nothing is wrong.`,
        evidence: items.map(({ page, link: item }) => ev(page, `<a href="${item.href}"> ${item.anchorText}`))
      }));
      findings.at(-1).witnesses = persists ? ["STATIC_HTML", "RUNTIME_MOBILE_BROWSER"] : ["STATIC_HTML"];
      continue;
    }
    findings.push(finding({
      code: "TEL_LABEL_DIALS_DIFFERENT_NUMBER",
      findingClass: "CONTRADICTION",
      severity: 5,
      confidence: caveat ? 0.6 : persists ? 0.98 : typo ? 0.92 : 0.97,
      title: `A call button labelled ${formatNanp(label)} dials ${formatNanp(target)}${typo ? ` (${typo})` : ""}`,
      why: `A visitor who taps the button reaches a different line than the one printed on it.${typo ? " The two numbers differ by a single keystroke, the signature of a typing error rather than call tracking, which assigns unrelated numbers." : ""} If either line is unmonitored, forwarded late, or belongs to a retired tracking pool, the call is lost before anyone can book it.${persists ? " Confirmed twice: in the HTML the server sent, and again in a phone-sized browser after the page's own scripts ran, as a direct visitor would see it." : ""}`,
      disproof: `On a phone, open ${items[0].page.url} and tap the "${clip(link2.anchorText, 60)}" control. If the dialer shows ${formatNanp(label)}, this finding is wrong.`,
      evidence: items.map(({ page, link: item }) => ev(page, `<a href="${item.href}"> ${item.anchorText}`)),
      runtimeCaveat: caveat
    }));
    findings.at(-1).witnesses = persists ? ["STATIC_HTML", "RUNTIME_MOBILE_BROWSER"] : ["STATIC_HTML"];
  }
  const malformed = usable.flatMap((page) => page.telLinks.filter((link2) => !link2.normalized.ok && link2.normalized.reason !== "NON_NANP_NOT_ANALYZED" && !dialsAnyway(link2.normalized.raw)).map((link2) => ({ page, link: link2 })));
  if (malformed.length) {
    findings.push(finding({
      code: "TEL_LINK_MALFORMED",
      findingClass: "MALFORMATION",
      severity: 5,
      confidence: 0.95,
      title: `${malformed.length} call link${malformed.length === 1 ? "" : "s"} cannot dial a complete North American number`,
      why: "Phones either refuse the link or dial an incomplete number; the visitor sees an error at the moment they decided to call.",
      disproof: `Tap the link on ${malformed[0].page.url} ("${clip(malformed[0].link.anchorText, 50)}"). If a complete 10-digit number appears in the dialer, this finding is wrong.`,
      evidence: malformed.map(({ page, link: link2 }) => ev(page, `${link2.href} [${link2.normalized.reason}] ${link2.anchorText}`))
    }));
  }
  const visibleKeys = /* @__PURE__ */ new Map();
  for (const page of usable) for (const phone of page.visiblePhones) {
    if (phone.fictional || phone.role === "REGULATORY_OR_FAX") continue;
    if (!visibleKeys.has(phone.key)) visibleKeys.set(phone.key, []);
    visibleKeys.get(phone.key).push({ page, phone });
  }
  const telCount = usable.reduce((sum, page) => sum + page.telLinks.length, 0);
  if (visibleKeys.size && telCount === 0) {
    const [firstKey, sightings] = [...visibleKeys.entries()][0];
    findings.push(finding({
      code: "PHONE_SHOWN_BUT_NOT_TAPPABLE",
      findingClass: "ABSENCE",
      severity: 4,
      confidence: 0.9,
      title: `${formatNanp(firstKey)} is printed but no inspected page offers a tap-to-call link`,
      why: "Most home-service emergencies are searched on a phone. A number that cannot be tapped must be memorised or copied, and some visitors call the next result instead.",
      disproof: `On a phone, open ${sightings[0].page.url} and tap the printed number. If the dialer opens, this finding is wrong (some phones auto-detect numbers; a coded tel: link does not depend on that).`,
      evidence: sightings.map(({ page, phone }) => ev(page, phone.excerpt)),
      runtimeCaveat: swapCaveat
    }));
  }
  const telKeys = new Set(usable.flatMap((page) => page.telLinks.filter((link2) => link2.normalized.ok).map((link2) => link2.normalized.key)));
  const humanKeys = /* @__PURE__ */ new Set([...visibleKeys.keys(), ...telKeys]);
  const schemaOnly = usable.flatMap((page) => page.schema.phones.filter((phone) => phone.normalized.ok && !humanKeys.has(phone.normalized.key)).map((phone) => ({ page, phone })));
  if (schemaOnly.length && humanKeys.size) {
    const distinct = [...new Set(schemaOnly.map((item) => item.phone.normalized.key))];
    findings.push(finding({
      code: "MACHINE_READABLE_PHONE_DIVERGES",
      findingClass: "CONTRADICTION",
      severity: 3,
      confidence: swapCaveat ? 0.6 : 0.88,
      title: `Structured data tells search engines and AI assistants ${distinct.map(formatNanp).join(", ")}, which visitors never see on the page`,
      why: "Google, maps, voice assistants and AI answer engines read schema.org markup. A different number there sends machine-referred callers to a line the business may not be watching or measuring.",
      disproof: `Paste ${schemaOnly[0].page.url} into Google's Rich Results Test or Schema Markup Validator; if the telephone shown matches ${[...humanKeys].slice(0, 2).map(formatNanp).join(" or ")}, this finding is wrong.`,
      evidence: schemaOnly.map(({ page, phone }) => ev(page, `JSON-LD ${phone.entityType}${phone.entityName ? ` "${phone.entityName}"` : ""} telephone: ${phone.raw}`)),
      runtimeCaveat: swapCaveat
    }));
  }
  const claimPage = usable.find((page) => page.alwaysOpenClaim);
  const limitedHoursPage = usable.find((page) => page.schema.alwaysOpen === false);
  if (claimPage && limitedHoursPage) {
    const emergencyQualified = /emergenc/i.test(claimPage.alwaysOpenClaim);
    findings.push(finding({
      code: "ALWAYS_OPEN_CLAIM_VS_DECLARED_HOURS",
      findingClass: emergencyQualified ? "OBSERVATION" : "CONTRADICTION",
      severity: emergencyQualified ? 2 : 3,
      confidence: 0.72,
      title: "The page advertises round-the-clock service while its structured data declares limited opening hours",
      why: "Search and AI assistants that read the declared hours may describe the business as closed at night, exactly when emergency callers are deciding whom to call. It can also be intentional (office hours plus an emergency line), so this is a question, not a verdict.",
      disproof: `Check whether a separate always-open emergency service or line is declared to machines on ${limitedHoursPage.url}; if it is, this finding is wrong.`,
      evidence: [ev(claimPage, claimPage.alwaysOpenClaim), ev(limitedHoursPage, "JSON-LD openingHours / openingHoursSpecification does not cover 7 days x 24 hours")]
    }));
  }
  const deadForms = usable.flatMap((page) => page.forms.filter((form) => form.actionHost && hostResolution[form.actionHost] === "NXDOMAIN").map((form) => ({ page, form })));
  if (deadForms.length) {
    findings.push(finding({
      code: "FORM_SUBMITS_TO_NONEXISTENT_HOST",
      findingClass: "MALFORMATION",
      severity: 5,
      confidence: 0.9,
      title: `A form submits to ${deadForms[0].form.actionHost}, a hostname that does not resolve`,
      why: "A browser cannot deliver the submission. Unless a script intercepts it first, the visitor fills the form and the inquiry goes nowhere.",
      disproof: `Ask whoever manages ${deadForms[0].page.url} for the most recent submission received from that form; a submission dated after this observation disproves it.`,
      evidence: deadForms.map(({ page, form }) => ev(page, `<form method="${form.method}" action="${form.actionUrl}"> DNS: NXDOMAIN`))
    }));
  }
  const heavy = usable.flatMap((page) => page.forms.filter((form) => !form.looksLikeSearch && form.requiredFieldCount >= 7).map((form) => ({ page, form })));
  if (heavy.length) {
    findings.push(finding({
      code: "HIGH_FRICTION_INQUIRY_FORM",
      findingClass: "OBSERVATION",
      severity: 2,
      confidence: 0.8,
      title: `An inquiry form requires ${heavy[0].form.requiredFieldCount} fields before submission`,
      why: "Every required field is a chance to abandon. Whether that trade-off is right depends on lead quality, which only the business can see.",
      disproof: "Count the required fields on the live form; if fewer than seven are required, this observation is wrong.",
      evidence: heavy.map(({ page, form }) => ev(page, `${form.visibleFieldCount} visible fields, ${form.requiredFieldCount} required${form.hasCaptcha ? ", CAPTCHA" : ""}`))
    }));
  }
  if (visibleKeys.size >= 3) {
    findings.push(finding({
      code: "MANY_PUBLISHED_NUMBERS",
      findingClass: "OBSERVATION",
      severity: 2,
      confidence: 0.85,
      title: `${visibleKeys.size} different phone numbers are printed across the inspected pages`,
      why: "Separate numbers are often deliberate call tracking. Each one is also a line that must still forward to a staffed phone; retired tracking numbers keep ringing nowhere for years.",
      disproof: "Confirm each listed number currently forwards to a monitored line; if all do, there is nothing to fix.",
      evidence: [...visibleKeys.entries()].map(([key, sightings]) => ev(sightings[0].page, `${formatNanp(key)}: ${sightings[0].phone.excerpt}`))
    }));
  }
  for (const page of usable) for (const block of page.schema.invalidBlocks) {
    findings.push(finding({
      code: "STRUCTURED_DATA_UNPARSEABLE",
      findingClass: "MALFORMATION",
      severity: block.discarded?.telephone || block.discarded?.declaresHours ? 4 : 3,
      confidence: 0.95,
      title: block.discarded?.types?.length ? `The structured data declaring this business as ${block.discarded.types.join(" / ")}${block.discarded.telephone ? ` with phone ${block.discarded.telephone}` : ""} is invalid JSON, so machines discard all of it` : "A structured-data block is invalid JSON, so search engines and AI agents ignore all of it",
      why: `Search engines, maps and AI answer agents that read schema.org markup skip a block that does not parse${block.discarded ? ` \u2014 here that includes the business type${block.discarded.telephone ? ", phone" : ""}${block.discarded.declaresAddress ? ", address" : ""}${block.discarded.declaresHours ? ", opening hours" : ""}` : ""}.${block.repair ? ` Repair: ${block.repair}` : ""}`,
      disproof: `Run ${page.url} through Google's Rich Results Test or the Schema Markup Validator; if no parse error is reported, this finding is wrong.`,
      evidence: [ev(page, `${block.error}: ${block.excerpt}`)]
    }));
  }
  findings.sort((a, b) => b.severity * b.confidence - a.severity * a.confidence);
  const assertable = findings.filter((item) => item.firstTouchUse === "MAY_STATE_AS_OBSERVED_FACT");
  return {
    ok: true,
    policyVersion: INQUIRY_PATH_COHERENCE_VERSION,
    business,
    pagesAnalyzed: usable.length,
    pagesRejected: pages.length - usable.length,
    unobservablePages: unobservable,
    resolvedAtRuntime,
    surface: {
      distinctVisiblePhones: [...visibleKeys.keys()].map(formatNanp),
      distinctTelTargets: [...telKeys].map(formatNanp),
      telLinkCount: telCount,
      formCount: usable.reduce((sum, page) => sum + page.forms.filter((form) => !form.looksLikeSearch).length, 0),
      callTracking,
      leadStack: [...new Set(usable.flatMap((page) => page.leadStack))],
      nonNanpTelLinks: usable.reduce((sum, page) => sum + page.telLinks.filter((link2) => link2.normalized.reason === "NON_NANP_NOT_ANALYZED").length, 0)
    },
    findings,
    verdict: assertable.length ? "ASSERTABLE_DEFECT_OBSERVED" : findings.some((item) => item.class !== "OBSERVATION") ? "QUESTION_WORTH_ASKING" : findings.length ? "OBSERVATIONS_ONLY" : usable.length ? "NO_INCOHERENCE_OBSERVED" : "NOT_OBSERVABLE_FROM_STATIC_HTML",
    truthBoundary: "Server-delivered HTML of the listed pages at the listed time only. Not a test call, not a form submission, not proof of lost revenue, and not an audit of runtime scripts, call routing or staffing.",
    businessEffectAuthority: "NONE",
    externalEffectLedger: clone(ZERO_EXTERNAL_EFFECTS)
  };
}
var CLASS_LABEL = { CONTRADICTION: "Contradiction", MALFORMATION: "Broken", ABSENCE: "Missing", OBSERVATION: "Worth checking" };
function compileCoherenceSnapshot({ analysis, observedAt, preparedFor = null } = {}) {
  if (!analysis?.ok) throw new Error("analysis required");
  const name = analysis.business?.name ?? analysis.business?.website ?? "the inspected website";
  const lines = [
    `# Inquiry Path Coherence Snapshot \u2014 ${name}`,
    "",
    `Observed ${observedAt ?? "at an unrecorded time"} \xB7 ${analysis.pagesAnalyzed} public page${analysis.pagesAnalyzed === 1 ? "" : "s"} \xB7 read-only${preparedFor ? ` \xB7 prepared for ${preparedFor}` : ""}`,
    "",
    "This checks whether the website tells callers, search engines and AI assistants the same thing about how to reach the business. Every item below includes the exact text it was read from and a 30-second way to prove it wrong.",
    "",
    `**Result:** ${{ ASSERTABLE_DEFECT_OBSERVED: "At least one verifiable break in the inquiry path was observed.", QUESTION_WORTH_ASKING: "Nothing provably broken, but at least one inconsistency is worth a question.", OBSERVATIONS_ONLY: "No breaks observed; a few items worth confirming.", NO_INCOHERENCE_OBSERVED: "No incoherence observed on the inspected pages.", NOT_OBSERVABLE_FROM_STATIC_HTML: "Not observable: no inspected page returned readable HTML (error status, redirect stub, bot challenge or empty shell), so nothing can be claimed either way." }[analysis.verdict]}`,
    "",
    `Phones printed: ${analysis.surface.distinctVisiblePhones.join(", ") || "none"} \xB7 Tap-to-call targets: ${analysis.surface.distinctTelTargets.join(", ") || "none"} \xB7 Inquiry forms: ${analysis.surface.formCount}${analysis.surface.leadStack.length ? ` \xB7 Lead tools seen: ${analysis.surface.leadStack.join(", ")}` : ""}${analysis.surface.callTracking.length ? ` \xB7 Call tracking seen: ${analysis.surface.callTracking.join(", ")}` : ""}`,
    ""
  ];
  analysis.findings.forEach((item, index) => {
    lines.push(`## ${index + 1}. ${CLASS_LABEL[item.class]}: ${item.title}`, "", item.why, "", `**Prove it wrong in 30 seconds:** ${item.thirtySecondDisproof}`, "");
    if (item.runtimeCaveat) lines.push(`_Caveat: ${item.runtimeCaveat}_`, "");
    lines.push("Evidence:", ...item.evidence.map((entry) => `- ${entry.url} \u2014 \u201C${entry.excerpt}\u201D (page sha256 ${entry.sourceSha256.slice(0, 12)}\u2026)`), "");
  });
  if (!analysis.findings.length && analysis.pagesAnalyzed) lines.push("No findings. That is a real result, not a missing one.", "");
  if (analysis.unobservablePages?.length) lines.push(`Not inspected (${analysis.unobservablePages.map((page) => `${page.url}: ${page.observability}`).join("; ")}).`, "");
  lines.push("---", "", `Limits: ${analysis.truthBoundary}`, "", `Engine: ${analysis.policyVersion}`);
  return lines.join("\n");
}

// src/inquiry-findings.mjs
import crypto2 from "node:crypto";

// src/charge-reservations.mjs
var RESERVATION_GUARANTEES = Object.freeze(["NONE", "ATOMIC_SINGLE_PROCESS", "ATOMIC_CROSS_RUN"]);
var SETTLED_STATES = Object.freeze(["CONFIRMED", "REFUSED", "UNKNOWN"]);
var CHARGE_RESERVATION_TABLE = "verified_finding_charge_reservations";
var CHARGE_RESERVATION_DDL = `CREATE TABLE IF NOT EXISTS ${CHARGE_RESERVATION_TABLE} (
  idempotency_key text PRIMARY KEY,
  run_id text NOT NULL,
  state text NOT NULL CHECK (state IN ('PENDING', 'CONFIRMED', 'UNKNOWN')),
  reserved_at timestamptz NOT NULL DEFAULT now(),
  settled_at timestamptz
)`;

// src/self-verifying-findings.mjs
var VERIFICATION_OUTCOMES = Object.freeze(["REPRODUCED", "NOT_REPRODUCED", "UNOBSERVABLE"]);

// src/inquiry-findings.mjs
function claimKeyOf(finding2) {
  const digits = String(finding2.title ?? "").match(/\(\d{3}\) \d{3}-\d{4}/g) ?? [];
  switch (finding2.code) {
    case "TEL_LABEL_DIALS_DIFFERENT_NUMBER":
      return `tel:${digits.slice(0, 2).join(">")}`;
    case "MACHINE_READABLE_PHONE_DIVERGES":
      return `schema-phone:${digits.join(",")}`;
    case "STRUCTURED_DATA_UNPARSEABLE":
      return `jsonld:${finding2.evidence?.[0]?.url ?? ""}:${String(finding2.title ?? "").replace(/^.*declaring this business as /, "").replace(/ is invalid JSON.*$/, "")}`;
    case "FORM_SUBMITS_TO_NONEXISTENT_HOST":
      return `form-host:${(String(finding2.title).match(/to (\S+), a hostname/) ?? [])[1] ?? ""}`;
    case "TEL_LINK_MALFORMED":
      return `tel-malformed:${finding2.evidence.map((entry) => entry.excerpt.split(" ")[0]).sort().join("|")}`;
    default:
      return `${finding2.code}:${crypto2.createHash("sha256").update(String(finding2.title)).digest("hex").slice(0, 16)}`;
  }
}

// src/inquiry-path-probe.mjs
import dns3 from "node:dns/promises";

// src/security.mjs
import dns from "node:dns/promises";
import net from "node:net";
var PRIVATE_V4 = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4]
];
function v4ToInt(ip) {
  return ip.split(".").reduce((n, x) => (n << 8) + Number(x) >>> 0, 0);
}
function inCidr(ip, base, bits) {
  const mask = bits === 0 ? 0 : 4294967295 << 32 - bits >>> 0;
  return (v4ToInt(ip) & mask) === (v4ToInt(base) & mask);
}
function isPrivateIp(ip) {
  if (net.isIPv4(ip)) return PRIVATE_V4.some(([base, bits]) => inCidr(ip, base, bits));
  if (net.isIPv6(ip)) {
    const x = ip.toLowerCase();
    return x.includes(".") || x.startsWith("::ffff:") || x === "::1" || x === "::" || x.startsWith("fc") || x.startsWith("fd") || x.startsWith("fe8") || x.startsWith("fe9") || x.startsWith("fea") || x.startsWith("feb") || x.startsWith("2001:db8");
  }
  return true;
}
var HAS_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;
async function assertPublicUrl(input, { allowLocal = false } = {}) {
  const raw = String(input);
  let url;
  try {
    url = new URL(HAS_SCHEME.test(raw) ? raw : `https://${raw}`);
  } catch {
    throw new Error("Invalid website URL");
  }
  if (!["http:", "https:"].includes(url.protocol)) throw new Error("Only HTTP and HTTPS URLs are allowed");
  if (url.username || url.password) throw new Error("URLs with embedded credentials are not allowed");
  const host = url.hostname.toLowerCase();
  if (!host) throw new Error("Website hostname is missing");
  if (allowLocal && ["localhost", "127.0.0.1", "::1"].includes(host)) return url;
  if (host === "localhost" || host.endsWith(".local")) throw new Error("Local addresses are blocked");
  if (net.isIP(host) && isPrivateIp(host)) throw new Error("Private and reserved IP addresses are blocked");
  let lookupTimer;
  const records = await Promise.race([
    dns.lookup(host, { all: true, verbatim: true }),
    new Promise((_, reject) => {
      lookupTimer = setTimeout(() => reject(new Error("Hostname lookup timed out")), 5e3);
    })
  ]).finally(() => clearTimeout(lookupTimer));
  if (!records.length) throw new Error("Hostname did not resolve");
  if (records.some((r) => isPrivateIp(r.address))) throw new Error("Hostname resolves to a private or reserved IP");
  return url;
}

// src/inquiry-probe-budget.mjs
function boundedSignal(parent, milliseconds) {
  if (!Number.isFinite(milliseconds) || milliseconds < 1) throw Error("A positive finite deadline is required");
  return parent ? AbortSignal.any([parent, AbortSignal.timeout(milliseconds)]) : AbortSignal.timeout(milliseconds);
}
function abortable(promise, signal) {
  if (!signal) return Promise.resolve(promise);
  if (signal.aborted) return Promise.reject(signal.reason ?? Error("ABORTED"));
  return new Promise((resolve, reject) => {
    const abort = () => {
      signal.removeEventListener("abort", abort);
      reject(signal.reason ?? Error("ABORTED"));
    };
    signal.addEventListener("abort", abort, { once: true });
    Promise.resolve(promise).then((value) => {
      signal.removeEventListener("abort", abort);
      resolve(value);
    }, (error) => {
      signal.removeEventListener("abort", abort);
      reject(error);
    });
  });
}
function unobservableProbe(website, reason, elapsedMs = 0) {
  return {
    ok: false,
    website,
    observedAt: (/* @__PURE__ */ new Date()).toISOString(),
    pages: [],
    refusals: [{ url: website, reason }],
    analysis: { verdict: "NOT_OBSERVABLE_FROM_STATIC_HTML", findings: [], questions: [] },
    readOnlyLedger: { httpGetRequests: 0, robotsRequests: 0, dnsLookups: 0, formSubmissions: 0, messages: 0, spendCents: 0 },
    runtimeMetrics: { wallClockMs: elapsedMs, pagesFetched: 0, witnessUsed: false, peakRssBytes: process.memoryUsage().rss, outcome: reason }
  };
}

// src/inquiry-public-http.mjs
import http from "node:http";
import https from "node:https";
import dns2 from "node:dns/promises";
var LIMIT = 2e6;
async function fetchPublicPinned(input, { method = "GET", signal, headers = {} } = {}) {
  if (method !== "GET") throw Error("ONLY_READ_ONLY_GET_SUPPORTED");
  const url = await abortable(assertPublicUrl(input), signal);
  const records = await abortable(dns2.lookup(url.hostname, { all: true, verbatim: true }), signal);
  if (!records.length || records.some((record) => isPrivateIp(record.address))) throw Error("NON_PUBLIC_DNS_RESPONSE");
  const pinned = records[0];
  return abortable(new Promise((resolve, reject) => {
    const request = (url.protocol === "https:" ? https : http).request(url, {
      method: "GET",
      headers: { "User-Agent": "UberBondInquiryPathProbe/1.0 (read-only)", Accept: "text/html,*/*;q=0.8", ...Object.fromEntries(Object.entries(headers).filter(([name]) => /^(?:user-agent|accept)$/i.test(name))) },
      lookup: (_hostname, options, callback) => options?.all ? callback(null, [pinned]) : callback(null, pinned.address, pinned.family),
      rejectUnauthorized: true,
      timeout: 2e4,
      agent: false
    }, (response) => {
      let received = false;
      resolve({
        status: response.statusCode,
        headers: { get: (name) => response.headers[String(name).toLowerCase()] ?? null },
        body: { cancel: async () => {
          response.destroy();
        } },
        text: async () => {
          if (received) throw Error("RESPONSE_ALREADY_CONSUMED");
          received = true;
          const chunks = [];
          let bytes = 0;
          try {
            for await (const chunk of response) {
              if (signal?.aborted) throw Error("HTTP_DEADLINE_EXCEEDED");
              bytes += chunk.length;
              if (bytes > LIMIT) throw Error("RESPONSE_BODY_TOO_LARGE");
              chunks.push(chunk);
            }
          } finally {
            response.destroy();
          }
          return Buffer.concat(chunks).toString("utf8");
        }
      });
    });
    request.once("error", reject);
    request.once("timeout", () => request.destroy(Error("HTTP_DEADLINE_EXCEEDED")));
    if (signal) {
      if (signal.aborted) request.destroy(signal.reason);
      else signal.addEventListener("abort", () => request.destroy(Error("HTTP_DEADLINE_EXCEEDED")), { once: true });
    }
    request.end();
  }), signal);
}

// src/inquiry-path-probe.mjs
var INQUIRY_PATH_PROBE_VERSION = "uberbond.inquiry-path-probe-1.0.0";
var PROBE_USER_AGENT = "Mozilla/5.0 (compatible; UberBondInquiryPathProbe/1.0; read-only; no form submission)";
var INQUIRY_LINK_RX = /contact|book|schedul|appointment|quote|estimate|request|call|emergency|service-area|locations?\b|get-started|free-/i;
var MAX_BYTES = 2e6;
function robotsDisallows(robotsText, path2) {
  const rules = [];
  let applies = false;
  let sawRule = false;
  for (const rawLine of String(robotsText ?? "").split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    const match = line.match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!match) continue;
    const field = match[1].toLowerCase();
    if (field === "user-agent") {
      if (sawRule) {
        applies = false;
        sawRule = false;
      }
      if (match[2].trim() === "*" || /uberbond/i.test(match[2])) applies = true;
    } else if (field === "disallow" || field === "allow") {
      sawRule = true;
      if (applies && match[2].trim()) rules.push({ allow: field === "allow", prefix: match[2].trim() });
    }
  }
  const matches = (prefix) => new RegExp(`^${prefix.replace(/[.+?^{}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\?\$$/, "$")}`).test(path2);
  const matching = rules.filter((rule) => matches(rule.prefix));
  if (!matching.length) return false;
  const longest = matching.sort((a, b) => b.prefix.length - a.prefix.length || Number(b.allow) - Number(a.allow))[0];
  return !longest.allow;
}
async function readCapped(response, signal) {
  if (!response.body?.getReader) {
    const text = await abortable(response.text(), signal);
    if (Buffer.byteLength(text) > MAX_BYTES) throw new ProbeRefusal("RESPONSE_BODY_TOO_LARGE");
    return text;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let bytes = 0;
  try {
    for (; ; ) {
      const { done, value } = await abortable(reader.read(), signal);
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_BYTES) {
        void reader.cancel().catch(() => {
        });
        throw new ProbeRefusal("RESPONSE_BODY_TOO_LARGE");
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
    }
  }
  return Buffer.concat(chunks).toString("utf8");
}
function inquiryLinks(html, baseUrl, limit) {
  const origin = new URL(baseUrl).origin;
  const seen = /* @__PURE__ */ new Set();
  const ranked = [];
  for (const match of String(html ?? "").matchAll(/<a\b[^>]*href\s*=\s*["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a\s*>/gi)) {
    let url;
    try {
      url = new URL(match[1], baseUrl);
    } catch {
      continue;
    }
    if (url.origin !== origin || !/^https?:$/.test(url.protocol)) continue;
    url.hash = "";
    url.search = "";
    if (/\.(pdf|jpe?g|png|gif|webp|svg|zip|mp4|docx?)$/i.test(url.pathname) || seen.has(url.href)) continue;
    const label = `${url.pathname} ${match[2].replace(/<[^>]+>/g, " ")}`;
    if (!INQUIRY_LINK_RX.test(label)) continue;
    seen.add(url.href);
    ranked.push({ href: url.href, score: /contact|book|schedul|appointment/i.test(label) ? 2 : 1 });
  }
  return ranked.sort((a, b) => b.score - a.score).slice(0, limit).map((item) => item.href);
}
var MAX_REDIRECTS = 5;
var sameSite = (a, b) => a.hostname.replace(/^www\./, "") === b.hostname.replace(/^www\./, "");
var ProbeRefusal = class extends Error {
  constructor(reason, detail) {
    super(reason);
    this.reason = reason;
    this.detail = detail;
  }
};
async function probeInquiryPath({ website, business = null, maxPages = 5, witnessImpl = null, delayMs = 1200, fetchImpl = fetchPublicPinned, lookupImpl = dns3.lookup, urlGuard = assertPublicUrl, now = () => /* @__PURE__ */ new Date(), sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)), signal = null, onPage = null, maxSiteMs = 9e4, maxRssBytes = 75e7 } = {}) {
  const startTime = Date.now();
  const siteSignal = boundedSignal(signal, maxSiteMs);
  const start = new URL(website);
  let peakRssBytes = process.memoryUsage().rss;
  const checkBudget = () => {
    peakRssBytes = Math.max(peakRssBytes, process.memoryUsage().rss);
    if (siteSignal.aborted) throw new ProbeRefusal("SITE_TIME_BUDGET_EXHAUSTED");
    if (peakRssBytes > maxRssBytes) throw new ProbeRefusal("MEMORY_CEILING_EXCEEDED");
  };
  const failClosed = (reason) => ({ ...unobservableProbe(start.href, reason, Date.now() - startTime), runtimeMetrics: { wallClockMs: Date.now() - startTime, pagesFetched: pages.length, witnessUsed: false, peakRssBytes, outcome: reason }, readOnlyLedger: ledger });
  const ledger = { httpGetRequests: 0, robotsRequests: 0, dnsLookups: 0, formSubmissions: 0, messages: 0, spendCents: 0 };
  const refusals = [];
  let robots = "";
  const get = async (url, counter = "httpGetRequests") => {
    let current = url;
    for (let hop = 0; ; hop += 1) {
      checkBudget();
      try {
        await abortable(urlGuard(current), siteSignal);
      } catch (error) {
        throw new ProbeRefusal("NON_PUBLIC_ADDRESS", String(error?.message ?? error));
      }
      if (counter === "httpGetRequests" && robotsDisallows(robots, new URL(current).pathname)) throw new ProbeRefusal("ROBOTS_DISALLOW", current);
      ledger[counter] += 1;
      const requestSignal = boundedSignal(siteSignal, 2e4);
      const response = await abortable(fetchImpl(current, { method: "GET", redirect: "manual", headers: { "User-Agent": PROBE_USER_AGENT, Accept: "text/html,application/xhtml+xml" }, signal: requestSignal }), requestSignal);
      const location2 = response.status >= 300 && response.status < 400 ? response.headers?.get?.("location") : null;
      if (!location2) return { status: response.status, finalUrl: current, body: await readCapped(response, requestSignal) };
      await response.body?.cancel?.();
      if (hop >= MAX_REDIRECTS) throw new ProbeRefusal("TOO_MANY_REDIRECTS", current);
      const next = new URL(location2, current);
      if (!sameSite(next, start)) throw new ProbeRefusal("REDIRECTED_OFF_SITE", next.href);
      current = next.href;
    }
  };
  try {
    const response = await get(`${start.origin}/robots.txt`, "robotsRequests");
    if (response.status >= 200 && response.status < 300) robots = response.body;
    else if (response.status === 429 || response.status >= 500) throw new ProbeRefusal("ROBOTS_UNAVAILABLE", String(response.status));
  } catch (error) {
    refusals.push({ url: `${start.origin}/robots.txt`, reason: error instanceof ProbeRefusal ? error.reason : "ROBOTS_UNAVAILABLE", detail: error?.detail ?? String(error?.cause?.code ?? error?.name ?? "error") });
    robots = "User-agent: *\nDisallow: /";
  }
  const pages = [];
  const queue = [start.href];
  const visited = /* @__PURE__ */ new Set();
  while (queue.length && pages.length < maxPages) {
    const url = queue.shift();
    if (visited.has(url)) continue;
    visited.add(url);
    if (robotsDisallows(robots, new URL(url).pathname)) {
      refusals.push({ url, reason: "ROBOTS_DISALLOW" });
      continue;
    }
    if (pages.length) {
      try {
        await abortable(sleep(delayMs), siteSignal);
      } catch {
        return failClosed("SITE_TIME_BUDGET_EXHAUSTED");
      }
    }
    try {
      checkBudget();
      const fetched = await get(url);
      if (fetched.status === 429 || fetched.status === 503) {
        refusals.push({ url, reason: "SITE_RATE_LIMITED_OR_UNAVAILABLE", detail: String(fetched.status) });
        break;
      }
      const surface = extractInquirySurface({ url: fetched.finalUrl, html: fetched.body, fetchedAt: now().toISOString(), status: fetched.status });
      pages.push(surface);
      onPage?.({ url: fetched.finalUrl, html: fetched.body });
      if (pages.length === 1) {
        for (const link2 of inquiryLinks(fetched.body, fetched.finalUrl, maxPages)) if (!visited.has(link2)) queue.push(link2);
      }
    } catch (error) {
      if (error instanceof ProbeRefusal) refusals.push({ url, reason: error.reason, detail: error.detail });
      else refusals.push({ url, reason: "FETCH_FAILED", detail: String(error?.cause?.code ?? error?.name ?? "error") });
    }
  }
  if (siteSignal.aborted) return failClosed("SITE_TIME_BUDGET_EXHAUSTED");
  if (peakRssBytes > maxRssBytes) return failClosed("MEMORY_CEILING_EXCEEDED");
  const hostResolution = {};
  for (const host of new Set(pages.flatMap((page) => page.forms.map((form) => form.actionHost)).filter(Boolean))) {
    ledger.dnsLookups += 1;
    try {
      await abortable(lookupImpl(host), boundedSignal(siteSignal, 5e3));
      hostResolution[host] = "RESOLVED";
    } catch (error) {
      hostResolution[host] = error?.code === "ENOTFOUND" ? "NXDOMAIN" : "ERROR";
    }
  }
  const observedAt = now().toISOString();
  let analysis = analyzeInquiryCoherence({ pages, hostResolution, business: business ?? { website: start.href } });
  let runtime = null;
  const contested = [...new Set(analysis.findings.filter((item) => item.code === "TEL_LABEL_DIALS_DIFFERENT_NUMBER").flatMap((item) => item.evidence.map((entry) => entry.url)))];
  if (witnessImpl && contested.length) {
    try {
      runtime = await abortable(witnessImpl({ urls: contested, signal: siteSignal }), siteSignal);
    } catch {
      return failClosed("BROWSER_WITNESS_UNOBSERVABLE");
    }
    analysis = analyzeInquiryCoherence({ pages, hostResolution, runtimeWitness: runtime.witness, business: business ?? { website: start.href } });
  }
  if (siteSignal.aborted) return failClosed("SITE_TIME_BUDGET_EXHAUSTED");
  return {
    ok: true,
    probeVersion: INQUIRY_PATH_PROBE_VERSION,
    observedAt,
    website: start.href,
    pages: pages.map(({ url, status, fetchedAt, sourceSha256, byteLength, title }) => ({ url, status, fetchedAt, sourceSha256, byteLength, title })),
    refusals,
    hostResolution,
    analysis,
    snapshotMarkdown: compileCoherenceSnapshot({ analysis, observedAt }),
    readOnlyLedger: ledger,
    runtimeWitness: runtime ? { version: runtime.version, pages: Object.keys(runtime.witness), ledger: runtime.ledger } : null,
    businessEffectAuthority: "NONE",
    runtimeMetrics: { wallClockMs: Date.now() - startTime, pagesFetched: pages.length, witnessUsed: Boolean(runtime), peakRssBytes: Math.max(peakRssBytes, process.memoryUsage().rss), outcome: "COMPLETED" }
  };
}

// src/site-fixes.mjs
var attribute = (tag, name) => {
  const match = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return match ? match[1] ?? match[2] ?? match[3] : null;
};
var has = (tag, name) => new RegExp(`\\s${name}(?=[\\s=>/])`, "i").test(tag);
var escapeRx = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
var FIX_TITLES = Object.freeze({
  NO_DMARC: "no DMARC record, so other people can send email in this name more easily",
  NO_SPF: "no SPF record, so mail services cannot see which servers may send its email",
  TWO_SPF: "more than one SPF record, which mail services treat as an error",
  FIELD_WITHOUT_NAME: "a form field without a name for screen readers",
  IMAGE_WITHOUT_TEXT: "images without a text for screen readers",
  PAGE_WITHOUT_LANGUAGE: "a page that does not say its language",
  ZOOM_BLOCKED: "a page that stops visitors from zooming in"
});
function pageFixes(html) {
  const code = String(html ?? "").replace(/<!--[\s\S]*?-->/g, "").replace(/<(script|style|template|noscript)\b[\s\S]*?<\/\1\s*>/gi, "");
  const fixes = [];
  const page = code.match(/<html\b[^>]*>/i)?.[0];
  if (page && !attribute(page, "lang")?.trim() && !attribute(page, "xml:lang")?.trim()) fixes.push({ code: "PAGE_WITHOUT_LANGUAGE", count: 1, fix: 'Write the language in the first tag, for example: <html lang="en">' });
  const images = [...code.matchAll(/<img\b[^>]*>/gi)].map((match) => match[0]).filter((tag) => !has(tag, "alt") && !has(tag, "aria-label") && !has(tag, "aria-labelledby") && !has(tag, "title") && !/\s(?:role\s*=\s*["']?(?:presentation|none)|aria-hidden\s*=\s*["']?true)/i.test(tag) && !/\s(?:width|height)\s*=\s*["']?[01]["'\s>]/i.test(tag));
  if (images.length) fixes.push({ code: "IMAGE_WITHOUT_TEXT", count: images.length, fix: 'Add alt="what the picture shows" to each image. For decoration use alt="".' });
  const wrapped = [...code.matchAll(/<label\b[^>]*>([\s\S]*?)<\/label\s*>/gi)].map((match) => match[1]).join("\n");
  const fields = [...code.matchAll(/<(?:input|select|textarea)\b[^>]*>/gi)].map((match) => match[0]).filter((tag) => {
    if (/^<input/i.test(tag) && /^(hidden|submit|button|reset|image)$/i.test(attribute(tag, "type") ?? "")) return false;
    if (["aria-label", "aria-labelledby", "title", "placeholder"].some((name) => attribute(tag, name)?.trim())) return false;
    if (/\s(?:aria-hidden\s*=\s*["']?true|hidden(?=[\s>])|tabindex\s*=\s*["']?-1)|display\s*:\s*none/i.test(tag)) return false;
    const id = attribute(tag, "id");
    return !(id && new RegExp(`<label\\b[^>]*\\sfor\\s*=\\s*["']?${escapeRx(id)}["'\\s>]`, "i").test(code)) && !wrapped.includes(tag);
  });
  if (fields.length) fixes.push({ code: "FIELD_WITHOUT_NAME", count: fields.length, fix: 'Give each field a label, for example: <label for="email">Email</label> <input id="email" type="email">' });
  const view = [...code.matchAll(/<meta\b[^>]*>/gi)].map((match) => match[0]).find((tag) => /^viewport$/i.test(attribute(tag, "name") ?? ""));
  const content = view ? attribute(view, "content") ?? "" : "";
  const largest = Number(content.match(/maximum-scale\s*=\s*([\d.]+)/i)?.[1] ?? 10);
  if (/user-scalable\s*=\s*(no|0)\b/i.test(content) || largest < 2) fixes.push({ code: "ZOOM_BLOCKED", count: 1, fix: '<meta name="viewport" content="width=device-width, initial-scale=1">' });
  return fixes;
}
async function publicDns(name, type, fetchImpl = fetch) {
  const response = await fetchImpl(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`, { headers: { accept: "application/dns-json" }, signal: AbortSignal.timeout(1e4) });
  if (!response.ok) throw new Error(`DNS answered ${response.status}`);
  const answer = await response.json();
  if (![0, 3].includes(answer.Status)) throw new Error(`DNS status ${answer.Status}`);
  const number = { TXT: 16, MX: 15 }[type];
  return (answer.Answer ?? []).filter((item) => item.type === number).map((item) => type === "TXT" ? String(item.data).replace(/^"|"$/g, "").replace(/"\s+"/g, "") : String(item.data));
}
var MAIL_SERVICE = [[/google(mail)?\.com\.?$/i, "Google", "include:_spf.google.com"], [/protection\.outlook\.com\.?$/i, "Microsoft", "include:spf.protection.outlook.com"], [/zoho\.(com|eu)\.?$/i, "Zoho", "include:zoho.com"]];
async function mailFixes(host, dns4 = publicDns) {
  try {
    const servers = (await dns4(host, "MX")).filter((item) => !/^\d+\s+\.$/.test(item));
    if (!servers.length) return [];
    const parent = host.split(".").slice(1).join(".");
    const [texts, own, above] = await Promise.all([dns4(host, "TXT"), dns4(`_dmarc.${host}`, "TXT"), parent.includes(".") ? dns4(`_dmarc.${parent}`, "TXT") : []]);
    const fixes = [];
    const spf = texts.filter((text) => /^v=spf1(\s|$)/i.test(text));
    if (![...own, ...above].some((text) => /^v=DMARC1\s*;/i.test(text))) fixes.push({ code: "NO_DMARC", count: 1, fix: `Add a TXT record. Name: _dmarc.${host}  Value: v=DMARC1; p=none  (this only watches; make it stricter later)` });
    if (spf.length > 1) fixes.push({ code: "TWO_SPF", count: spf.length, fix: `Join the ${spf.length} SPF records into one and delete the others.` });
    if (!spf.length) {
      const service = MAIL_SERVICE.find(([pattern]) => servers.some((server) => pattern.test(server)));
      fixes.push({ code: "NO_SPF", count: 1, fix: service ? `Its mail runs on ${service[1]}. Starting value for a TXT record on ${host}: v=spf1 ${service[2]} ~all  Add every other service that sends mail for it before you save.` : `Add a TXT record on ${host} that starts with v=spf1 and names every service that sends its mail.` });
    }
    return fixes;
  } catch {
    return [];
  }
}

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

// src/contact-paths.mjs
var BOOKING = /(^|\.)(calendly\.com|cal\.com|acuityscheduling\.com|as\.me|setmore\.com|simplybook\.me|youcanbook\.me|appointlet\.com|zcal\.co|savvycal\.com)$/i;
var unique = (list) => [...new Set(list)];
function contactPaths(html, pageUrl) {
  const code = String(html ?? "").replace(/<!--[\s\S]*?-->/g, "");
  const phones = [];
  const emails = [];
  const booking = [];
  const whatsapp = [];
  for (const match of code.matchAll(/<a\b[^>]*?\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)) {
    const href = decodeEntities(match[1] ?? match[2] ?? match[3] ?? "").trim();
    if (/^tel:/i.test(href)) {
      const digits = href.slice(4).replace(/[^\d+]/g, "");
      if (digits) phones.push(digits);
      continue;
    }
    if (/^mailto:/i.test(href)) {
      let address = href.slice(7).split("?")[0].trim().toLowerCase();
      try {
        address = decodeURIComponent(address);
      } catch {
        continue;
      }
      if (/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(address)) emails.push(address);
      continue;
    }
    let url;
    try {
      url = new URL(href, pageUrl);
    } catch {
      continue;
    }
    if (!/^https?:$/.test(url.protocol)) continue;
    if (BOOKING.test(url.hostname) && url.pathname.length > 1) booking.push(url.href);
    if (/^(www\.)?wa\.me$/i.test(url.hostname)) whatsapp.push(url.href);
  }
  const forms = [...code.matchAll(/<form\b[^>]*>([\s\S]*?)<\/form\s*>/gi)].filter((match) => /<textarea|type\s*=\s*["']?(?:email|tel)/i.test(match[1])).length;
  const adTags = [["Meta ads", /connect\.facebook\.net\/[^"']*fbevents\.js|\bfbq\s*\(/i], ["Google Ads", /['"=]AW-\d{6,}/], ["TikTok ads", /analytics\.tiktok\.com|\bttq\.load/i]].filter(([, pattern]) => pattern.test(code)).map(([name]) => name);
  return { phones: unique(phones).sort(), emails: unique(emails).sort(), booking: unique(booking).sort(), whatsapp: unique(whatsapp).sort(), forms, adTags };
}
function joinPaths(all) {
  const together = (key) => unique(all.flatMap((item) => item[key])).sort();
  return { phones: together("phones"), emails: together("emails"), booking: together("booking"), whatsapp: together("whatsapp"), forms: all.reduce((sum, item) => sum + item.forms, 0), adTags: together("adTags") };
}
async function deadPaths(paths, { fetchImpl = fetchPublicPinned } = {}) {
  const dead = [];
  for (const href of paths.whatsapp) {
    const number = new URL(href).pathname.slice(1).replace(/\/$/, "");
    if (/^\+?[\d\s().-]+$/.test(decodeURIComponent(number)) && (/^\+?0/.test(number) || number.replace(/\D/g, "").length < 7)) dead.push({ code: "WHATSAPP_NUMBER_BROKEN", key: href, title: "WhatsApp link with an impossible number", excerpt: href });
  }
  for (const href of paths.booking.slice(0, 3)) {
    try {
      const response = await fetchImpl(href, { redirect: "manual", headers: { "user-agent": "Mozilla/5.0 (compatible; UberBondLinkCheck/1.0; read-only)" }, signal: AbortSignal.timeout(15e3) });
      await response.body?.cancel?.().catch(() => {
      });
      if ([404, 410].includes(response.status)) dead.push({ code: "BOOKING_PAGE_GONE", key: href, title: `The booking page answers ${response.status}`, excerpt: href });
    } catch {
    }
  }
  return dead;
}
function pageFacts(html, limit = 80) {
  const body = String(html ?? "").replace(/<(script|style|noscript|template|svg|nav)\b[\s\S]*?<\/\1\s*>/gi, " ").replace(/<\/(p|div|li|h[1-6]|td|section|article|address)>|<br\s*\/?>/gi, "$&\n");
  return unique(body.split("\n").flatMap((part) => visibleText(part).replace(/\s+/g, " ").trim().split(/(?<=[.!?])\s+(?=[A-Z0-9])/)).map((text) => text.trim()).filter((text) => text.length >= 20 && text.length <= 280 && text.split(" ").length >= 4)).slice(0, limit);
}

// src/buyer-desk.mjs
var DAY_MS2 = 24 * 60 * 60 * 1e3;

// src/proof-pages.mjs
var PROBLEM_FIX = Object.freeze({
  FORM_SUBMITS_TO_NONEXISTENT_HOST: "Point the form to an address that exists. Then send one test message and check that it arrives.",
  STRUCTURED_DATA_UNPARSEABLE: "Correct the broken business details in the page code, then test the page in Google's Rich Results Test.",
  TEL_LINK_MALFORMED: "Write the number in the call button in full, for example tel:+15125550100.",
  BOOKING_PAGE_GONE: "Replace the booking link with the address of your current booking page.",
  WHATSAPP_NUMBER_BROKEN: "Write the full number with the country code and without a zero in front, for example wa.me/15125550100."
});

// src/orphan-radar.mjs
var DAY_MS3 = 24 * 60 * 60 * 1e3;
var BRANDS = ["dnslytics", "yikes", "rtowebsites", "pontet", "gmbh", "inc", "llc", "ltd", "corp"];
var TRADE = ["labs", "studio", "agency", "media", "digital", "solutions", "technologies", "systems", "software", "group", "ventures", "apps", "interactive"];
var FIRST_NAMES = new Set(`aaron abdul abel balvin cristi abdullah abhishek abraham adam aditya adnan adrian adrien ahmad ahmed aidan aiden ajay akash akira alan albert alberto aldo alejandro aleksandar aleksandr aleksander alessandro alex alexander alexandre alexandra alexey alexis alfredo ali alice alicia alina alireza alisha allan allen alok alvaro amal amanda amar amir amit amy ana anand anas anastasia anders andre andrea andreas andrei andres andrew andrey andy angel angela angelo anil anita anja ankit ankur anna anne anthony anton antoine antonio anupam anurag arash arif arjun armando arnaud arnold aron arthur artur artem arun arvind asad ashish ashley ashok asif atsushi aurelien austin axel ayoub bala balazs barbara bart bartek bartosz bas beatriz ben benedikt benjamin bernard bernardo bert bharat bilal bill bjorn blake bo bob bogdan boris brad brandon brayan brent brett brian brice bruce bruno bryan burak byron caio caleb camila carl carlo carlos carmen carol carolina caroline casey catalin catherine cedric cesar chad chaitanya chandan charles charlie chen cheng chetan chiara chirag chloe chris christian christina christine christoph christophe christopher cindy claire claude clay damon dheeraj gojko mladen oswald vahid claudia claudio clement cody colin connor cory craig cristian cristina curtis cyril dae daisuke dale damian damien dan dana daniel daniela danielle danilo dante dariusz darko darren dave david davide dawid dean deepak deepika denis dennis derek dev devin dharmesh dhruv diana diego dima dimitri dinesh dirk divya dmitriy dmitry dominic dominik don donald dong doug douglas duc duy dylan ed eddie eddy edgar eduard eduardo edward edwin ehsan eitan elad elena eli elias elijah elisa elizabeth ella ellen emanuel emil emile emilia emilio emily emma emmanuel emre enrico enrique eric erik erika ernesto esteban ethan eugene eva evan evgeny ezequiel fabian fabien fabio fabrice fady faisal farhan fatih fatima faraz federico felipe felix feng fernando filip filipe fiona flavio florent florian francesco francis francisco franck francois frank franz fred frederic frederik fredrik gabor gabriel gabriele gael ganesh gareth garrett gary gaurav gautam gavin geoff george georgios gerald gerard german gianluca gilles giorgio giovanni giuseppe glen glenn gokhan gordon goran gourav graham grant greg gregor gregory grzegorz guilherme guillaume guillermo gunnar gustav gustavo guy hai hamid hamza hana hank hannah hans hao haris harish harold harry harsh haruki hasan hassan hayden heather hector heiko helen helena hemant henri henrik henry herbert hiroshi hitesh ho hoang holger howard hubert hugo hung hussain hussein huy ian ibrahim igor ilya ifeoma imran ines ingo ioan ion irfan irina isaac isabel isabella isaiah ismael ismail ivan ivana iwan jack jackson jacob jacopo jacques jaime jake jakob jakub jamal james jamie jan jana jane janet jared jarek jari jaroslav jason jasper javad javed javier jay jayesh jean jeff jeffrey jelle jennifer jens jeremy jeroen jerome jerry jesse jessica jesus ji jia jian jiang jiho jim jimmy jin jing jirka jiri joan joanna joao joaquin jochen joe joel joey johan johann johannes john johnny jon jonas jonathan jong joost jordan jordi jorge jose josef joseph josh joshua josip joy juan judith juho jules julia julian julie julien julio jun jung junior junaid jurgen justin jyoti kacper kai kaito kalle kamal kamil karan karel karen karim karl karol karthik kasper kate katherine katie katja kaveh kayla kazuki keith ken kenji kenneth kenny kenta kerem kevin khaled khalid kieran kim kiran kirill klaus koen kohei konrad konstantin koray kris kristian kristof krzysztof kuba kumar kunal kurt kyle kyu laith lamar lars lasse laszlo laura lauren laurent lawrence lazar leah leandro lee lei leif leila lena leo leon leonard leonardo leonid leticia levi li lia liam lidia lili lim lin linda ling lisa liu liviu liz lloyd logan loic lorenz lorenzo lorin lou louis louise lo\xEFc luc luca lucas lucia lucian luciano lucie lucy ludovic luigi luis lukas luke lukasz lutz lydia lynn maciej madison magdalena magnus mahdi mahesh mahmoud maja makoto maksim malik manish manoj manuel marc marcel marcelo marcin marco marcos marcus marek margaret maria mariam marian mariana marie mariia marina mario marius marjan mark marko markus marta martha martin martina marty marvin mary masato massimo mate mateo mateus mateusz matheus mathew mathias mathieu matias matt matteo matthew matthias matti mattia maurice mauricio mauro max maxim maxime maximilian maya mayank mazen md megan mehdi mehmet mei melanie melissa merlin mert meruem micael michael michaela michal michel michele michelle mickael miguel mihai mihail mika mikael mike mikhail miki milan milena miles milos min minh mira mirko miroslav mitchell mohamad mohamed mohammad mohammed mohit moises monica moritz morten mostafa moustafa muhammad murali murat mustafa nabil nadia nadine nam nancy naoki naomi narendra nasir natalia natalie nate nathan nathaniel naveen nazar neal neeraj neil nelson nemanja neo nick nicklas nickolas nico nicola nicolae nicolas nicole niels nihal nik nikhil nikita nikola nikolai nikolaj nikolas nikos nils nima nina nir nisha nitin niv noah noam noel nolan nora norbert norman nuno oana octavian oded ognjen olaf ole oleg oleksandr olga oliver olivia olivier omar omer ondrej onur orhan ori oriol orlando oscar osman oswaldo otto ovidiu owen pablo paco padraig pamela pankaj paola paolo parth pascal pasha pat patricia patrick patrik paul paula paulina paulo pavel pavlo pawel pedro pelle pengfei per peter petr petra petros phil philip philipp philippe phillip phong pierre pierrick pieter pietro ping pinto piotr pooja prakash pranav prasad prashant pratik praveen prem preston priya priyanka quang quentin quinn rachel radek radoslav radu rafael rafal raghav rahul rainer raj rajan rajat rajesh rakesh ralf ralph ram rami ramin ramiro ramon ran randall randy ranjan raphael rashid raul ravi ray raymond rayan reda reece reid reiner rekha remi remy renan renato rene reza ricardo riccardo richard rick ricky rico riku rishabh rishi rita ritesh ritu rob robbie robert roberto robin rocco rodolfo rodrigo roger rohan rohit roi roland rolf roman romain romeo ron ronald ronan ronen roni ronny rory rosa rosario rose ross roy ruben rudolf rui rune rupert rupesh russ russell rustam ruth ruud ryan ryo ryota saad sabrina sachin sacha saeed safwan sagar sahil said sajid sakshi sal salah saleem salim salman salvador sam samantha sameer sami samir samuel samy sandeep sander sandra sandro sanjay santiago santosh sara sarah sasha sascha satish satoshi saul saurabh savvas sayed scott sean seb sebastian sebastien seif selim sen seong serge sergei sergey sergio seth shahid shai shaked shan shane shankar shannon shaul shaun shawn shay sheng shi shin shiva shivam shlomo shoaib shubham shunsuke siddharth sidney siegfried sigurd silas silvia silvio simeon simon simone sina sinan siva sjoerd slava slawomir sneha soham sohail sol solomon sonia sonja sophia sophie soren sota spencer srinivas stacy stan stanislav stefan stefano stelian stella sten stepan stephan stephane stephanie stephen sterling steve steven stian stijn stuart subhash sudhir suhail sujit suman sumit sunil suraj surya susan sushil sven svetlana swapnil swati syed sylvain szymon tadas taha tahir takashi takumi takuya tal talha tamar tamas tamer tan tanguy tanmay tanya tao tariq tarun tatiana tayyab ted teemu tejas teo teodor teresa terry thabo thai thales thanh thang theo theodore theodoros thiago thibault thibaut thien thierry thijs thilo thomas thorsten tiago tianyu tiberiu tien tijmen tillman tim timo timon timothee timothy timur tina ting tino tobias toby todd tom tomas tomasz tommaso tommy tomoya tong toni tony torben torsten toshiki tracy travis tremaine trent trevor tristan tristram troy trung tuan tudor tuomas turgut tushar ty tyler tymon tymoteusz tyson udit ugo ujjwal ulf ulrich umar umberto umut upendra uri uriel usama utkarsh uwe vadim vaibhav valentin valentina valeria valeriy valery vamsi vanessa vani varun vasco vasile vasily vatsal vedant veli venkat vera vered veronica vic vicente victor victoria vidal vignesh vijay vikas vikram viktor vilius ville vimal vinay vince vincent vinicius vinit vinod vipin vipul viral virgil vishal vishnu vito vitor vitaliy vitaly vittorio viv vivek vivian vlad vladimir vladislav vojtech volkan volker wade wael wahid wail walid walter wang warren wassim wayne wei wen wendy wenjie werner wes wesley wessam wiktor wilbert wilfried will willem william willian willy wilson winston wisam wojciech wolfgang won woody wouter wu xavi xavier xi xia xiang xiao xiaoming xin xing xu xuan yaakov yacine yahya yair yakov yan yang yaniv yann yannick yannis yao yaron yaroslav yash yasir yasmin yasser yazan ye yehuda yen yi yifan yigal ying yiannis yitzhak yo yoann yoav yogesh yohan yohann yonatan yong yoni yoon yoram yorick yoshi yosuke yotam youcef youness young yousef youssef yu yuan yudi yue yuhang yuichi yuki yukio yun yung yunus yuri yuriy yury yusuf yuta yuto yuval yves yvonne zach zachary zack zafer zahid zain zak zaki zander zara zbigniew zdenek zeeshan zeynep zhang zhao zheng zhenya zhi zhong zhou zhu zi zia ziad zied zikri zoe zohar zoltan zoran zsolt zuzana zvi`.split(/\s+/));
var NOT_NAMES = /* @__PURE__ */ new Set([...TRADE, ...BRANDS, ..."the a an and for of to by with my our your app apps dev devs developer developers team teams tool tools tech web chrome extension extensions plugin plugins official online free pro best easy quick smart super simple cool new open source code coder project projects club io ai soft ware world hub zone box lab net site shop store data cloud page tab tabs browser google mr mrs dr sir seo crm sales email mail market marketing design designs creative support help info hello contact admin service services company community foundation university school software studio one all go get just not only plus max mini auto fast sheet sheets notion gmail linkedin amazon shopify meet video audio screen link links note notes task tasks time day life work job jobs money".split(" ")]);

// src/chrome-radar.mjs
var SEEDS = Object.freeze(["/category/extensions", ...["productivity/workflow", "productivity/developer", "productivity/communication", "productivity/tools", "productivity/education", "lifestyle/shopping"].map((name) => `/category/extensions/${name}`), ...["ai_assistants", "deep_work_collection", "spring_cleaning", "tabs_control"].map((name) => `/collection/${name}`)]);

// src/phone-browser.mjs
var SCREEN = Object.freeze({ width: 412, height: 832, scale: 1.75 });

// src/land-radar.mjs
var DAY_MS4 = 864e5;
var day = (value) => {
  const text = String(value ?? "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null;
};
var clean = (value, size = 300) => String(value ?? "").replace(/<[^>]*>/g, " ").replace(/[\w.+-]+@[\w.-]+\.\w+|\(?\b\d{3}\)?[ .-]\d{3}[ .-]\d{4}\b/g, "").replace(/\s+/g, " ").trim().slice(0, size);
var open = (host, id, date, days) => ({ url: (now) => `https://${host}/resource/${id}.json?$limit=300&$order=${date}%20DESC&$where=${encodeURIComponent(`${date} > '${new Date(now - days * DAY_MS4).toISOString().slice(0, 10)}'`)}`, rows: (data) => data });
var stateOf = (text) => /refus|denied|disapprov|failed|rejected/i.test(text) ? "refused" : /withdraw|cancel|expired/i.test(text) ? "stopped" : /hearing|agenda|notice sent/i.test(text) ? "hearing" : /approv|passed|adopted|issued/i.test(text) ? "approved" : /published|decision/i.test(text) ? "decided" : "open";
var link = (value) => {
  const url = value?.url ?? value;
  return /^https:\/\//.test(url ?? "") ? url : null;
};
var CITIES = Object.freeze({
  chicago: { name: "Chicago", ...{ url: () => "https://api.chicityclerkelms.chicago.gov/matter?search=zoning%20reclassification&top=100&sort=lastPublicationDate%20desc", rows: (data) => data.data }, read: (row) => /ZONING RECLASS/i.test(row.matterCategory ?? "") ? { id: row.recordNumber, kind: "Rezoning", place: clean((row.title ?? "").match(/ at (.+?)(?: - App\b|$)/)?.[1]), text: clean(row.title), state: stateOf(`${row.subStatus} ${row.status}`), date: day(row.finalActionDate ?? row.introductionDate), link: `https://chicityclerkelms.chicago.gov/Matter/?matterId=${encodeURIComponent(row.matterId)}` } : null },
  austin: { name: "Austin", ...open("data.austintexas.gov", "edir-dcnf", "status_date", 30), read: (row) => row.case_type === "Zoning" ? { id: row.case_number ?? row.permit_number, kind: row.sub_type === "Zoning/Rezoning" ? "Rezoning" : row.sub_type, place: clean(row.site_address), text: clean(row.description_of_work), change: row.existing_zoning && row.proposed_zoning ? `${clean(row.existing_zoning, 40)} to ${clean(row.proposed_zoning, 40)}` : null, state: stateOf(row.detailed_status ?? ""), date: day(row.status_date), link: link(row.link) } : null },
  seattle: { name: "Seattle", ...open("data.seattle.gov", "ht3q-kdvx", "decisiondate", 30), read: (row) => ({ id: row.permitnum, kind: "Land use permit", place: clean(row.originaladdress1), text: clean(row.description), units: row.permitclassmapped === "Non-Residential" && !unitsIn(row.description ?? "") ? 0 : Number(row.housingunitsadded) || 0, cost: Number(row.estprojectcost) || 0, state: stateOf(`${row.statuscurrent}`), date: day(row.decisiondate), link: link(row.link) }) },
  sanfrancisco: { name: "San Francisco", ...open("data.sfgov.org", "qvu5-m3a2", "close_date", 30), read: (row) => ({ id: row.record_id, kind: "Planning project", place: clean(row.project_address), text: clean(row.description), units: Number(row.number_of_units_net) || 0, state: stateOf(`${row.project_decision ?? ""} ${row.record_status}`), date: day(row.close_date), link: link(row.pim_link) }) },
  calgary: { name: "Calgary", ...open("data.calgary.ca", "33vi-ew4s", "applieddate", 60), read: (row) => ({ id: row.permitnum, kind: "Land use change", place: clean(row.address ?? row.locationaddresses), text: clean(row.description), state: stateOf(row.statuscurrent ?? ""), date: day(row.completeddate ?? row.applieddate), link: null }) }
});
var unitsIn = (text) => Math.max(0, ...[...text.matchAll(/(\d[\d,]*)[- ]*(?:new )?(?:residential |dwelling |apartment |housing )*units?\b/gi)].map((match) => Number(match[1].replaceAll(",", ""))).filter((number) => number < 2e4));

// src/market-gaps.mjs
var MONTHS = "january february march april may june july august september october november december".split(" ");

// src/site-watch.mjs
var CONFIRM_AFTER_MS = 60 * 60 * 1e3;
var DAY_MS5 = 24 * 60 * 60 * 1e3;

// src/phone-engine.mjs
var COUNTED_CODES = Object.freeze(["FORM_SUBMITS_TO_NONEXISTENT_HOST", "STRUCTURED_DATA_UNPARSEABLE", "TEL_LINK_MALFORMED", "BOOKING_PAGE_GONE", "WHATSAPP_NUMBER_BROKEN"]);
var RECHECK_AFTER_MS = 60 * 60 * 1e3;
var MIN_LOOK_GAP_MS = 10 * 60 * 1e3;
var REPAIR_PRICE_USD = 250;
var MAP_AGAIN_AFTER_MS = 3 * 60 * 60 * 1e3;
var DAY_MS6 = 24 * 60 * 60 * 1e3;
var AREAS = Object.freeze({
  austin: [30, -98.1, 30.6, -97.4],
  houston: [29.5, -95.9, 30.1, -95],
  phoenix: [33.2, -112.5, 33.8, -111.6],
  denver: [39.5, -105.3, 40, -104.6],
  seattle: [47.3, -122.5, 47.8, -122],
  chicago: [41.6, -88, 42.1, -87.5],
  atlanta: [33.5, -84.7, 34.1, -84],
  tampa: [27.6, -82.9, 28.2, -82.2],
  toronto: [43.5, -79.7, 43.9, -79.1],
  portland: [45.3, -122.9, 45.7, -122.4],
  "san-diego": [32.5, -117.3, 33.1, -116.8],
  minneapolis: [44.7, -93.6, 45.2, -92.9]
});
var DEFAULT_CONFIG = Object.freeze({
  areas: Object.keys(AREAS),
  categories: ["trades", "dentist", "lawyer", "veterinary", "real_estate"],
  sitesPerDay: 40,
  sitesPerRound: 4,
  senderName: "Mohamed",
  mapServer: "https://overpass.private.coffee/api/interpreter",
  websites: true,
  tenders: true,
  films: true,
  plugins: true,
  markets: true,
  land: true,
  landCities: Object.keys(CITIES),
  messagesPerDay: 10,
  postalAddress: "",
  contact: "",
  payLink: "",
  publicAddress: "",
  shareTools: false,
  toolCallsPerDay: 200,
  repairPriceUsd: REPAIR_PRICE_USD,
  ...TENDER_DEFAULTS
});
var PLAIN = {
  FORM_SUBMITS_TO_NONEXISTENT_HOST: ["The contact form points to a web address that does not exist.", "Do not fill in the form. A script on the page can still send it another way, so only the owner can be fully sure: ask when the last message from this form arrived."],
  STRUCTURED_DATA_UNPARSEABLE: ["The business details written for Google are broken code, so Google cannot read them.", "Paste the page address into Google's Rich Results Test. If it shows no error, tap Not real."],
  TEL_LINK_MALFORMED: ["A call button is written wrongly.", "Open the page on your phone and tap the call button. If your dialer opens with the right number, tap Not real. Do not place the call."],
  BOOKING_PAGE_GONE: ["The booking link opens a page that does not exist.", "Open the page and tap the booking link. If you can see free times, tap Not real. Do not book."],
  WHATSAPP_NUMBER_BROKEN: ["The WhatsApp button has a number that cannot work.", "Open the page and tap the WhatsApp button. If the right chat opens, tap Not real. Do not write."]
};
var plainProblem = (code) => PLAIN[code]?.[0] ?? FIX_TITLES[code] ?? "A contact path on the website is broken.";
var hostOf = (url) => new URL(url).hostname.toLowerCase().replace(/^www\./, "");
var PLATFORM = /(^|\.)(wordpress|wix|squarespace|shopify|godaddy|weebly|webflow|google|facebook|instagram|twitter|x|linkedin|youtube|tiktok|yelp|elementor|cloudflare|automattic|duda|hibu|yext|bbb|w3|schema|jotform|calendly|housecallpro|servicetitan|recaptcha|gstatic|apple|bing|microsoft)\.[a-z.]+$/i;
var CREDIT = /\b(?:web\s?sites?|web|sites?|designed|design|built|developed|development|created|crafted|made|managed|marketing|seo|powered)\b[^.<>|]{0,40}\bby\b[\s:–—-]*$/i;
var CREDIT_INSIDE = /^\s*(?:(?:web\s?site|web|site|designed|design|built|developed|created|powered|marketing)\b[^.]{0,40}\bby\b[\s:–—-]*)(.{2,60})$/i;
function builderCredit(html, siteUrl) {
  const site = hostOf(siteUrl);
  const text = String(html ?? "");
  const links = [...text.matchAll(/<a\b[^>]*?href\s*=\s*(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a\s*>/gi)];
  for (const link2 of links.reverse()) {
    let url;
    try {
      url = new URL(decodeEntities(link2[2]).trim(), siteUrl);
    } catch {
      continue;
    }
    if (!/^https?:$/.test(url.protocol)) continue;
    const host = hostOf(url.href);
    if (host === site || host.endsWith(`.${site}`) || PLATFORM.test(host)) continue;
    const image = (link2[3].match(/<img\b[^>]*?\balt\s*=\s*(["'])(.*?)\1/i) ?? [])[2] ?? "";
    const label = (visibleText(link2[3]) || decodeEntities(image)).replace(/\s+/g, " ").trim();
    const before = visibleText(text.slice(Math.max(0, link2.index - 400), link2.index)).replace(/\s+/g, " ").slice(-90);
    const inside = label.match(CREDIT_INSIDE);
    if (!inside && !CREDIT.test(before)) continue;
    return { host, url: `${url.protocol}//${url.hostname}/`, name: (inside ? inside[1] : label).trim().slice(0, 60) || host };
  }
  return null;
}
function verifiedOnly(findings, now = null) {
  return (Array.isArray(findings) ? findings : []).filter((item) => Number.isFinite(item?.checks) && item.checks >= 2 && Number.isFinite(item.firstAt) && Number.isFinite(item.secondAt) && item.secondAt - item.firstAt >= MIN_LOOK_GAP_MS && (now === null || item.secondAt <= now));
}
var countedFindings = (receipt) => (receipt?.analysis?.findings ?? []).filter((finding2) => finding2.firstTouchUse === "MAY_STATE_AS_OBSERVED_FACT" && COUNTED_CODES.includes(finding2.code));
async function look(site, probe, dead) {
  let credit = null;
  let fixes = null;
  const seen = [];
  let facts = [];
  const receipt = await probe({ website: site.url, maxPages: 4, onPage: (page) => {
    credit ??= builderCredit(page.html, page.url);
    fixes ??= pageFixes(page.html);
    seen.push(contactPaths(page.html, page.url));
    facts = [.../* @__PURE__ */ new Set([...facts, ...pageFacts(page.html)])].slice(0, 80);
  } });
  const paths = joinPaths(seen);
  const readable = receipt.ok === true && receipt.pages.some((page) => page.status >= 200 && page.status < 300);
  const findings = countedFindings(receipt).map((finding2) => ({ code: finding2.code, key: claimKeyOf(finding2), title: finding2.title, page: finding2.evidence?.[0]?.url ?? site.url, excerpt: String(finding2.evidence?.[0]?.excerpt ?? "").slice(0, 300) }));
  if (readable) findings.push(...(await dead(paths)).map((item) => ({ ...item, page: site.url })));
  const whole = !(receipt.refusals ?? []).some((item) => ["FETCH_FAILED", "SITE_RATE_LIMITED_OR_UNAVAILABLE"].includes(item.reason));
  return { receipt, credit, fixes: fixes ?? [], paths, facts, findings, readable, whole };
}
async function checkOnce(website, { probe = probeInquiryPath, mail = mailFixes, dead = deadPaths } = {}) {
  const url = new URL(/^https?:\/\//i.test(website) ? website : `https://${website}`);
  const site = { host: hostOf(url.href), url: `${url.origin}/` };
  const { receipt, findings, fixes, paths, readable } = await look(site, probe, dead);
  if (!readable) return { website: site.host, readable: false, reason: receipt.refusals?.[0]?.reason ?? "UNREADABLE" };
  return { website: site.host, readable: true, problems: findings.map((item) => ({ id: `${item.code}|${item.key}`, problem: plainProblem(item.code), seen: item.title, page: item.page, evidence: item.excerpt })), small_problems: [...fixes, ...await mail(site.host)].map((item) => ({ problem: FIX_TITLES[item.code], times: item.count, fix: item.fix })), contact_paths: { phones: paths.phones.length, emails: paths.emails.length, booking_links: paths.booking.length, forms: paths.forms } };
}

// packages/leak-auditor/index.mjs
var cell = (value) => `"${String(value ?? "").replace(/^([=+@-])/, "'$1").replaceAll('"', '""').replace(/\s+/g, " ")}"`;
var stamp = (at) => Number.isFinite(at) ? new Date(at).toISOString() : "";
var save = (file, text) => {
  const temporary = `${file}.${process.pid}.tmp`;
  const handle = fs.openSync(temporary, "w", 384);
  try {
    fs.writeFileSync(handle, text);
    fs.fsyncSync(handle);
  } finally {
    fs.closeSync(handle);
  }
  fs.renameSync(temporary, file);
};
var table = (file, head, rows) => save(file, `${[head, ...rows].map((row) => row.map(cell).join(",")).join("\n")}
`);
var waitingFile = (out) => `${out.replace(/\.csv$/i, "")}-waiting.csv`;
var hostsOf = (list) => [...new Set(fs.readFileSync(list, "utf8").split(/\r?\n/).map((line) => line.split(/[,;\t]/)[0].replace(/^\ufeff?"?|"$/g, "").trim()).filter((line) => /\.[a-z]{2,}/i.test(line)).flatMap((line) => {
  try {
    return [new URL(/^https?:/i.test(line) ? line : `https://${line}`).hostname.replace(/^www\./, "")];
  } catch {
    return [];
  }
}))];
function openState(file, out, now, log) {
  const aside = (path2) => {
    if (fs.existsSync(path2)) fs.renameSync(path2, `${path2}.old-${now}`);
  };
  if (fs.existsSync(file)) {
    try {
      const state = JSON.parse(fs.readFileSync(file, "utf8"));
      if (state?.hosts && typeof state.hosts === "object" && Object.values(state.hosts).every((entry) => Array.isArray(entry?.findings))) return state;
    } catch {
    }
    aside(file);
    log(`The memory file was damaged. I kept it as ${file}.old-${now} and start again.`);
  }
  aside(out);
  return { version: 1, hosts: {} };
}
function write(out, state, now) {
  const all = Object.entries(state.hosts).flatMap(([website, entry]) => entry.findings.map((item) => ({ ...item, website })));
  const verified = verifiedOnly(all, now);
  const sure = new Set(verified);
  table(out, ["website", "problem", "page", "evidence", "checks", "first_look", "second_look"], verified.map((item) => [item.website, item.seen, item.page, item.evidence, item.checks, stamp(item.firstAt), stamp(item.secondAt)]));
  const unread = Object.entries(state.hosts).filter(([, entry]) => entry.unreadable).map(([website, entry]) => [website, `not read: ${entry.unreadable}`, "", "", "", ""]);
  table(waitingFile(out), ["website", "result", "problem", "page", "checks", "first_look"], [...all.filter((item) => !sure.has(item)).map((item) => [item.website, "seen once", item.seen, item.page, item.checks, stamp(item.firstAt)]), ...unread]);
  return { verified: verified.length, waiting: all.length - verified.length, unreadable: unread.length };
}
async function audit({ list, out = "results.csv", jobs = 4, againMinutes = 60, check = checkOnce, now = () => Date.now(), log = () => {
} }) {
  const gap = Math.max(MIN_LOOK_GAP_MS, (Number(againMinutes) || 60) * 6e4);
  const file = `${out}.state.json`;
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  const state = openState(file, out, now(), log);
  const count = { looked: 0, notYet: 0 };
  const due = hostsOf(list).filter((host) => {
    const entry = Object.hasOwn(state.hosts, host) ? state.hosts[host] : null;
    if (!entry || entry.unreadable) return true;
    const open2 = entry.findings.filter((item) => !(item.checks >= 2));
    if (!open2.length) return false;
    const ready = open2.some((item) => !(item.firstAt <= now()) || now() - item.firstAt >= gap);
    if (!ready) count.notYet += 1;
    return ready;
  });
  let next = 0;
  log(`${due.length} websites to look at.`);
  await Promise.all(Array.from({ length: Math.max(1, Math.min(8, Number(jobs) || 4)) }, async () => {
    while (next < due.length) {
      const host = due[next];
      next += 1;
      const result = await check(host).catch((error) => ({ readable: false, reason: String(error?.message ?? error).slice(0, 80) }));
      const at = now();
      count.looked += 1;
      const entry = Object.hasOwn(state.hosts, host) ? state.hosts[host] : { findings: [] };
      state.hosts[host] = entry;
      if (!result.readable) entry.unreadable = String(result.reason ?? "UNREADABLE");
      else {
        delete entry.unreadable;
        const found = new Map((result.problems ?? []).map((item) => [`${item.id ?? `${item.problem}|${item.seen}`}|${item.page}`, item]));
        entry.findings = entry.findings.flatMap((old) => {
          const again = found.delete(old.key);
          if (old.checks >= 2) return [old];
          if (!(old.firstAt <= at)) return again ? [{ ...old, firstAt: at }] : [];
          if (at - old.firstAt < gap) return [old];
          return again ? [{ ...old, checks: 2, secondAt: at }] : [];
        });
        for (const [key, item] of found) {
          entry.findings.push({ key, seen: item.seen, page: item.page, evidence: item.evidence, checks: 1, firstAt: at });
          log(`${host}: ${item.seen} (seen once)`);
        }
      }
      save(file, `${JSON.stringify(state)}
`);
    }
  }));
  save(file, `${JSON.stringify(state)}
`);
  return { ...count, ...write(out, state, now()), againMinutes: gap / 6e4 };
}
if (process.argv[1] && fs.existsSync(process.argv[1]) && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const option = (name, fallback) => {
    const at = args.indexOf(name);
    return at >= 0 ? args[at + 1] : fallback;
  };
  const list = args[0];
  if (!list || !fs.existsSync(list)) {
    console.error("Give me a list: node leak-auditor.mjs sites.csv");
    process.exit(1);
  }
  const out = option("--out", "results.csv");
  const done = await audit({ list, out, jobs: option("--jobs", 4), againMinutes: option("--again", 60), log: (text) => console.log(text) });
  console.log(`${done.verified} problems were seen twice: ${out}
${done.waiting} were seen once: ${waitingFile(out)}`);
  if (done.waiting) console.log(`Run me again in ${done.againMinutes} minutes or later for the second look.`);
  console.log("Open each page yourself before you write to anyone.");
}
export {
  audit,
  waitingFile
};
