/**
 * Records the landing page's film (app/site/scene) for browsers that cannot draw it, and takes its stills:
 *
 *   npx vite --config site/vite.config.ts --port 5190      (in app/)
 *   node tools/landing/record.mjs still <chapter>          app/site/reels/<chapter>.webp and <chapter>-phone.webp
 *   node tools/landing/record.mjs film <chapter>           app/site/public/reels/<chapter>.mp4
 *   node tools/landing/record.mjs share <chapter> <folder> [wide|tall]
 *                                                          <chapter>-wide.mp4 (1920 x 1080) and -tall.mp4 (1080 x 1920), to post elsewhere
 *                                                          with share.json's words and the date on the picture
 *   node tools/landing/record.mjs cues <chapter>...         app/site/reels/cues.json: when each caption begins
 *
 * Each frame is drawn for its own moment and waited for, so a slow machine only takes longer: nothing is dropped.
 * Needs ffmpeg, a GPU, a Chromium (CHROMIUM names it) and playwright-core (as tools/screenshot does; NODE_PATH may say where);
 * PORT is the dev server's.
 */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(new URL('../screenshot/x.js', import.meta.url))('playwright-core');
const [what, chapter, ...more] = process.argv.slice(2);
const FPS = 24;
const at = (path) => fileURLToPath(new URL(`../../app/site/${path}`, import.meta.url));

async function open(width, height, id = chapter) {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', (error) => { console.error(error.message); process.exitCode = 1; });
  // The dev server reloads the page when a file changes, which would end a recording: its socket is left unanswered.
  await page.routeWebSocket(/.*/, () => {});
  await page.goto(`http://127.0.0.1:${process.env.PORT ?? '5190'}/dev.html?chapter=${id}&t=0`);
  await page.waitForFunction(() => document.title === 'ready', null, { timeout: 30000 });
  return { browser, page };
}

/** One moment as a JPEG, read from the canvas in the task that drew it; with `words`, they and the date are written on it. */
const frame = async (page, t, quality, words) =>
  Buffer.from(await page.evaluate(async ([moment, q, said]) => {
    const canvas = said ? await window.stage.share(moment, said) : document.querySelector('canvas');
    if (!said) window.stage.draw(moment);
    return canvas.toDataURL('image/jpeg', q).split(',')[1];
  }, [t, quality, words]), 'base64');

async function encode(args, frames) {
  const ffmpeg = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', ...args], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = once(ffmpeg, 'exit');
  for await (const jpeg of frames) if (!ffmpeg.stdin.write(jpeg)) await once(ffmpeg.stdin, 'drain');
  ffmpeg.stdin.end();
  const [code] = await done;
  if (code !== 0) throw new Error(`ffmpeg: ${String(code)}`);
}

if (what === 'still') {
  mkdirSync(at('reels'), { recursive: true });
  for (const [name, width, height] of [[chapter, 1920, 1080], [`${chapter}-phone`, 780, 1688]]) {
    const { browser, page } = await open(width, height);
    const poster = await page.evaluate(() => window.stage.chapter.poster);
    await encode(['-i', '-', '-frames:v', '1', '-c:v', 'libwebp', '-quality', '72', at(`reels/${name}.webp`)], [await frame(page, poster, 0.97)]);
    await browser.close();
  }
} else if (what === 'film') {
  mkdirSync(at('public/reels'), { recursive: true });
  const { browser, page } = await open(1280, 720);
  const seconds = await page.evaluate(() => window.stage.chapter.seconds);
  await encode(
    ['-framerate', String(FPS), '-i', '-', '-c:v', 'libx264', '-preset', 'slow', '-crf', '30', '-maxrate', '1400k', '-bufsize', '2800k', '-pix_fmt', 'yuv420p', '-threads', '2', '-movflags', '+faststart', at(`public/reels/${chapter}.mp4`)],
    (async function* () { for (let i = 0; i < seconds * FPS; i++) yield await frame(page, i / FPS, 0.92); })(),
  );
  await browser.close();
} else if (what === 'share') {
  // Sharper than the page's film, and 30 frames a second: the sites it is posted to press it again themselves.
  const [folder, only] = more;
  if (!folder) throw new Error('record.mjs share <chapter> <folder> [wide|tall]');
  const words = JSON.parse(readFileSync(new URL('share.json', import.meta.url), 'utf8'))[chapter];
  if (!words) throw new Error(`share.json has no words for ${chapter}`);
  mkdirSync(folder, { recursive: true });
  const rate = 30;
  for (const [name, width, height] of [['wide', 1920, 1080], ['tall', 1080, 1920]].filter(([each]) => !only || each === only)) {
    const { browser, page } = await open(width, height);
    const seconds = await page.evaluate(() => window.stage.chapter.seconds);
    await encode(
      ['-framerate', String(rate), '-i', '-', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-maxrate', '16M', '-bufsize', '32M', '-pix_fmt', 'yuv420p', '-threads', '2', '-movflags', '+faststart', `${folder}/${chapter}-${name}.mp4`],
      (async function* () { for (let i = 0; i < seconds * rate; i++) yield await frame(page, i / rate, 0.95, words); })(),
    );
    await browser.close();
  }
} else if (what === 'cues') {
  const file = at('reels/cues.json');
  const cues = JSON.parse(readFileSync(file, 'utf8'));
  for (const id of [chapter, ...more]) {
    const { browser, page } = await open(320, 180, id);
    cues[id] = await page.evaluate(() => {
      const found = [];
      for (let tenth = 0; tenth < window.stage.chapter.seconds * 10; tenth++) {
        const { caption } = window.stage.draw(tenth / 10);
        if (caption !== found.at(-1)?.caption) found.push({ at: tenth / 10, caption });
      }
      return found;
    });
    await browser.close();
  }
  writeFileSync(file, `${JSON.stringify(cues, null, 1)}\n`);
} else throw new Error('record.mjs still|film|share|cues <chapter>');
