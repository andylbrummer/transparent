#!/usr/bin/env node
/**
 * Photograph every layer on its own, and every preset, in one run: the
 * pictures a visual review looks at.
 *
 *   npm run dev                       # in another terminal (port 5173)
 *   node tools/screenshot/gallery.mjs outdir [options]
 *
 * Options:
 *   --presets        only the presets
 *   --layers         only the layers
 *   --match a,b      only the shots whose name contains one of these
 *   --workers N      pages shooting side by side, default 4
 *   --settle MS      wait after the last layer has loaded, default 1500
 *   --time ISO       the app clock, default 2026-12-20T06:00:00Z
 *   --url URL        default http://127.0.0.1:5173/
 *
 * A layer is shown over the least that gives it bearings: land and coasts
 * for what lies on the planet, the glass shells for what is inside, stars
 * for the sky. A preset is shown as its button sets it, looking down and,
 * where it has a sky, up as well. Writes <name>.png per shot and
 * index.json: each shot's switches, aim, labels and status chips.
 *
 * Needs playwright-core and CHROME_PATH as shot.mjs does.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
const out = args[0];
if (!out || out.startsWith('--')) {
  console.error('usage: node tools/screenshot/gallery.mjs outdir [options]  (see the header of this file)');
  process.exit(2);
}
const opt = (key, fallback) => {
  const i = args.indexOf(`--${key}`);
  return i < 0 ? fallback : args[i + 1];
};
const has = (key) => args.includes(`--${key}`);

const DOWN = { yaw: 0, pitch: -90, fov: 75 };
const UP = { yaw: 180, pitch: 35, fov: 75 };
/** Towards the Galactic centre's side of the sky, through the planet at the default time. */
const DOWN_SKY = { yaw: 180, pitch: -45, fov: 75 };

