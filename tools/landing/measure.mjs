/**
 * How long each chapter of the landing page's film takes to load and to draw, on this machine's graphics card:
 *
 *   node tools/landing/measure.mjs [WxH] [chapter...]
 *
 * It wants the dev server on 5190 and Chromium's path in CHROMIUM, as record.mjs does. Moments through a chapter are each played for
 * 12 frames, 1/30 s apart, and each frame is waited for by reading a pixel back; the median of the last 8 is the moment's. `load` is until the
 * scene is made, `first` the first frame (its shaders are compiled then), `block` the longest the page stood still in either.
 */
import { createRequire } from 'node:module';

const { chromium } = createRequire(new URL('../screenshot/x.js', import.meta.url))('playwright-core');
const CHAPTERS = ['los-angeles', 'platform', 'mount-fuji', 'everest', 'sun', 'sky'];
const args = process.argv.slice(2);
const size = /^\d+x\d+$/.test(args[0] ?? '') ? args.shift() : '1920x1080';
const [width, height] = size.split('x').map(Number);
// A visitor's first time: nothing kept from the last run, by the browser or by the graphics driver.
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM, env: { ...process.env, MESA_SHADER_CACHE_DISABLE: 'true' },
  args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--disable-gpu-program-cache', '--disable-gpu-shader-disk-cache'],
});
console.log(size);
for (const id of args.length ? args : CHAPTERS) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', (error) => { console.error(error.message); });
  await page.routeWebSocket(/.*/, () => {});
  await page.addInitScript(() => {
    window.blocks = [];
    new PerformanceObserver((list) => { window.blocks.push(...list.getEntries().map((each) => each.duration)); }).observe({ entryTypes: ['longtask'] });
  });
  await page.goto(`http://127.0.0.1:5190/dev.html?chapter=${id}&t=0`);
  await page.waitForFunction(() => document.title === 'ready', null, { timeout: 60_000 });
  const result = await page.evaluate(async () => {
    const { draw, chapter, renderer, load, first } = window.stage;
    await new Promise((done) => { setTimeout(done, 100); });
    const gl = renderer.getContext();
    const pixel = new Uint8Array(4);
    const middle = (times) => times.sort((a, b) => a - b)[times.length >> 1];
    const moments = [];
    for (let i = 0; i < 12; i++) {
      const t0 = ((i + 0.5) / 12) * chapter.seconds;
      const cpu = [];
      const all = [];
      for (let k = 0; k < 12; k++) {
        const began = performance.now();
        draw(t0 + k / 30);
        const sent = performance.now();
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        if (k >= 4) { cpu.push(sent - began); all.push(performance.now() - began); }
      }
      moments.push([t0, middle(all), middle(cpu)]);
      await new Promise((done) => { setTimeout(done, 0); });
    }
    return { load, first, block: Math.max(0, ...window.blocks), moments };
  });
  const all = result.moments.map((each) => each[1]);
  console.log(`${id.padEnd(12)} load ${result.load.toFixed(0)}  first ${result.first.toFixed(0)}  block ${result.block.toFixed(0)}  mean ${(all.reduce((a, b) => a + b) / all.length).toFixed(1)}  worst ${Math.max(...all).toFixed(1)} ms |`,
    result.moments.map(([t, ms, cpu]) => `${t.toFixed(0)}s:${ms.toFixed(1)}(${cpu.toFixed(1)})`).join(' '));
  await page.close();
}
await browser.close();
