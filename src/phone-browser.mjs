// Opens a website the way a customer's phone does, and films it.
//
// It speaks to Chromium directly, so the phone needs only `chromium` and
// `ffmpeg` from Termux. It looks and scrolls. It never fills in a form, never
// presses a button and never follows a booking link. Visits are kept out of the
// owner's advertising numbers by blocking the counting calls.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { assertPublicUrl } from './security.mjs';

export const SCREEN = Object.freeze({ width: 412, height: 832, scale: 1.75 });
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const COUNTERS = ['*google-analytics.com/*collect*', '*analytics.google.com/*', '*facebook.com/tr*', '*doubleclick.net/*', '*googleadservices.com/pagead/conversion*', '*analytics.tiktok.com/api/*', '*clarity.ms/collect*', '*hotjar.com/api/*'];
const PRIVATE = ['*://127.*', '*://localhost*', '*://10.*', '*://192.168.*', '*://169.254.*', '*://[::1]*', '*://0.0.0.0*', 'file:*'];
const AD_TAGS = [['Meta ads', /connect\.facebook\.net\/[^/]+\/fbevents\.js/i], ['Google Ads', /googletagmanager\.com\/gtag\/(?:js|destination)\?[^#]*\bid=AW-|googleadservices\.com/i], ['TikTok ads', /analytics\.tiktok\.com\/i18n\/pixel/i]];

export function findBrowser() {
  const names = [process.env.UBERBOND_BROWSER, 'chromium-browser', 'chromium', 'google-chrome', 'chrome'].filter(Boolean);
  for (const name of names) {
    if (path.isAbsolute(name)) { if (fs.existsSync(name) && fs.statSync(name).isFile()) return name; continue; }
    for (const dir of (process.env.PATH ?? '').split(path.delimiter)) { const file = path.join(dir, name); if (fs.existsSync(file) && fs.statSync(file).isFile()) return file; }
  }
  return null;
}

/** Start Chromium with an empty profile. `close` ends it and removes the profile. */
export async function openBrowser({ file = findBrowser(), startMs = 30_000 } = {}) {
  if (!file) throw new Error('No browser. In Termux run: pkg install x11-repo && pkg install chromium ffmpeg');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'uberbond-browser-'));
  const child = spawn(file, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--mute-audio', '--disable-extensions', '--disable-background-networking', '--disable-dev-shm-usage', '--hide-scrollbars', '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
    // Android and root shells have no user namespaces, so the inner sandbox cannot start there.
    ...(process.platform === 'android' || process.getuid?.() === 0 ? ['--no-sandbox'] : []), ...(process.env.HTTPS_PROXY ? [`--proxy-server=${process.env.HTTPS_PROXY}`] : []), 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  let socket = null; let closed = false;
  const close = async () => {
    if (closed) return; closed = true;
    try { socket?.close(); } catch { /* already closed */ }
    const gone = child.exitCode !== null || child.signalCode !== null ? Promise.resolve() : new Promise(resolve => child.once('exit', resolve));
    if (child.exitCode === null) child.kill('SIGTERM');
    const force = setTimeout(() => child.kill('SIGKILL'), 3000);
    await gone; clearTimeout(force);
    // Helper processes can still write for a moment. A leftover folder must never lose the result.
    for (let tries = 0; tries < 20; tries += 1) { try { fs.rmSync(profile, { recursive: true, force: true }); return; } catch { await wait(150); } }
  };
  try {
    const address = await new Promise((resolve, reject) => {
      let text = ''; const timer = setTimeout(() => reject(new Error('The browser did not start in time')), startMs);
      child.once('error', error => { clearTimeout(timer); reject(error); }); child.once('exit', code => { clearTimeout(timer); reject(new Error(`The browser closed at once (${code})`)); });
      child.stderr.on('data', chunk => { text = (text + chunk).slice(-8000); const found = text.match(/ws:\/\/[^\s]+/); if (found) { clearTimeout(timer); resolve(found[0]); } });
    });
    socket = new WebSocket(address);
    await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = () => reject(new Error('No connection to the browser')); });
  } catch (error) { await close(); throw error; }
  let number = 0; const waiting = new Map(); const listeners = new Map();
  socket.onmessage = event => {
    const message = JSON.parse(event.data);
    if (message.id) { const call = waiting.get(message.id); waiting.delete(message.id); if (!call) return; clearTimeout(call.timer); if (message.error) call.reject(new Error(message.error.message)); else call.resolve(message.result); return; }
    for (const listener of listeners.get(message.sessionId) ?? []) listener(message.method, message.params);
  };
  socket.onclose = () => { for (const call of waiting.values()) { clearTimeout(call.timer); call.reject(new Error('The browser closed')); } waiting.clear(); };
  const send = (method, params = {}, sessionId = undefined, timeoutMs = 30_000) => new Promise((resolve, reject) => {
    const id = number += 1; const timer = setTimeout(() => { waiting.delete(id); reject(new Error(`${method} took too long`)); }, timeoutMs);
    waiting.set(id, { resolve, reject, timer });
    try { socket.send(JSON.stringify({ id, method, params, sessionId })); } catch (error) { clearTimeout(timer); waiting.delete(id); reject(error); }
  });
  return {
    close,
    async openPage() {
      const { targetId } = await send('Target.createTarget', { url: 'about:blank' }); const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
      const call = (method, params, timeoutMs) => send(method, params, sessionId, timeoutMs);
      return { call, listen: listener => listeners.set(sessionId, [...(listeners.get(sessionId) ?? []), listener]), close: async () => { listeners.delete(sessionId); await send('Target.closeTarget', { targetId }).catch(() => {}); },
        run: async (fn, ...values) => { const { result, exceptionDetails } = await call('Runtime.evaluate', { expression: `(${fn})(...${JSON.stringify(values)})`, awaitPromise: true, returnByValue: true }); if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text); return result.value; } };
    }
  };
}

