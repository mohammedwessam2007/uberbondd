// Turns one visit into a short film: a title, what happened, and the fix.
// The words sit on a strip above the picture, so nothing of the page is hidden.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { SCREEN, cardPicture, openBrowser, visitAsPhone } from './phone-browser.mjs';

const esc = value => String(value ?? '').replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`);
const even = value => Math.round(value / 2) * 2;
const STRIP = 104;
const card = ({ small, big, text }) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>body{margin:0;height:${SCREEN.height + STRIP}px;padding:0 32px;box-sizing:border-box;display:flex;flex-direction:column;justify-content:center;background:#17171a;color:#fff;font:21px/1.4 system-ui,sans-serif;overflow-wrap:anywhere}small{color:#b9b9c2;font-size:16px}h1{font-size:32px;line-height:1.2;margin:14px 0}</style><small>${esc(small)}</small><h1>${esc(big)}</h1><p>${esc(text)}</p>`;
const strip = (problem, day) => `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>body{margin:0;height:${STRIP}px;padding:0 16px;box-sizing:border-box;display:flex;flex-direction:column;justify-content:center;background:#b3131d;color:#fff;font:600 18px/1.25 system-ui,sans-serif;overflow:hidden}small{font-weight:400;font-size:14px}</style><div>${esc(problem)}</div><small>Seen ${esc(day)}. Nothing was sent or changed.</small>`;

function ffmpeg(args, timeoutMs = 180_000) {
  return new Promise((resolve, reject) => {
    const child = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: ['ignore', 'ignore', 'pipe'] }); let text = '';
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
    child.stderr.on('data', chunk => { text = (text + chunk).slice(-2000); });
    child.once('error', error => { clearTimeout(timer); reject(error.code === 'ENOENT' ? new Error('No ffmpeg. In Termux run: pkg install ffmpeg') : error); });
    child.once('close', code => { clearTimeout(timer); if (code === 0) resolve(); else reject(new Error(`The film could not be made: ${text.trim().split('\n').pop()}`)); });
  });
}

/** How long each picture stays. Waiting time while the page loads is kept, up to four seconds. */
export function frameList(frames, endMs = 3500) {
  return frames.map((frame, index) => ({ file: frame.file, seconds: Math.max(0.04, Math.min(4, ((frames[index + 1]?.at ?? frame.at + endMs) - frame.at) / 1000)) }));
}

/**
 * Visit a website, film it and write one mp4. Returns the facts of the visit.
 * `say` holds the words: name, problem, fix.
 */
export async function filmProblem({ url, target, say, output, day, guard, open = openBrowser, settleMs }) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'uberbond-film-')); const browser = await open();
  try {
    const visit = await visitAsPhone(browser, url, { film: work, target, ...(guard ? { guard } : {}), ...(settleMs ? { settleMs } : {}) });
    if (!visit.ok || visit.frames.length < 3) return { ...visit, frames: undefined, film: null };
    const width = even(SCREEN.width * SCREEN.scale); const height = even((SCREEN.height + STRIP) * SCREEN.scale); const stripHeight = even(STRIP * SCREEN.scale);
    const picture = async (name, html) => { const file = path.join(work, name); await cardPicture(browser, html, file); return file; };
    const first = await picture('first.png', card({ small: 'Website check on a phone-size screen', big: say.name, text: say.problem })); const top = await picture('strip.png', strip(say.problem, day)); const end = await picture('end.png', card({ small: 'How to fix it', big: 'The fix', text: say.fix }));
    const list = path.join(work, 'frames.txt'); const items = frameList(visit.frames);
    fs.writeFileSync(list, `ffconcat version 1.0\n${items.map(item => `file '${path.basename(item.file)}'\nduration ${item.seconds.toFixed(3)}`).join('\n')}\nfile '${path.basename(items.at(-1).file)}'\n`);
    const temporary = path.join(work, 'film.mp4'); const size = `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:0:color=0x17171a`; const same = 'fps=12,format=yuv420p,setsar=1';
    await ffmpeg(['-loop', '1', '-t', '3', '-i', first, '-f', 'concat', '-safe', '0', '-i', list, '-loop', '1', '-t', '4', '-i', end, '-i', top, '-filter_complex',
      `[0:v]${size},${same}[a];[1:v]scale=${width}:${height - stripHeight}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:${stripHeight}:color=0x17171a[m];[3:v]crop=iw:${stripHeight}:0:0,scale=${width}:${stripHeight}[s];[m][s]overlay=0:0:eof_action=repeat,${same}[b];[2:v]${size},${same}[c];[a][b][c]concat=n=3:v=1[v]`,
      '-map', '[v]', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '30', '-movflags', '+faststart', '-an', temporary]);
    fs.mkdirSync(path.dirname(output), { recursive: true }); fs.copyFileSync(temporary, output);
    return { ...visit, frames: visit.frames.length, film: output, bytes: fs.statSync(output).size };
  } finally { await browser.close(); fs.rmSync(work, { recursive: true, force: true }); }
}
