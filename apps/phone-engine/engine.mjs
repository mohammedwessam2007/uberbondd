#!/usr/bin/env node
// Built from UberBond by scripts/build-phone-engine.mjs. Do not edit. Source 9c835ce6c61ccc983b41e34f9df43ba1

// scripts/phone-engine.mjs
import crypto4 from "node:crypto";
import dns4 from "node:dns/promises";
import fs2 from "node:fs";
import http2 from "node:http";
import os from "node:os";
import path2 from "node:path";
import { spawn } from "node:child_process";

// src/phone-engine.mjs
import crypto3 from "node:crypto";
import fs from "node:fs";
import path from "node:path";

// src/utils.mjs
var normalizeDomain = (input) => {
  const raw = String(input || "").trim().toLowerCase();
  if (!raw) return "";
  try {
    return new URL(raw.startsWith("http") ? raw : `https://${raw}`).hostname.replace(/^www\./, "");
  } catch {
    return raw.replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0];
  }
};
var uniq = (arr) => [...new Set(arr.filter(Boolean))];

// src/overpass-throttle.mjs
var RETRYABLE_STATUS = /* @__PURE__ */ new Set([406, 429, 502, 503, 504]);
var gates = /* @__PURE__ */ new Map();
var wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
var boundedInt = (value, fallback, min, max) => {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
};
function retryAfterMs(response) {
  const raw = response?.headers?.get?.("retry-after");
  if (!raw) return null;
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds * 1e3, 12e4);
  const date = Date.parse(raw);
  return Number.isFinite(date) ? Math.max(0, Math.min(date - Date.now(), 12e4)) : null;
}
function gateFor(endpoint) {
  const key = String(endpoint);
  if (!gates.has(key)) gates.set(key, { tail: Promise.resolve(), nextAllowedAt: 0 });
  return gates.get(key);
}
async function serialized(gate, fn) {
  const prior = gate.tail.catch(() => {
  });
  let release;
  gate.tail = new Promise((resolve) => {
    release = resolve;
  });
  await prior;
  try {
    return await fn();
  } finally {
    release();
  }
}
async function fetchOverpassWithPolicy(fetcher, endpoint, requestInit = {}, options = {}) {
  if (typeof fetcher !== "function") throw new Error("overpass-fetcher-required");
  const attempts = boundedInt(options.maxAttempts, 3, 1, 5);
  const timeoutMs = boundedInt(options.timeoutMs, 3e4, 1e3, 12e4);
  const minIntervalMs = boundedInt(options.minIntervalMs, 1e3, 0, 6e4);
  const sleep = options.sleep || wait;
  const now = options.now || (() => Date.now());
  const gate = options.gate || gateFor(endpoint);
  return serialized(gate, async () => {
    const before = Math.max(0, gate.nextAllowedAt - now());
    if (before) await sleep(before);
    let lastError;
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      let response;
      try {
        response = await fetcher(endpoint, { ...requestInit, signal: controller.signal });
      } catch (error) {
        lastError = error?.name === "AbortError" ? new Error(`OpenStreetMap discovery timed out after ${timeoutMs}ms`) : error;
        if (attempt >= attempts) throw lastError;
        const delay2 = Math.min(3e4, 5e3 * 2 ** (attempt - 1));
        gate.nextAllowedAt = now() + delay2;
        await sleep(delay2);
        continue;
      } finally {
        clearTimeout(timer);
      }
      gate.nextAllowedAt = now() + minIntervalMs;
      if (response.ok) return response;
      const status = Number(response.status || 0);
      if (!RETRYABLE_STATUS.has(status) || attempt >= attempts) {
        const error = new Error(`OpenStreetMap discovery failed with HTTP ${status}`);
        error.status = status;
        error.retryable = RETRYABLE_STATUS.has(status);
        throw error;
      }
      const advised = retryAfterMs(response);
      const fallback = status === 406 || status === 429 ? 3e4 : Math.min(3e4, 5e3 * 2 ** (attempt - 1));
      const delay = advised ?? fallback;
      gate.nextAllowedAt = now() + delay;
      await sleep(delay);
    }
    throw lastError || new Error("overpass-retries-exhausted");
  });
}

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
var WEBSITE_KEYS = ["contact:website", "website", "url", "contact:url"];
var NAME_KEYS = ["name", "brand", "operator"];
function number(value, label) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) throw new Error(`${label} must be a number`);
  return parsed;
}
function parseBbox(input, maxSpan = 5) {
  const values = Array.isArray(input) ? input : String(input || "").split(",");
  if (values.length !== 4) throw new Error("Bounding box must contain south,west,north,east");
  const [south, west, north, east] = values.map((value, index) => number(String(value).trim(), ["south", "west", "north", "east"][index]));
  if (south < -90 || north > 90 || west < -180 || east > 180) throw new Error("Bounding box coordinates are outside valid latitude/longitude limits");
  if (south >= north || west >= east) throw new Error("Bounding box south/west values must be smaller than north/east values");
  if (north - south > maxSpan || east - west > maxSpan) throw new Error(`Bounding box is too large. Maximum span is ${maxSpan} degrees per side`);
  return [south, west, north, east];
}
function normalizeCategories(input) {
  const raw = Array.isArray(input) ? input : String(input || "").split(",");
  const categories = uniq(raw.map((value) => String(value).trim().toLowerCase()).filter(Boolean));
  if (!categories.length) throw new Error("Choose at least one discovery category");
  const invalid = categories.filter((category) => !DISCOVERY_CATEGORIES[category]);
  if (invalid.length) throw new Error(`Unsupported discovery categories: ${invalid.join(", ")}`);
  return categories;
}
function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function buildOverpassQuery({ bbox, categories, timeoutSeconds = 25, maxSpan = 5 }) {
  const cleanBbox = parseBbox(bbox, maxSpan);
  const cleanCategories = normalizeCategories(categories);
  const selectors = [];
  for (const category of cleanCategories) {
    for (const selector of DISCOVERY_CATEGORIES[category]) {
      const values = selector.values.map(escapeRegex).join("|");
      selectors.push(`nwr["${selector.key}"~"^(${values})$"](${cleanBbox.join(",")});`);
    }
  }
  return `[out:json][timeout:${Math.max(5, Math.min(60, Number(timeoutSeconds) || 25))}];
(
  ${uniq(selectors).join("\n  ")}
);
out center tags;`;
}
function normalizeWebsite(raw) {
  const candidate = String(raw || "").split(/[;,\s]+/).find(Boolean) || "";
  if (!candidate) return "";
  if (/^[a-z][a-z0-9+.-]*:/i.test(candidate) && !/^https?:\/\//i.test(candidate)) return "";
  try {
    const url = new URL(/^https?:\/\//i.test(candidate) ? candidate : `https://${candidate}`);
    if (!["http:", "https:"].includes(url.protocol)) return "";
    if (!url.hostname.includes(".")) return "";
    url.hash = "";
    return url.href;
  } catch {
    return "";
  }
}
function firstTag(tags, keys) {
  for (const key of keys) if (tags?.[key]) return tags[key];
  return "";
}
function categoryFor(tags, requested) {
  for (const category of requested) {
    const matched = DISCOVERY_CATEGORIES[category].some((selector) => selector.values.includes(tags?.[selector.key]));
    if (matched) return category;
  }
  return requested[0] || "";
}
function parseOverpassElements(elements, options = {}) {
  const requested = normalizeCategories(options.categories || ["clinic"]);
  const seen = /* @__PURE__ */ new Set();
  const prospects = [];
  for (const element of Array.isArray(elements) ? elements : []) {
    const tags = element?.tags || {};
    const company = String(firstTag(tags, NAME_KEYS) || "").trim();
    const website = normalizeWebsite(firstTag(tags, WEBSITE_KEYS));
    const domain = normalizeDomain(website);
    if (!company || !website || !domain || seen.has(domain)) continue;
    seen.add(domain);
    const category = categoryFor(tags, requested);
    const lat = element.lat ?? element.center?.lat ?? null;
    const lon = element.lon ?? element.center?.lon ?? null;
    prospects.push({
      company: company.slice(0, 180),
      website,
      niche: category.replaceAll("_", " "),
      country: String(options.country || tags["addr:country"] || "").slice(0, 80),
      city: String(options.city || tags["addr:city"] || tags["addr:town"] || "").slice(0, 80),
      source: "openstreetmap",
      sourceUrl: `https://www.openstreetmap.org/${element.type}/${element.id}`,
      sourceRecordId: `${element.type}/${element.id}`,
      sourceLicense: "\xA9 OpenStreetMap contributors",
      sourceMetadata: {
        osmType: element.type,
        osmId: element.id,
        lat,
        lon,
        category,
        websiteTag: WEBSITE_KEYS.find((key) => tags[key]) || ""
      },
      notes: `Public business record discovered through OpenStreetMap (${element.type}/${element.id}). Website was present in the public OSM record.`
    });
  }
  return prospects;
}
async function discoverBusinesses(config, options = {}, fetcher = fetch) {
  const categories = normalizeCategories(options.categories || config.categories);
  const bbox = parseBbox(options.bbox || config.bbox, config.maxBboxSpan);
  const limit = Math.max(1, Math.min(Number(options.limit || config.dailyCap || 50), Number(config.dailyCap || 50)));
  const query = buildOverpassQuery({ bbox, categories, timeoutSeconds: Math.ceil(config.timeoutMs / 1e3), maxSpan: config.maxBboxSpan });
  const response = await fetchOverpassWithPolicy(fetcher, config.endpoint, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded; charset=UTF-8",
      "accept": "application/json",
      "user-agent": config.userAgent
    },
    body: `data=${encodeURIComponent(query)}`
  }, {
    timeoutMs: config.timeoutMs,
    maxAttempts: config.retryAttempts || 3,
    minIntervalMs: config.minIntervalMs ?? 1e3
  });
  const payload = await response.json();
  const prospects = parseOverpassElements(payload.elements, {
    categories,
    country: options.country || config.country,
    city: options.city || config.city
  });
  return {
    provider: "openstreetmap-overpass",
    attribution: "\xA9 OpenStreetMap contributors",
    query,
    bbox,
    categories,
    rawCount: Array.isArray(payload.elements) ? payload.elements.length : 0,
    prospects: prospects.slice(0, limit)
  };
}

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
      for (const day of [].concat(spec.dayOfWeek ?? [])) {
        const code = fullDayCode(day);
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
        if (from >= 0 && to >= from) DAY_CODES.slice(from, to + 1).forEach((day) => days.add(day));
      } else dayPart.split(",").map((day) => day.trim()).filter((day) => DAY_CODES.includes(day)).forEach((day) => days.add(day));
    }
  }
  if (!declared) return null;
  return DAY_CODES.every((day) => days.has(day));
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
  for (const match of source.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi)) {
    const attributes = parseAttributes(match[1]);
    const href = String(attributes.href ?? "").trim();
    const anchorText = clip(visibleText(match[2]) || attributes["aria-label"] || attributes.title || "", 160);
    if (/^tel:/i.test(href)) telLinks.push({ href: clip(href, 120), anchorText, normalized: normalizeTelHref(href), textPhones: phonesInText(anchorText).map((phone2) => phone2.key) });
    else if (/^mailto:/i.test(href)) mailtoLinks.push({ href: clip(href, 160), anchorText });
  }
  const text = visibleText(source);
  const visiblePhones = phonesInText(text).map((phone2) => {
    const before = text.slice(Math.max(0, phone2.index - 80), phone2.index);
    return { ...phone2, role: NON_BUSINESS_NUMBER_RX.test(before) ? "REGULATORY_OR_FAX" : "BUSINESS", excerpt: clip(text.slice(Math.max(0, phone2.index - 60), phone2.index + phone2.display.length + 60), 180) };
  });
  const { blocks, entities } = collectJsonLd(source);
  const schemaPhones = entities.flatMap((entity) => [].concat(entity.telephone ?? []).map((value) => ({ raw: clip(value, 60), normalized: normalizeTelHref(String(value)), entityType: clip([].concat(entity["@type"] ?? "Thing").join("/"), 60), entityName: clip(entity.name, 80) })));
  const alwaysOpenMatch = text.match(ALWAYS_OPEN_RX);
  const technical = [
    ...[...source.matchAll(/\b(?:src|href|action|class|data-[a-z-]+)\s*=\s*["']([^"']*)["']/gi)].map((match) => match[1]),
    ...[...source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi)].map((match) => match[1])
  ].join("\n");
  const fingerprint = (list2) => list2.filter(([, rx]) => rx.test(technical)).map(([name]) => name);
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
  const mismatches = usable.flatMap((page) => page.telLinks.filter((link) => link.normalized.ok && link.textPhones.length && !link.textPhones.includes(link.normalized.key)).map((link) => ({ page, link })));
  const mismatchKeys = /* @__PURE__ */ new Map();
  for (const item of mismatches) {
    const key = `${item.link.textPhones[0]}>${item.link.normalized.key}`;
    if (!mismatchKeys.has(key)) mismatchKeys.set(key, []);
    mismatchKeys.get(key).push(item);
  }
  const resolvedAtRuntime = [];
  const ownListed = /* @__PURE__ */ new Set([
    ...usable.flatMap((page) => page.visiblePhones.filter((phone2) => !phone2.fictional && phone2.role !== "REGULATORY_OR_FAX").map((phone2) => phone2.key)),
    ...usable.flatMap((page) => page.schema.phones.filter((phone2) => phone2.normalized.ok).map((phone2) => phone2.normalized.key)),
    ...usable.flatMap((page) => page.telLinks.filter((link) => link.normalized.ok && link.textPhones.includes(link.normalized.key)).map((link) => link.normalized.key))
  ]);
  for (const items of mismatchKeys.values()) {
    const { link } = items[0];
    const label = link.textPhones[0];
    const target = link.normalized.key;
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
      disproof: `On a phone, open ${items[0].page.url} and tap the "${clip(link.anchorText, 60)}" control. If the dialer shows ${formatNanp(label)}, this finding is wrong.`,
      evidence: items.map(({ page, link: item }) => ev(page, `<a href="${item.href}"> ${item.anchorText}`)),
      runtimeCaveat: caveat
    }));
    findings.at(-1).witnesses = persists ? ["STATIC_HTML", "RUNTIME_MOBILE_BROWSER"] : ["STATIC_HTML"];
  }
  const malformed = usable.flatMap((page) => page.telLinks.filter((link) => !link.normalized.ok && link.normalized.reason !== "NON_NANP_NOT_ANALYZED").map((link) => ({ page, link })));
  if (malformed.length) {
    findings.push(finding({
      code: "TEL_LINK_MALFORMED",
      findingClass: "MALFORMATION",
      severity: 5,
      confidence: 0.95,
      title: `${malformed.length} call link${malformed.length === 1 ? "" : "s"} cannot dial a complete North American number`,
      why: "Phones either refuse the link or dial an incomplete number; the visitor sees an error at the moment they decided to call.",
      disproof: `Tap the link on ${malformed[0].page.url} ("${clip(malformed[0].link.anchorText, 50)}"). If a complete 10-digit number appears in the dialer, this finding is wrong.`,
      evidence: malformed.map(({ page, link }) => ev(page, `${link.href} [${link.normalized.reason}] ${link.anchorText}`))
    }));
  }
  const visibleKeys = /* @__PURE__ */ new Map();
  for (const page of usable) for (const phone2 of page.visiblePhones) {
    if (phone2.fictional || phone2.role === "REGULATORY_OR_FAX") continue;
    if (!visibleKeys.has(phone2.key)) visibleKeys.set(phone2.key, []);
    visibleKeys.get(phone2.key).push({ page, phone: phone2 });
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
      evidence: sightings.map(({ page, phone: phone2 }) => ev(page, phone2.excerpt)),
      runtimeCaveat: swapCaveat
    }));
  }
  const telKeys = new Set(usable.flatMap((page) => page.telLinks.filter((link) => link.normalized.ok).map((link) => link.normalized.key)));
  const humanKeys = /* @__PURE__ */ new Set([...visibleKeys.keys(), ...telKeys]);
  const schemaOnly = usable.flatMap((page) => page.schema.phones.filter((phone2) => phone2.normalized.ok && !humanKeys.has(phone2.normalized.key)).map((phone2) => ({ page, phone: phone2 })));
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
      evidence: schemaOnly.map(({ page, phone: phone2 }) => ev(page, `JSON-LD ${phone2.entityType}${phone2.entityName ? ` "${phone2.entityName}"` : ""} telephone: ${phone2.raw}`)),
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
      nonNanpTelLinks: usable.reduce((sum, page) => sum + page.telLinks.filter((link) => link.normalized.reason === "NON_NANP_NOT_ANALYZED").length, 0)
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
function robotsDisallows(robotsText, path3) {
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
  const matches = (prefix) => new RegExp(`^${prefix.replace(/[.+?^{}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\?\$$/, "$")}`).test(path3);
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
      const location = response.status >= 300 && response.status < 400 ? response.headers?.get?.("location") : null;
      if (!location) return { status: response.status, finalUrl: current, body: await readCapped(response, requestSignal) };
      await response.body?.cancel?.();
      if (hop >= MAX_REDIRECTS) throw new ProbeRefusal("TOO_MANY_REDIRECTS", current);
      const next = new URL(location, current);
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
        for (const link of inquiryLinks(fetched.body, fetched.finalUrl, maxPages)) if (!visited.has(link)) queue.push(link);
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
  const number2 = { TXT: 16, MX: 15 }[type];
  return (answer.Answer ?? []).filter((item) => item.type === number2).map((item) => type === "TXT" ? String(item.data).replace(/^"|"$/g, "").replace(/"\s+"/g, "") : String(item.data));
}
var MAIL_SERVICE = [[/google(mail)?\.com\.?$/i, "Google", "include:_spf.google.com"], [/protection\.outlook\.com\.?$/i, "Microsoft", "include:spf.protection.outlook.com"], [/zoho\.(com|eu)\.?$/i, "Zoho", "include:zoho.com"]];
async function mailFixes(host, dns5 = publicDns) {
  try {
    const servers = (await dns5(host, "MX")).filter((item) => !/^\d+\s+\.$/.test(item));
    if (!servers.length) return [];
    const parent = host.split(".").slice(1).join(".");
    const [texts, own, above] = await Promise.all([dns5(host, "TXT"), dns5(`_dmarc.${host}`, "TXT"), parent.includes(".") ? dns5(`_dmarc.${parent}`, "TXT") : []]);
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

// src/tender-engine.mjs
var TED_SEARCH = "https://api.ted.europa.eu/v3/notices/search";
var TENDER_DEFAULTS = Object.freeze({
  tenderTypes: ["72413000", "72415000", "72212000", "72230000", "79530000", "79822500", "79340000", "79341000", "80420000", "92111000", "79416000", "72212200"],
  tenderCountries: [],
  tenderLanguage: "ENG",
  tenderMinDays: 14,
  tendersPerDay: 5
});
var COUNTRY = /^[A-Z]{3}$/;
var TYPE = /^\d{8}$/;
var DAY_MS = 24 * 60 * 60 * 1e3;
var inWords = (value) => {
  const found = value?.eng ?? Object.values(value ?? {})[0];
  return String(Array.isArray(found) ? found[0] : found ?? "").replace(/\s+/g, " ").trim();
};
var list = (value) => Array.isArray(value) ? value : value ? [value] : [];
async function askTed({ query, fields, limit = 50, scope = "ACTIVE" }, fetchImpl = fetch) {
  const response = await fetchImpl(TED_SEARCH, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify({ query, fields, limit, scope, page: 1, paginationMode: "PAGE_NUMBER" }), signal: AbortSignal.timeout(4e4) });
  if (!response.ok) throw new Error(`TED answered ${response.status}`);
  return (await response.json()).notices ?? [];
}
function openTenderQuery(config) {
  const types = config.tenderTypes.filter((type) => TYPE.test(type));
  const countries = config.tenderCountries.filter((code) => COUNTRY.test(code));
  if (!types.length) throw new Error("No contract type in config.json");
  const parts = [`classification-cpv IN (${types.join(" ")})`, "notice-type IN (cn-standard)", `deadline-receipt-tender-date-lot>today(${Math.max(1, Math.floor(config.tenderMinDays))})`];
  if (countries.length) parts.push(`buyer-country IN (${countries.join(" ")})`);
  if (COUNTRY.test(config.tenderLanguage)) parts.push(`submission-language=${config.tenderLanguage}`);
  return `${parts.join(" AND ")} SORT BY publication-number DESC`;
}
var TENDER_FIELDS = ["publication-number", "notice-title", "buyer-name", "buyer-country", "deadline-receipt-tender-date-lot", "estimated-value-proc", "estimated-value-cur-proc", "main-classification-proc", "submission-language", "document-url-lot"];
function readTender(notice) {
  const number2 = String(notice["publication-number"] ?? "");
  const type = list(notice["main-classification-proc"])[0];
  const country = list(notice["buyer-country"])[0];
  const deadline = list(notice["deadline-receipt-tender-date-lot"]).map((day) => String(day).slice(0, 10)).filter((day) => /^\d{4}-\d{2}-\d{2}$/.test(day)).sort()[0];
  if (!/^\d+-\d{4}$/.test(number2) || !TYPE.test(type ?? "") || !COUNTRY.test(country ?? "") || !deadline) return null;
  const value = Number(notice["estimated-value-proc"]);
  const documents = list(notice["document-url-lot"]).find((url) => /^https?:\/\//i.test(url)) ?? null;
  return {
    number: number2,
    title: inWords(notice["notice-title"]).slice(0, 300),
    buyer: inWords(notice["buyer-name"]).slice(0, 160),
    country,
    type,
    deadline,
    value: value > 0 ? value : null,
    currency: value > 0 ? String(notice["estimated-value-cur-proc"] ?? "") : null,
    documents,
    page: `https://ted.europa.eu/en/notice/-/detail/${number2}`
  };
}
function readWinners(notices) {
  const companies = /* @__PURE__ */ new Map();
  for (const notice of notices) {
    const names = list(notice["winner-name"]?.eng ?? Object.values(notice["winner-name"] ?? {})[0]);
    const matching = (field) => {
      const values = list(notice[field]);
      return values.length === names.length ? values : [];
    };
    const sizes = matching("winner-size");
    const websites = matching("winner-internet-address");
    const inThisNotice = /* @__PURE__ */ new Set();
    names.forEach((raw, index) => {
      const name = String(raw).replace(/\s+/g, " ").trim().slice(0, 120);
      const key = name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
      if (!key || inThisNotice.has(key)) return;
      inThisNotice.add(key);
      const entry = companies.get(key) ?? { name, wins: 0, small: null, website: null, last: null, proof: [] };
      entry.wins += 1;
      const day = String(notice["publication-date"] ?? "").slice(0, 10);
      if (day > (entry.last ?? "")) entry.last = day;
      if (sizes[index]) entry.small = /^(micro|small|medium|sme)$/i.test(sizes[index]);
      if (/^(https?:\/\/)?[\w.-]+\.[a-z]{2,}/i.test(websites[index] ?? "")) entry.website = /^https?:/i.test(websites[index]) ? websites[index] : `https://${websites[index]}`;
      if (entry.proof.length < 3) entry.proof.push(String(notice["publication-number"]));
      companies.set(key, entry);
    });
  }
  const rank = (company) => company.small === true ? 0 : company.small === null ? 1 : 2;
  return [...companies.values()].sort((a, b) => rank(a) - rank(b) || b.wins - a.wins || String(b.last).localeCompare(String(a.last)) || a.name.localeCompare(b.name));
}
async function findTenders({ config, known = {}, ask = askTed, pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms)), now = Date.now() }) {
  const notices = await ask({ query: openTenderQuery(config), fields: TENDER_FIELDS, limit: 60 });
  const fresh = notices.map(readTender).filter((tender) => tender && !Object.hasOwn(known, tender.number) && daysLeft(tender, now) >= config.tenderMinDays);
  const found = [];
  for (const tender of fresh.slice(0, config.tendersPerDay)) {
    await pause(2e3);
    let winners;
    try {
      winners = readWinners(await ask({ query: `classification-cpv=${tender.type} AND buyer-country=${tender.country} AND notice-type IN (can-standard) AND publication-date>=today(-1095) SORT BY publication-date DESC`, fields: ["publication-number", "publication-date", "winner-name", "winner-size", "winner-internet-address"], limit: 100, scope: "ALL" }));
    } catch {
      break;
    }
    found.push({ ...tender, winners: winners.slice(0, 12), status: "open" });
  }
  return found;
}
var daysLeft = (tender, now = Date.now()) => Math.floor((Date.parse(`${tender.deadline}T00:00:00Z`) - now) / DAY_MS);
var money = (tender) => tender.value ? `${tender.currency} ${Math.round(tender.value).toLocaleString("en-US")}` : "value not published";
function tenderMessage(tender, company, senderName) {
  const won = company.wins === 1 ? "a public contract of this kind" : `${company.wins} public contracts of this kind`;
  return [
    `Hi ${company.name} team,`,
    "",
    `The public record shows that you won ${won} in the last three years. A new one is open:`,
    "",
    tender.title,
    `Buyer: ${tender.buyer}`,
    `Size: ${money(tender)}`,
    `Bids close: ${tender.deadline}`,
    tender.page,
    "",
    "I can prepare the requirement checklist and a first draft of the bid from your public work, for you to correct and submit. Do you want to see the checklist first?",
    "",
    senderName
  ].join("\n");
}
function bidTask(tender, company = null) {
  return [
    `Prepare a bid draft for this public contract.`,
    "",
    `Contract: ${tender.title}`,
    `Buyer: ${tender.buyer} (${tender.country})`,
    `Size: ${money(tender)}`,
    `Bids close: ${tender.deadline}`,
    `Notice: ${tender.page}`,
    `Documents: ${tender.documents ?? "see the notice"}`,
    ...company ? [`Company: ${company.name}${company.website ? `, ${company.website}` : ""}. Earlier contracts it won: ${company.proof.map((number2) => `https://ted.europa.eu/en/notice/-/detail/${number2}`).join(" ")}`] : [],
    "",
    "Work in this order:",
    "1. Read the notice and every document that I attach. If one is missing, say which.",
    "2. List every requirement with its page: must-have, scored, and forms to sign.",
    "3. Say honestly if a company of this kind can meet the must-haves. If not, stop.",
    "4. Write the draft answer to each scored question, using only facts from the company's own website or from me.",
    "5. Mark every gap as [COMPANY MUST ANSWER]. Never invent a certificate, a reference, a price or a person.",
    "",
    "The company itself checks, signs and submits the bid."
  ].join("\n");
}

// src/phone-engine.mjs
var PHONE_ENGINE_VERSION = "uberbond.phone-engine.v1";
var COUNTED_CODES = Object.freeze(["FORM_SUBMITS_TO_NONEXISTENT_HOST", "STRUCTURED_DATA_UNPARSEABLE", "TEL_LINK_MALFORMED"]);
var RECHECK_AFTER_MS = 60 * 60 * 1e3;
var MAP_AGAIN_AFTER_MS = 3 * 60 * 60 * 1e3;
var DAY_MS2 = 24 * 60 * 60 * 1e3;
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
  ...TENDER_DEFAULTS
});
var PLAIN = {
  FORM_SUBMITS_TO_NONEXISTENT_HOST: ["The contact form points to a web address that does not exist.", "Do not fill in the form. A script on the page can still send it another way, so only the owner can be fully sure: ask when the last message from this form arrived."],
  STRUCTURED_DATA_UNPARSEABLE: ["The business details written for Google are broken code, so Google cannot read them.", "Paste the page address into Google's Rich Results Test. If it shows no error, tap Not real."],
  TEL_LINK_MALFORMED: ["A call button is written wrongly.", "Open the page on your phone and tap the call button. If your dialer opens with the right number, tap Not real. Do not place the call."]
};
var plainProblem = (code) => PLAIN[code]?.[0] ?? "A contact path on the website is broken.";
var hostOf = (url) => new URL(url).hostname.toLowerCase().replace(/^www\./, "");
var dayOf = (now) => new Date(now).toISOString().slice(0, 10);
function assertPrivateFolder(dir2) {
  let at = path.resolve(dir2);
  while (!fs.existsSync(at)) at = path.dirname(at);
  for (at = fs.realpathSync(at); ; at = path.dirname(at)) {
    if (fs.existsSync(path.join(at, ".git"))) throw new Error("This folder is inside a git repository. Choose a private folder outside it.");
    if (path.dirname(at) === at) return;
  }
}
function saveJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify(value, null, 1)}
`, { mode: 384 });
  fs.renameSync(temporary, file);
}
var newState = () => ({ version: PHONE_ENGINE_VERSION, day: null, checkedToday: 0, mapAskedAt: 0, areaIndex: 0, lastNote: "Not started yet.", sites: {}, tendersAskedAt: 0, tenders: {} });
function openEngine(dir2) {
  assertPrivateFolder(dir2);
  const read = (name) => {
    const file = path.join(dir2, name);
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null;
  };
  const saved = read("config.json");
  if (!saved) saveJson(path.join(dir2, "config.json"), DEFAULT_CONFIG);
  const config = { ...DEFAULT_CONFIG, ...saved };
  const bounded = (value, fallback, max) => Math.max(1, Math.min(max, Math.floor(Number(value)) || fallback));
  config.sitesPerDay = bounded(config.sitesPerDay, 40, 200);
  config.sitesPerRound = bounded(config.sitesPerRound, 4, 10);
  config.areas = config.areas.filter((name) => AREAS[name]);
  if (!config.areas.length) throw new Error(`No known area in config.json. Choose from: ${Object.keys(AREAS).join(", ")}`);
  config.tendersPerDay = bounded(config.tendersPerDay, 5, 10);
  config.tenderMinDays = bounded(config.tenderMinDays, 14, 60);
  const state = { ...newState(), ...read("state.json") };
  return { dir: dir2, config, state, save: () => saveJson(path.join(dir2, "state.json"), state) };
}
var PLATFORM = /(^|\.)(wordpress|wix|squarespace|shopify|godaddy|weebly|webflow|google|facebook|instagram|twitter|x|linkedin|youtube|tiktok|yelp|elementor|cloudflare|automattic|duda|hibu|yext|bbb|w3|schema|jotform|calendly|housecallpro|servicetitan|recaptcha|gstatic|apple|bing|microsoft)\.[a-z.]+$/i;
var CREDIT = /\b(?:web\s?sites?|web|sites?|designed|design|built|developed|development|created|crafted|made|managed|marketing|seo|powered)\b[^.<>|]{0,40}\bby\b[\s:–—-]*$/i;
var CREDIT_INSIDE = /^\s*(?:(?:web\s?site|web|site|designed|design|built|developed|created|powered|marketing)\b[^.]{0,40}\bby\b[\s:–—-]*)(.{2,60})$/i;
function builderCredit(html, siteUrl) {
  const site = hostOf(siteUrl);
  const text = String(html ?? "");
  const links = [...text.matchAll(/<a\b[^>]*?href\s*=\s*(["'])(.*?)\1[^>]*>([\s\S]*?)<\/a\s*>/gi)];
  for (const link of links.reverse()) {
    let url;
    try {
      url = new URL(decodeEntities(link[2]).trim(), siteUrl);
    } catch {
      continue;
    }
    if (!/^https?:$/.test(url.protocol)) continue;
    const host = hostOf(url.href);
    if (host === site || host.endsWith(`.${site}`) || PLATFORM.test(host)) continue;
    const image = (link[3].match(/<img\b[^>]*?\balt\s*=\s*(["'])(.*?)\1/i) ?? [])[2] ?? "";
    const label = (visibleText(link[3]) || decodeEntities(image)).replace(/\s+/g, " ").trim();
    const before = visibleText(text.slice(Math.max(0, link.index - 400), link.index)).replace(/\s+/g, " ").slice(-90);
    const inside = label.match(CREDIT_INSIDE);
    if (!inside && !CREDIT.test(before)) continue;
    return { host, url: `${url.protocol}//${url.hostname}/`, name: (inside ? inside[1] : label).trim().slice(0, 60) || host };
  }
  return null;
}
var countedFindings = (receipt) => (receipt?.analysis?.findings ?? []).filter((finding2) => finding2.firstTouchUse === "MAY_STATE_AS_OBSERVED_FACT" && COUNTED_CODES.includes(finding2.code));
async function look(site, probe) {
  let credit = null;
  let fixes = null;
  const receipt = await probe({ website: site.url, maxPages: 4, onPage: (page) => {
    credit ??= builderCredit(page.html, page.url);
    fixes ??= pageFixes(page.html);
  } });
  return { receipt, credit, fixes: fixes ?? [], readable: receipt.ok === true && receipt.pages.some((page) => page.status >= 200 && page.status < 300) };
}
async function firstCheck(site, probe, now, mail) {
  const { receipt, credit, fixes, readable } = await look(site, probe);
  site.checkedAt = now;
  if (!readable) {
    site.status = "unreadable";
    site.reason = receipt.refusals?.[0]?.reason ?? "UNREADABLE";
    return;
  }
  site.builder = credit;
  site.fixes = [...fixes, ...await mail(site.host)];
  const findings = countedFindings(receipt);
  site.status = findings.length ? "recheck" : "fine";
  site.found = findings.map((finding2) => ({ code: finding2.code, key: claimKeyOf(finding2), title: finding2.title, page: finding2.evidence?.[0]?.url ?? site.url, excerpt: String(finding2.evidence?.[0]?.excerpt ?? "").slice(0, 300) }));
}
async function secondCheck(site, probe, now) {
  const { receipt, credit, readable } = await look(site, probe);
  if (!readable) {
    site.status = "unreadable";
    site.reason = "SECOND_CHECK_UNREADABLE";
    return false;
  }
  site.builder ??= credit;
  const again = new Set(countedFindings(receipt).map((finding2) => `${finding2.code}|${claimKeyOf(finding2)}`));
  site.found = site.found.filter((item) => again.has(`${item.code}|${item.key}`));
  site.confirmedAt = now;
  site.status = site.found.length ? "problem" : "fine";
  if (site.status === "problem") site.verdict = null;
  return site.status === "problem";
}
function readOwnList(engine) {
  const file = path.join(engine.dir, "sites.txt");
  let added = 0;
  if (!fs.existsSync(file)) return 0;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/).map((text) => text.trim()).filter((text) => text && !text.startsWith("#")).slice(0, 5e3)) {
    let url;
    try {
      url = new URL(/^https?:\/\//i.test(line) ? line : `https://${line}`);
    } catch {
      continue;
    }
    const host = hostOf(url.href);
    if (!host.includes(".") || Object.hasOwn(engine.state.sites, host)) continue;
    engine.state.sites[host] = { host, url: `${url.origin}/`, name: host, kind: "your list", area: "your list", status: "new" };
    added += 1;
  }
  return added;
}
async function runRound(engine, { probe = probeInquiryPath, askMap = null, mail = mailFixes, tenders = findTenders, online: online2 = async () => true, now = () => Date.now(), stopped = () => false } = {}) {
  const { config, state } = engine;
  const result = { asked: false, added: 0, checked: 0, rechecked: 0, newProblems: [], newTenders: 0, note: "" };
  const finish = (note) => {
    result.note = note;
    state.lastNote = note;
    state.lastRoundAt = now();
    engine.save();
    return result;
  };
  if (!await online2()) return finish("No internet. I will try again later.");
  if (state.day !== dayOf(now())) {
    state.day = dayOf(now());
    state.checkedToday = 0;
  }
  const sites = () => Object.values(state.sites);
  const left = () => config.sitesPerDay - state.checkedToday;
  const attempt = async (site, check) => {
    const before = structuredClone(site);
    const outcome = await check(site, probe, now(), mail).catch((error) => {
      site.status = "unreadable";
      site.reason = String(error?.message ?? error).slice(0, 80);
      return false;
    });
    if (site.status === "unreadable" && !await online2()) {
      for (const key of Object.keys(site)) delete site[key];
      Object.assign(site, before);
      return "offline";
    }
    state.checkedToday += 1;
    engine.save();
    return outcome;
  };
  for (const [number2, tender] of Object.entries(state.tenders)) if (daysLeft(tender, now()) < 0) delete state.tenders[number2];
  if (config.tenders && now() - state.tendersAskedAt >= DAY_MS2) {
    state.tendersAskedAt = now();
    engine.save();
    try {
      for (const tender of await tenders({ config, known: state.tenders, now: now() })) {
        state.tenders[tender.number] = tender;
        result.newTenders += 1;
      }
    } catch (error) {
      result.tenderError = String(error?.message ?? error).slice(0, 120);
    }
    engine.save();
  }
  if (!config.websites) return finish(result.newTenders ? `Found ${result.newTenders} new contracts.` : "Nothing new right now.");
  for (const site of sites().filter((item) => item.status === "recheck" && now() - item.checkedAt >= RECHECK_AFTER_MS)) {
    if (left() <= 0 || stopped()) break;
    const outcome = await attempt(site, secondCheck);
    if (outcome === "offline") return finish("The internet stopped. I will try again later.");
    result.rechecked += 1;
    if (outcome) result.newProblems.push(site);
  }
  result.added += readOwnList(engine);
  if (!sites().some((site) => site.status === "new") && now() - state.mapAskedAt >= (state.mapWasBusy ? MAP_AGAIN_AFTER_MS : DAY_MS2)) {
    state.mapAskedAt = now();
    state.mapWasBusy = true;
    result.asked = true;
    const area = config.areas[state.areaIndex % config.areas.length];
    engine.save();
    try {
      const found = await (askMap ?? askFreeMap)({ area, bbox: AREAS[area], config });
      state.areaIndex += 1;
      state.mapWasBusy = false;
      for (const item of found) {
        const host = hostOf(item.website);
        if (state.sites[host]) continue;
        state.sites[host] = { host, url: `${new URL(item.website).origin}/`, name: item.company, kind: item.niche, area, status: "new" };
        result.added += 1;
      }
    } catch (error) {
      result.mapError = String(error?.message ?? error).slice(0, 120);
    }
    engine.save();
  }
  for (const site of sites().filter((item) => item.status === "new").slice(0, config.sitesPerRound)) {
    if (left() <= 0 || stopped()) break;
    if (await attempt(site, firstCheck) === "offline") return finish("The internet stopped. I will try again later.");
    result.checked += 1;
  }
  if (result.mapError) return finish(`The free map was busy. I will ask again in three hours.${result.newTenders ? ` Found ${result.newTenders} new contracts.` : ""}`);
  if (left() <= 0) return finish(`Today's ${config.sitesPerDay} checks are done. I continue tomorrow.`);
  if (!result.checked && !result.rechecked) return finish(result.newTenders ? `Found ${result.newTenders} new contracts.` : "Nothing to check right now.");
  return finish(`Checked ${result.checked + result.rechecked} websites in this round.${result.newTenders ? ` Found ${result.newTenders} new contracts.` : ""}`);
}
async function askFreeMap({ area, bbox, config }) {
  const answer = await discoverBusinesses({
    endpoint: config.mapServer,
    categories: config.categories,
    bbox,
    maxBboxSpan: 2,
    dailyCap: 400,
    timeoutMs: 6e4,
    retryAttempts: 1,
    minIntervalMs: 1e4,
    city: area,
    userAgent: "UberBondPhoneEngine/1.0 (one question a day)"
  });
  return answer.prospects;
}
function setVerdict(engine, host, verdict) {
  const site = Object.hasOwn(engine.state.sites, host) ? engine.state.sites[host] : null;
  if (site?.status !== "problem" || !["real", "not_real"].includes(verdict)) return false;
  site.verdict = verdict;
  engine.save();
  return true;
}
function hideTender(engine, number2) {
  if (!Object.hasOwn(engine.state.tenders, number2)) return false;
  engine.state.tenders[number2].status = "hidden";
  engine.save();
  return true;
}
function overview(engine) {
  const sites = Object.values(engine.state.sites);
  const seen = sites.filter((site) => ["fine", "recheck", "problem"].includes(site.status));
  const problems = sites.filter((site) => site.status === "problem");
  const real = problems.filter((site) => site.verdict === "real");
  const builders = /* @__PURE__ */ new Map();
  for (const site of seen) {
    if (!site.builder) continue;
    const entry = builders.get(site.builder.host) ?? { ...site.builder, sites: 0, waiting: 0, real: [], fixable: [] };
    entry.sites += 1;
    if (site.status === "problem" && site.verdict === null) entry.waiting += 1;
    if (site.verdict === "real") entry.real.push(site);
    if (site.fixes?.length) entry.fixable.push(site);
    builders.set(site.builder.host, entry);
  }
  return {
    waitingToCheck: sites.filter((site) => site.status === "new").length,
    read: seen.length,
    unreadable: sites.filter((site) => site.status === "unreadable").length,
    secondCheckDue: sites.filter((site) => site.status === "recheck").length,
    credited: seen.filter((site) => site.builder).length,
    toJudge: problems.filter((site) => site.verdict === null),
    real,
    notReal: problems.length - real.length - problems.filter((site) => site.verdict === null).length,
    builders: [...builders.values()].sort((a, b) => b.real.length - a.real.length || b.waiting - a.waiting || b.fixable.length - a.fixable.length || b.sites - a.sites || a.host.localeCompare(b.host)),
    tenders: Object.values(engine.state.tenders).filter((tender) => tender.status === "open").sort((a, b) => a.deadline.localeCompare(b.deadline)),
    decision: decide(seen.length, real.length, problems.some((site) => site.verdict === null))
  };
}
function decide(read, real, unjudged) {
  if (read < 40) return `Too early to decide: ${read} of 40 websites read.`;
  if (unjudged) return "Mark every problem below first. Then I can say if this is worth selling.";
  const per40 = real / read * 40;
  if (per40 >= 4) return `Worth selling: ${real} real problems in ${read} websites.`;
  if (per40 >= 2) return `Sell only to web agencies: ${real} real problems in ${read} websites.`;
  return `Not enough: ${real} real problems in ${read} websites. Stop this idea.`;
}
function builderMessage(builder, senderName) {
  if (!builder.real.length) return null;
  const lines = builder.real.map((site) => `- ${site.host}: ${site.found.map((item) => plainProblem(item.code)).join(" ")}`);
  const many = builder.real.length > 1;
  return [
    `Hi ${builder.name} team,`,
    "",
    `I checked ${builder.sites === 1 ? "a website that names" : `${builder.sites} websites that name`} you as the builder. ${many ? `${builder.real.length} have` : "One has"} a problem in how customers find or reach them:`,
    "",
    ...lines,
    "",
    `I saw ${many ? "each one" : "it"} twice, at least an hour apart, and I have the proof for each page. Do you want me to send it?`,
    "",
    senderName
  ].join("\n");
}
function fixSheet(builder) {
  if (!builder.fixable.length) return null;
  return [
    `Small fixes for ${builder.fixable.length} website${builder.fixable.length > 1 ? "s" : ""} that name${builder.fixable.length > 1 ? "" : "s"} ${builder.name} as the builder`,
    "",
    ...builder.fixable.flatMap((site) => [site.host, ...site.fixes.map((item) => `- ${item.count > 1 ? `(${item.count}) ` : ""}${FIX_TITLES[item.code]}. Fix: ${item.fix}`), ""]),
    "Seen in the public page code and public DNS records. Check each one before you change anything."
  ].join("\n");
}
var esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
function renderPage(engine, token, now = Date.now()) {
  const view = overview(engine);
  const { state, config } = engine;
  const form = (host, verdict, label) => `<form method="post" action="/verdict"><input type="hidden" name="token" value="${esc(token)}"><input type="hidden" name="host" value="${esc(host)}"><button class="${verdict}" name="verdict" value="${verdict}">${label}</button></form>`;
  const card = (site) => `<article><h3>${esc(site.name)}</h3><p class="dim">${esc(site.host)} \xB7 ${esc(site.kind)} \xB7 ${esc(site.area)}${site.builder ? ` \xB7 built by ${esc(site.builder.name)}` : ""}</p>${site.found.map((item) => `<p>${esc(plainProblem(item.code))}</p><p class="dim">How to check: ${esc(PLAIN[item.code]?.[1])}</p><details><summary>What I saw</summary><p>${esc(item.title)}</p><code>${esc(item.excerpt)}</code></details><a class="open" rel="noreferrer noopener" target="_blank" href="${esc(item.page)}">Open the page</a>`).join("")}<div class="row">${form(site.host, "real", "Real")}${form(site.host, "not_real", "Not real")}</div></article>`;
  const builder = (item) => {
    const text = builderMessage(item, config.senderName);
    const sheet = fixSheet(item);
    return `<article><h3>${esc(item.name)}</h3><p class="dim">${esc(item.host)} \xB7 ${item.sites} read \xB7 ${item.real.length} real \xB7 ${item.waiting} to judge \xB7 ${item.fixable.length} with small fixes</p>${text ? copyBox(text, "Copy message") : ""}${sheet ? `<details><summary>Ready fixes</summary>${copyBox(sheet, "Copy fix sheet")}</details>` : ""}<a class="open" rel="noreferrer noopener" target="_blank" href="${esc(item.url)}">Open their website</a></article>`;
  };
  const copyBox = (text, label) => `<textarea readonly rows="9">${esc(text)}</textarea><button type="button" class="copy">${label}</button>`;
  const contract = (item) => `<article><h3>${esc(item.title)}</h3><p>${esc(money(item))} \xB7 ${daysLeft(item, now)} days left</p><p class="dim">${esc(item.buyer)} \xB7 ${esc(item.country)} \xB7 closes ${esc(item.deadline)}</p>${item.winners.length ? `<details><summary>Companies that won this kind before: ${item.winners.length}</summary>${item.winners.map((company) => `<details><summary>${esc(company.name)} \xB7 won ${company.wins}${company.small ? " \xB7 small" : ""}</summary>${copyBox(tenderMessage(item, company, config.senderName), "Copy message")}${copyBox(bidTask(item, company), "Copy task for Claude")}</details>`).join("")}</details>` : '<p class="dim">No earlier winner found in this country.</p>'}<a class="open" rel="noreferrer noopener" target="_blank" href="${esc(item.page)}">Open the contract</a><form method="post" action="/tender"><input type="hidden" name="token" value="${esc(token)}"><input type="hidden" name="number" value="${esc(item.number)}"><button>Not for me</button></form></article>`;
  const minutes = state.lastRoundAt ? Math.max(0, Math.round((now - state.lastRoundAt) / 6e4)) : null;
  const nonce = crypto3.createHash("sha256").update(`style:${token}`).digest("base64url").slice(0, 22);
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Phone engine</title><style nonce="${nonce}">
:root{color-scheme:light dark;--bg:#f6f5f1;--card:#fff;--ink:#1c1b19;--dim:#66625a;--line:#dcd8ce;--go:#13603f;--on:#fff}
@media(prefers-color-scheme:dark){:root{--bg:#141412;--card:#1f1e1b;--ink:#f0ede5;--dim:#a8a398;--line:#38352f;--go:#7fd0a6;--on:#0d1f16}}
*{box-sizing:border-box}body{margin:0 auto;max-width:640px;padding:20px 16px 60px;background:var(--bg);color:var(--ink);font:17px/1.45 system-ui,sans-serif;overflow-wrap:anywhere}
h1{font-size:24px;margin:0 0 4px}h2{font-size:19px;margin:32px 0 10px}h3{font-size:17px;margin:0}p{margin:6px 0}.dim{color:var(--dim);font-size:14px}
article{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px;margin:0 0 12px}.row{display:flex;gap:10px;margin-top:12px}.row form{flex:1}
button,.open{display:block;width:100%;min-height:48px;padding:12px;border-radius:10px;border:1px solid var(--line);background:transparent;color:var(--ink);font:inherit;text-align:center;text-decoration:none;margin-top:8px}
.real,.copy{background:var(--go);color:var(--on);border-color:var(--go)}code{display:block;font-size:13px;white-space:pre-wrap}textarea{width:100%;font:15px/1.4 system-ui,sans-serif;padding:10px;border-radius:8px;border:1px solid var(--line);background:var(--bg);color:var(--ink);margin-top:12px}summary{min-height:32px;color:var(--dim)}
</style></head><body><h1>Phone engine</h1><p>${esc(state.lastNote)}${minutes === null ? "" : ` <span class="dim">${minutes} min ago</span>`}</p><p><strong>${esc(view.decision)}</strong></p>
<p class="dim">Read ${view.read} \xB7 waiting ${view.waitingToCheck} \xB7 second check due ${view.secondCheckDue} \xB7 could not read ${view.unreadable} \xB7 today ${state.checkedToday} of ${config.sitesPerDay}</p>
<h2>Open contracts (${view.tenders.length})</h2>${view.tenders.slice(0, 20).map(contract).join("") || '<p class="dim">No open contract yet.</p>'}
<h2>Your turn (${view.toJudge.length})</h2>${view.toJudge.slice(0, 20).map(card).join("") || '<p class="dim">No problem is waiting for you.</p>'}
<h2>Who built these websites (${view.builders.length})</h2>${view.builders.slice(0, 20).map(builder).join("") || '<p class="dim">No builder found yet. Only some websites name theirs.</p>'}
<p class="dim">This engine sends nothing. Before you send a message, check the rules for the country you write to. Map data \xA9 OpenStreetMap contributors. Contracts from TED, \xA9 European Union.</p>
<script nonce="${nonce}">for(const b of document.querySelectorAll('.copy'))b.onclick=async()=>{const t=b.previousElementSibling;try{await navigator.clipboard.writeText(t.value)}catch{t.select();document.execCommand('copy')}b.textContent='Copied'}</script></body></html>`;
  return { html, csp: `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'` };
}
function pageHandler(engine, { token, port }) {
  const allowedHosts = /* @__PURE__ */ new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
  const send = (response, status, body, headers = {}) => {
    response.writeHead(status, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff", ...headers });
    response.end(body);
  };
  return async (request, response) => {
    if (!allowedHosts.has(request.headers.host)) return send(response, 403, "Refused");
    if (request.method === "GET" && request.url === "/") {
      const page = renderPage(engine, token);
      return send(response, 200, page.html, { "content-security-policy": page.csp });
    }
    if (request.method !== "POST" || !["/verdict", "/tender"].includes(request.url)) return send(response, 404, "Not found");
    let body = "";
    for await (const chunk of request) {
      body += chunk;
      if (body.length > 4e3) return send(response, 413, "Too large", { connection: "close" });
    }
    const fields = new URLSearchParams(body);
    if (fields.get("token") !== token) return send(response, 403, "Refused");
    if (request.url === "/tender") return hideTender(engine, fields.get("number") ?? "") ? send(response, 303, "", { location: "/" }) : send(response, 409, "That contract is gone");
    if (!setVerdict(engine, fields.get("host") ?? "", fields.get("verdict"))) return send(response, 409, "That problem is no longer waiting");
    return send(response, 303, "", { location: "/" });
  };
}

// scripts/phone-engine.mjs
var PORT = 8787;
var ROUND_EVERY_MS = 30 * 60 * 1e3;
var args = process.argv.slice(2);
var command = args.find((arg) => !arg.startsWith("--")) ?? "help";
var option = (name) => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : null;
};
var dir = path2.resolve(option("--folder") ?? process.env.UBERBOND_ENGINE_DIR ?? path2.join(os.homedir(), "uberbond-engine"));
var online = () => dns4.lookup("www.openstreetmap.org").then(() => true, () => false);
var phone = (tool, ...values) => new Promise((resolve) => {
  const child = spawn(tool, values, { stdio: "ignore" });
  child.once("error", () => resolve(false));
  child.once("close", (code) => resolve(code === 0));
});
var say = (text) => console.log(`${(/* @__PURE__ */ new Date()).toLocaleTimeString("en-GB")}  ${text}`);
function lock() {
  const file = path2.join(dir, "running.pid");
  const alive = (pid) => {
    try {
      process.kill(pid, 0);
      return true;
    } catch (error) {
      return error.code === "EPERM";
    }
  };
  if (fs2.existsSync(file)) {
    const pid = Number(fs2.readFileSync(file, "utf8"));
    if (pid && pid !== process.pid && alive(pid)) throw new Error(`The engine is already running (process ${pid}).`);
    fs2.rmSync(file, { force: true });
  }
  fs2.writeFileSync(file, String(process.pid), { flag: "wx" });
  process.on("exit", () => {
    fs2.rmSync(file, { force: true });
  });
}
async function main() {
  if (!["start", "once", "status"].includes(command)) {
    console.log(`Phone engine. It reads public websites and contracts, and sends nothing.

  start    keep working and show the page
  once     one round
  status   the numbers

Private folder: ${dir}
Areas: ${Object.keys(AREAS).join(", ")}`);
    return;
  }
  const engine = openEngine(dir);
  if (command === "status") {
    const view = overview(engine);
    console.log(`${engine.state.lastNote}
${view.decision}
Read ${view.read}, waiting ${view.waitingToCheck}, to judge ${view.toJudge.length}, real ${view.real.length}, builders ${view.builders.length}, open contracts ${view.tenders.length}.`);
    return;
  }
  lock();
  let stopping = false;
  const round = async () => {
    const result = await runRound(engine, { online, stopped: () => stopping });
    say(result.note);
    const news = [result.newTenders && `${result.newTenders} new contract${result.newTenders > 1 ? "s" : ""}`, result.newProblems.length && `${result.newProblems.length} website problem${result.newProblems.length > 1 ? "s" : ""}`].filter(Boolean);
    if (news.length) await phone("termux-notification", "--id", "uberbond-engine", "--title", news.join(", "), "--content", "Tap to open", "--action", `termux-open-url http://127.0.0.1:${PORT}/`);
  };
  if (command === "once") {
    await round();
    return;
  }
  const server = http2.createServer(pageHandler(engine, { token: crypto4.randomBytes(24).toString("hex"), port: PORT }));
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(PORT, "127.0.0.1", resolve);
  });
  await phone("termux-wake-lock");
  say(`Open http://127.0.0.1:${PORT}/ in the phone's browser. Press Ctrl+C to stop.`);
  let wake = () => {
  };
  const stop = () => {
    if (stopping) process.exit(0);
    stopping = true;
    say("Stopping after this website. Press again to stop now.");
    wake();
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  while (!stopping) {
    await round().catch((error) => say(`This round failed: ${error.message}`));
    if (!stopping) await new Promise((resolve) => {
      const timer = setTimeout(resolve, ROUND_EVERY_MS);
      wake = () => {
        clearTimeout(timer);
        resolve();
      };
    });
  }
  server.close();
  server.closeAllConnections();
  await phone("termux-wake-unlock");
}
main().then(() => {
}, (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