/* These functions run inside the page. */
const WATCH = `(() => { const seen = window.__uberbond = { lcp: 0 }; try { new PerformanceObserver(list => { for (const item of list.getEntries()) seen.lcp = item.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true }); } catch {} })()`;
function measure() {
  const visible = element => { const box = element.getBoundingClientRect(); const style = getComputedStyle(element); return box.width > 1 && box.height > 1 && style.visibility !== 'hidden' && style.display !== 'none' && Number(style.opacity) > 0.05; };
  const floating = element => { for (let at = element; at && at !== document.documentElement; at = at.parentElement) { if (['fixed', 'sticky'].includes(getComputedStyle(at).position) || at.getAttribute('role') === 'dialog' || at.tagName === 'DIALOG') return true; } return false; };
  const links = [...document.querySelectorAll('a[href]')].filter(link => /^(tel:|mailto:|sms:)|wa\.me\/|whatsapp\.com\/send|calendly\.com|cal\.com\/|acuityscheduling|squareup\.com\/appointments/i.test(link.getAttribute('href')) && visible(link)).slice(0, 12);
  const home = scrollY; const covered = []; const small = [];
  for (const link of links) {
    link.scrollIntoView({ block: 'center', behavior: 'instant' });
    const box = link.getBoundingClientRect(); const x = box.left + box.width / 2; const y = box.top + box.height / 2;
    if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
    const top = document.elementFromPoint(x, y); const label = (link.innerText || link.getAttribute('aria-label') || link.getAttribute('href')).trim().slice(0, 60);
    // A cookie box or a floating bar is normal. Only page content on top of the link counts.
    if (top && top !== link && !link.contains(top) && !top.contains(link) && !floating(top)) covered.push({ label, href: link.getAttribute('href').slice(0, 200), y: Math.round(box.top + scrollY) });
    if (box.height < 24 && box.width < 24) small.push(label);
  }
  scrollTo({ top: home, behavior: 'instant' });
  const wide = Math.max(document.documentElement.scrollWidth, document.body?.scrollWidth ?? 0) - document.documentElement.clientWidth;
  const free = !['hidden', 'clip'].includes(getComputedStyle(document.documentElement).overflowX) && !['hidden', 'clip'].includes(document.body ? getComputedStyle(document.body).overflowX : '');
  return { title: document.title.slice(0, 200), contactLinks: links.length, covered, small, sideways: free && wide > 8 ? Math.round(wide) : 0, height: document.documentElement.scrollHeight, lcp: Math.round(window.__uberbond?.lcp ?? 0), words: (document.body?.innerText ?? '').trim().split(/\s+/).length };
}
function pointAt(target) {
  // The contact form named in the proof, or the link by its address.
  // The same wrong link may stand twice, once where nobody sees it.
  const links = [...document.querySelectorAll('a[href]')]; const best = list => list.find(link => { const box = link.getBoundingClientRect(); return box.width >= 2 && box.height >= 2; }) ?? list[0];
  const element = target.formText ? [...document.forms].find(form => form.getAttribute('action') && target.formText.includes(form.getAttribute('action')))
    ?? [...document.forms].find(form => { try { const { hostname } = new URL(form.getAttribute('action'), location.href); return hostname !== location.hostname && target.formText.includes(hostname); } catch { return false; } })
    : best(target.link ? links.filter(link => link.getAttribute('href') === target.link || link.href === target.link) : links.filter(link => link.getAttribute('href').startsWith(target.linkStart) && target.text.includes(link.getAttribute('href'))));
  if (!element) return false;
  element.scrollIntoView({ block: 'center', behavior: 'instant' });
  const box = element.getBoundingClientRect(); if (box.width < 2 || box.height < 2) return false;
  const mark = document.createElement('div');
  mark.style.cssText = `all:initial;position:absolute;z-index:2147483647;pointer-events:none;box-sizing:border-box;border:5px solid #d3202a;border-radius:10px;left:${Math.max(2, box.left + scrollX - 8)}px;top:${box.top + scrollY - 8}px;width:${Math.min(innerWidth - 4, box.width + 16)}px;height:${box.height + 16}px`;
  document.body.appendChild(mark);
  return true;
}