/** What a layer of each section is shown over, and from where. */
const SECTION_VIEWS = {
  Weather: { base: ['globe-surface', 'political'], aim: DOWN },
  Surface: { base: ['globe-surface', 'political'], aim: DOWN },
  'Surface lines': { base: ['globe-surface'], aim: DOWN },
  'Human world': { base: ['globe-surface', 'political'], aim: DOWN },
  'Inside the Earth': { base: ['political', 'shell-core', 'shell-inner-core'], aim: DOWN },
  'Near space': { base: ['globe-surface', 'stars'], aim: UP },
  Sky: { base: ['stars', 'sky-below-horizon'], aim: UP },
  'Deep sky': { base: ['stars', 'sky-below-horizon'], aim: UP },
  'Sky maps': { base: ['sky-below-horizon'], aim: DOWN_SKY },
  Labels: { base: ['globe-surface', 'political'], aim: DOWN },
};
const body = (name, fov) => ({ target: { kind: 'body', body: name }, fov });
const sky = (raDeg, decDeg, fov) => ({ target: { kind: 'sky', raDeg, decDeg }, fov });
const ground = (lat, lon, fov) => ({ target: { kind: 'ground', lat, lon }, fov });
/** Layers of one thing, or of a few: their section's view would miss it. */
const LAYER_VIEWS = {
  sun: { aim: body('sun', 40) },
  'sun-activity': { base: ['sun', 'sky-below-horizon'], aim: body('sun', 2) },
  'sun-euv-094': { aim: body('sun', 2) },
  'sun-euv-131': { aim: body('sun', 2) },
  'sun-euv-171': { aim: body('sun', 2) },
  'sun-euv-195': { aim: body('sun', 2) },
  'sun-euv-284': { aim: body('sun', 2) },
  'sun-euv-304': { aim: body('sun', 2) },
  'sun-corona-lasco': { aim: body('sun', 20) },
  'sun-corona-ccor1': { aim: body('sun', 20) },
  ecliptic: { base: ['stars', 'sky-below-horizon', 'sun', 'planets'], aim: body('sun', 75) },
  'meteor-showers': { aim: sky(150, 5, 75) },
  moon: { aim: body('moon', 10) },
  'moon-orbit': { aim: body('moon', 75) },
  planets: { aim: body('jupiter', 75) },
  'planet-discs': { aim: body('jupiter', 1) },
  // Satellites are placed over some seconds, and their orbits one a frame. The low shells are seen whole through the planet.
  ...Object.fromEntries(['stations', 'visual', 'gnss', 'geo', 'earth-obs', 'science'].map((id) => [`sat-${id}`, { settleMs: 8000 }])),
  ...Object.fromEntries(['starlink', 'oneweb', 'iridium', 'debris'].map((id) => [`sat-${id}`, { aim: DOWN, settleMs: 8000 }])),
  'spacecraft-lagrange': { base: ['stars', 'sky-below-horizon'], aim: sky(89, 23, 75) },
  magnetopause: { base: ['stars', 'sky-below-horizon', 'sun'], aim: body('sun', 100) },
  aurora: { aim: ground(72, -97, 75) },
  'spacecraft-deep': { base: ['stars', 'sky-below-horizon'], aim: sky(258, 12, 75) },
  'interstellar-directions': { aim: sky(279, 34, 75) },
  'survey-hst': { aim: sky(83.82, -5.39, 1) },
  'survey-jwst': { aim: sky(83.82, -5.39, 0.5) },
  'survey-euclid': { aim: sky(61.24, -48.42, 20) },
  permafrost: { aim: ground(65, -120, 75) },
  'overlay-snow': { aim: ground(60, -100, 75) },
  'ice-sheets-time': { aim: ground(60, -90, 75) },
  'day-night': { aim: ground(35, -5, 90) },
  'shell-core': { base: ['political'], aim: DOWN },
  'shell-inner-core': { base: ['political'], aim: DOWN },
  'shell-moho': { base: ['political'], aim: DOWN },
  'shell-670': { base: ['political'], aim: DOWN },
  'transition-zone-410': { base: ['political'], aim: DOWN },
  'transition-zone-660': { base: ['political'], aim: DOWN },
};
/** Where a preset's subject is, when that is not up or down. */
const PRESET_AIMS = { 'solar-system': { up: body('sun', 75), down: body('jupiter', 75) } };
const SKY_PRESETS = new Set(['near-space', 'solar-system', 'deep-space', 'enhanced-sky', 'stars-and-dust', 'through-the-dust', 'glowing-gas', 'high-energy', 'cosmology', 'oldest-light']);

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist'],
});

async function openPage() {
  const context = await browser.newContext({
    viewport: { width: 1200, height: 750 },
    geolocation: { latitude: 30.27, longitude: -97.74 },
    permissions: ['geolocation'],
  });
  const page = await context.newPage();
  page.on('pageerror', (error) => console.error(`pageerror: ${error.message}`));
  await page.goto(`${opt('url', 'http://127.0.0.1:5173/')}?time=${encodeURIComponent(opt('time', '2026-12-20T06:00:00Z'))}`);
  await page.waitForFunction(() => window.__transparentEarth?.getSensorState().position, null, { timeout: 60000 });
  // A look at a body is what loads the Sun, Moon and planet positions that locate() needs.
  const looked = await page.evaluate(() => window.__transparentEarth.viewControl.perform({ do: 'look', target: { kind: 'body', body: 'sun' } }));
  if (!looked.ok) throw new Error(looked.message);
  await page.addStyleTag({
    content: '#hud, #layers-toggle, #reset-offset, #cardboard-toggle, #ar-toggle, .view-chips { visibility: hidden !important; }',
  });
  return page;
}

const first = await openPage();
const catalogue = await first.evaluate(() =>
  [...document.querySelectorAll('input[data-layer]')].map((box) => ({
    id: box.dataset.layer,
    label: box.closest('label').textContent.trim().slice(0, 60),
    section: box.closest('details').dataset.section ?? box.closest('details').querySelector('summary').textContent,
  }))
);
const presets = await first.evaluate(() => [...document.querySelectorAll('[data-preset]')].map((b) => b.dataset.preset));

