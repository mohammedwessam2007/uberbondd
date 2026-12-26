// The small public website on the phone. It knows only the pages meant for
// others. The private page of the engine is another server that never leaves
// the phone.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { plainProblem } from './phone-engine.mjs';
import { addRequest, consentText } from './buyer-desk.mjs';
import { badge, proofPage, reportNumbers, reportPage, requestPage } from './proof-pages.mjs';
import { answerAgent } from './engine-mcp.mjs';
import { shopRoute, visitorIp, visitorLimits } from './plugin-shop.mjs';

const SEEN = new Set(['open', 'play', 'try', 'ask']);
export const filmFile = (engine, id) => path.join(engine.dir, 'films', `${id}.mp4`);

/** Send a file, in parts when the browser asks for parts. */
function sendFilm(request, response, file) {
  const { size } = fs.statSync(file); const wanted = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range ?? ''); let from = 0; let to = size - 1; let status = 200;
  if (wanted && (wanted[1] || wanted[2])) {
    if (wanted[1]) { from = Number(wanted[1]); if (wanted[2]) to = Math.min(to, Number(wanted[2])); } else from = Math.max(0, size - Number(wanted[2]));
    if (from > to || from >= size) { response.writeHead(416, { 'content-range': `bytes */${size}` }); return response.end(); }
    status = 206;
  }
  response.writeHead(status, { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'content-length': to - from + 1, 'x-content-type-options': 'nosniff', 'cache-control': 'private, max-age=600', ...(status === 206 ? { 'content-range': `bytes ${from}-${to}/${size}` } : {}) });
  if (request.method === 'HEAD') return response.end();
  const stream = fs.createReadStream(file, { start: from, end: to }); stream.on('error', () => response.destroy()); response.on('close', () => stream.destroy()); return stream.pipe(response);
}

/** `alert` is told about the first time each thing happens on a proof page. */
export function publicHandler(engine, { alert = () => {}, now = () => Date.now(), perMinute = 240 } = {}) {
  let minute = 0; let count = 0; const limit = visitorLimits();
  return async (request, response) => {
    const nonce = crypto.randomBytes(16).toString('base64url');
    const send = (status, body, type = 'text/html; charset=utf-8', extra = {}) => { response.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff', 'content-security-policy': `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; media-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`, ...extra }); response.end(request.method === 'HEAD' ? undefined : body); };
    const text = (status, body) => send(status, body, 'text/plain; charset=utf-8');
    const at = Math.floor(now() / 60_000); if (at !== minute) { minute = at; count = 0; }
    if ((count += 1) > perMinute) return text(429, 'Too many visits. Try again in a minute.');
    let url; try { url = new URL(request.url, 'http://phone'); } catch { return text(400, 'Bad address'); }
    const readRaw = async max => { const parts = []; let size = 0; for await (const chunk of request) { parts.push(Buffer.from(chunk)); size += chunk.length; if (size > max) return null; } return Buffer.concat(parts); };
    const read = async max => { const raw = await readRaw(max); return raw && raw.toString('utf8'); };
    const get = ['GET', 'HEAD'].includes(request.method); const { senderName, contact, payLink } = engine.config;
    try {
      const proof = /^\/p\/([a-f0-9]{24})(\/|\/film\.mp4|\/seen)?$/.exec(url.pathname);
      if (proof) {
        const site = Object.values(engine.state.sites).find(item => item.proof?.id === proof[1] && item.verdict === 'real'); if (!site) return text(404, 'This page is gone.');
        if (proof[2] === '/seen' && request.method === 'POST') {
          const what = await read(20); if (!SEEN.has(what)) return text(400, 'Unknown');
          site.proof.seen ??= {}; const first = !site.proof.seen[what]; site.proof.seen[what] = { times: Math.min(9999, (site.proof.seen[what]?.times ?? 0) + 1), last: now() }; engine.save(); if (first) alert(site, what); return send(204, '');
        }
        if (!get) return text(405, 'Not allowed');
        if (proof[2] === '/film.mp4') { const file = filmFile(engine, proof[1]); return fs.existsSync(file) ? sendFilm(request, response, file) : text(404, 'No film'); }
        if (!proof[2]) return send(301, '', undefined, { location: `/p/${proof[1]}/` });
        return proof[2] === '/' ? send(200, proofPage({ site, facts: site.proof.facts, film: fs.existsSync(filmFile(engine, proof[1])), senderName, contact, payLink, nonce, plain: plainProblem })) : text(404, 'Not found');
      }
      if (url.pathname === '/report' && get) return send(200, reportPage({ numbers: reportNumbers(engine), senderName, nonce, plain: plainProblem }));
      const mark = /^\/badge\/([a-z0-9.-]{3,253})\.svg$/.exec(url.pathname);
      if (mark && get) { const picture = Object.hasOwn(engine.state.sites, mark[1]) ? badge(engine.state.sites[mark[1]]) : null; return picture ? send(200, picture, 'image/svg+xml', { 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'" }) : text(404, 'No badge'); }
      if (url.pathname === '/request') {
        const consent = consentText(senderName);
        if (get) return send(200, requestPage({ consent, senderName, nonce }));
        if (request.method !== 'POST') return text(405, 'Not allowed');
        const body = await read(6000); if (body === null) return text(413, 'Too long');
        const values = Object.fromEntries(new URLSearchParams(body)); const saved = addRequest(engine, values, now());
        if (saved.id) alert(null, 'request');
        return saved.id || saved.refused === 'spam' ? send(200, requestPage({ consent, senderName, nonce, done: true })) : send(422, requestPage({ consent, senderName, nonce, message: saved.refused, values }));
      }
      if (url.pathname === '/mcp' && engine.config.shareTools) {
        if (request.method !== 'POST') return text(405, 'Not allowed');
        const body = await read(20_000); if (body === null) return text(413, 'Too long');
        const answer = await answerAgent(engine, body, { visitor: true, key: /^Bearer (ube_[\w-]{20,60})$/.exec(request.headers.authorization ?? '')?.[1] ?? null, now: now() }); return answer ? send(200, JSON.stringify(answer), 'application/json') : send(202, '');
      }
      if (await shopRoute(engine.dir, { method: request.method, url, headers: request.headers, ip: visitorIp(request), limit, readRaw, send, nonce, senderName, alert, now: now() })) return undefined;
      return text(404, 'Not found');
    } catch { return response.headersSent ? response.destroy() : text(500, 'Something went wrong'); }
  };
}