/**
 * Open one page on a phone-size screen. With `film`, pictures are written to
 * that folder. `target` is what the film should end on: a form or a link.
 */
export async function visitAsPhone(browser, url, { film = null, target = null, guard = assertPublicUrl, settleMs = 3500, loadMs = 25_000 } = {}) {
  await guard(url);
  const page = await browser.openPage(); const requests = new Map(); const failures = []; const errors = []; const frames = []; const started = Date.now();
  let status = 0; let loaded = false; let mainFrame = null;
  try {
    page.listen((method, data) => {
      if (method === 'Network.requestWillBeSent') requests.set(data.requestId, { url: data.request.url, type: data.type, frame: data.frameId, first: data.requestId === data.loaderId });
      else if (method === 'Network.responseReceived') {
        const request = requests.get(data.requestId);
        if (request?.first && data.frameId === mainFrame) status = data.response.status;
        else if (data.response.status >= 400) failures.push({ url: data.response.url.slice(0, 300), status: data.response.status, type: data.type });
      } else if (method === 'Runtime.exceptionThrown') errors.push(String(data.exceptionDetails.exception?.description ?? data.exceptionDetails.text).split('\n')[0].slice(0, 200));
      else if (method === 'Page.loadEventFired') loaded = true;
      else if (method === 'Page.javascriptDialogOpening') page.call('Page.handleJavaScriptDialog', { accept: false }).catch(() => {});
      else if (method === 'Page.screencastFrame') {
        page.call('Page.screencastFrameAck', { sessionId: data.sessionId }).catch(() => {});
        if (film && frames.length < 400) { const file = path.join(film, `f${String(frames.length).padStart(4, '0')}.jpg`); fs.writeFileSync(file, Buffer.from(data.data, 'base64')); frames.push({ file, at: Date.now() - started }); }
      }
    });
    for (const method of ['Page.enable', 'Network.enable', 'Runtime.enable']) await page.call(method);
    await page.call('Network.setBlockedURLs', { urls: guard === assertPublicUrl ? [...COUNTERS, ...PRIVATE] : COUNTERS });
    await page.call('Browser.setDownloadBehavior', { behavior: 'deny' }).catch(() => {});
    await page.call('Emulation.setDeviceMetricsOverride', { width: SCREEN.width, height: SCREEN.height, deviceScaleFactor: SCREEN.scale, mobile: true });
    await page.call('Emulation.setTouchEmulationEnabled', { enabled: true });
    const { userAgent } = await page.call('Browser.getVersion').catch(() => ({ userAgent: '' })); const chrome = userAgent.match(/Chrome\/(\d+)/)?.[1] ?? '150';
    await page.call('Emulation.setUserAgentOverride', { userAgent: `Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chrome}.0.0.0 Mobile Safari/537.36` });
    await page.call('Page.addScriptToEvaluateOnNewDocument', { source: WATCH });
    mainFrame = (await page.call('Page.getFrameTree')).frameTree.frame.id;
    if (film) await page.call('Page.startScreencast', { format: 'jpeg', quality: 70, maxWidth: Math.round(SCREEN.width * SCREEN.scale), maxHeight: Math.round(SCREEN.height * SCREEN.scale), everyNthFrame: 1 });
    const opened = await page.call('Page.navigate', { url }, loadMs).catch(error => ({ errorText: error.message }));
    if (opened.errorText) return { ok: false, reason: opened.errorText, url, frames };
    while (!loaded && Date.now() - started < loadMs) await wait(100);
    const loadedAfter = loaded ? Date.now() - started : null;
    await wait(settleMs);
    const facts = await page.run(measure); const last = (await page.call('Page.getFrameTree')).frameTree.frame.url;
    let shown = false;
    if (film) {
      const far = Math.min(facts.height - SCREEN.height, SCREEN.height * 4);
      for (let step = 1; step <= 16 && far > 0; step += 1) { await page.run(top => scrollTo({ top, behavior: 'instant' }), far * step / 16); await wait(150); }
      if (target) { shown = await page.run(pointAt, target); await wait(3500); }
      await page.call('Page.stopScreencast').catch(() => {});
    }
    const own = new URL(last).hostname.replace(/^www\./, '');
    const mine = failures.filter(item => { try { const host = new URL(item.url).hostname.replace(/^www\./, ''); return host === own || host.endsWith(`.${own}`); } catch { return false; } });
    return { ok: true, url: last, status, loadedAfter, ...facts, errors: [...new Set(errors)].slice(0, 10), missing: mine.filter(item => ['Script', 'Stylesheet'].includes(item.type)).slice(0, 10), failures: failures.length,
      adTags: AD_TAGS.filter(([, pattern]) => [...requests.values()].some(request => pattern.test(request.url))).map(([name]) => name), frames, filmedTarget: shown, tookMs: Date.now() - started };
  } finally { await page.close(); }
}

/** A picture of some html, for the title cards of the film. */
export async function cardPicture(browser, html, file) {
  const page = await browser.openPage();
  try {
    await page.call('Emulation.setDeviceMetricsOverride', { width: SCREEN.width, height: SCREEN.height, deviceScaleFactor: SCREEN.scale, mobile: true });
    await page.call('Page.setDocumentContent', { frameId: (await page.call('Page.getFrameTree')).frameTree.frame.id, html });
    const { data } = await page.call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(file, Buffer.from(data, 'base64'));
  } finally { await page.close(); }
}