const shots = [];
if (!has('presets')) {
  for (const { id, section } of catalogue) {
    const name = Object.keys(SECTION_VIEWS)
      .sort((a, b) => b.length - a.length)
      .find((s) => section.startsWith(s));
    if (!name) throw new Error(`no view for section "${section}"`);
    const view = { ...SECTION_VIEWS[name], ...LAYER_VIEWS[id] };
    shots.push({ name: `layer-${id}`, on: [...new Set([...view.base, id])], aim: view.aim, settleMs: view.settleMs });
  }
}
if (!has('layers')) {
  for (const id of presets) {
    if (id === 'nothing') continue;
    const settleMs = id === 'near-space' ? 8000 : 0;
    shots.push({ name: `preset-${id}-down`, preset: id, aim: PRESET_AIMS[id]?.down ?? (SKY_PRESETS.has(id) ? DOWN_SKY : DOWN), settleMs });
    if (SKY_PRESETS.has(id) || id === 'default') shots.push({ name: `preset-${id}-up`, preset: id, aim: PRESET_AIMS[id]?.up ?? UP, settleMs });
  }
}
const match = opt('match', null)?.split(',');
const queue = match ? shots.filter((s) => match.some((m) => s.name.includes(m))) : shots;

await mkdir(out, { recursive: true });
const index = [];
async function work(page) {
  for (let shot = queue.shift(); shot; shot = queue.shift()) {
    await page.evaluate(({ on, preset }) => {
      if (preset) document.querySelector(`[data-preset="${preset}"]`).click();
      else {
        // Off first: switches in an exclusive group turn each other off.
        for (const value of [false, true]) {
          for (const box of document.querySelectorAll('input[data-layer]')) {
            if (on.includes(box.dataset.layer) !== value || box.checked === value) continue;
            box.checked = value;
            box.dispatchEvent(new Event('change'));
          }
        }
      }
    }, shot);
    // The Sun, Moon and planets have no direction until their positions have loaded.
    await page.waitForFunction(
      ({ target, yaw, pitch, fov }) => {
        const app = window.__transparentEarth;
        const at = target ? app.viewControl.locate(target) : { ok: true, azDeg: -yaw, altDeg: pitch };
        if (at.ok) app.look.setAim((-at.azDeg * Math.PI) / 180, (at.altDeg * Math.PI) / 180, fov);
        return at.ok;
      },
      shot.aim,
      { timeout: 30000 }
    );
    let timedOut = false;
    await page
      .waitForFunction(
        () => ![...document.querySelectorAll('.layer-switch__status:not([hidden])')].some((chip) => chip.textContent.startsWith('loading')),
        null,
        { timeout: 15000 }
      )
      .catch(() => (timedOut = true));
    await page.waitForTimeout(Math.max(Number(opt('settle', 1500)), shot.settleMs ?? 0));
    const info = await page.evaluate(() => ({
      on: [...document.querySelectorAll('input[data-layer]:checked')].map((b) => b.dataset.layer),
      labels: window.__transparentEarth.getVisibleLabels(),
      status: Object.fromEntries(
        [...document.querySelectorAll('.layer-switch__status:not([hidden])')].map((chip) => [
          chip.closest('label').querySelector('input').dataset.layer,
          chip.textContent,
        ])
      ),
    }));
    await page.screenshot({ path: `${out}/${shot.name}.png` });
    index.push({ name: shot.name, aim: shot.aim, timedOut, ...info });
  }
}
const pages = [first, ...(await Promise.all(Array.from({ length: Number(opt('workers', 4)) - 1 }, openPage)))];
await Promise.all(pages.map(work));
index.sort((a, b) => a.name.localeCompare(b.name));
await writeFile(`${out}/index.json`, JSON.stringify(index, null, 1));
console.log(`${index.length} shots in ${out}; still loading: ${index.filter((s) => s.timedOut).map((s) => s.name).join(' ') || 'none'}`);
await browser.close();
