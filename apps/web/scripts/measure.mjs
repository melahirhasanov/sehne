/* global window, document, performance, requestAnimationFrame, PerformanceObserver, HTMLCanvasElement, innerHeight, scrollTo */
// 3D-nin sürətini ölçür (DESIGN.md hədəfləri). İstehsal yığımı işləyərkən: WEB_ORIGIN=http://localhost:3000 pnpm --filter @sehne/web measure
import { chromium } from 'playwright-core';

const base = process.env.WEB_ORIGIN ?? 'http://localhost:3000';
const browser = await chromium.launch({ channel: 'msedge', args: ['--ignore-gpu-blocklist', ...(process.env.UNCAPPED ? ['--disable-frame-rate-limit', '--disable-gpu-vsync'] : [])] });
// UNCAPPED=1: ekranın tezliyi limiti götürülür, səhnənin əsl ehtiyatı görünür.
// Telefon təqliddir: prosessor 4 dəfə yavaşladılır, şəbəkə 4G-dir. Videokart kompüterinkidir.
const devices = {
  noutbuk: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5 },
  telefon: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, cpu: 4, network: { offline: false, latency: 150, downloadThroughput: (9e6 / 8), uploadThroughput: 1.5e6 / 8 } },
};
const spy = () => {
  window.stats = { draws: 0, contexts: [], cls: 0, lcp: 0, lcpNode: '' };
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
    const gl = get.call(this, type, ...rest);
    if (gl && /webgl/.test(type) && !window.stats.contexts.includes(gl)) {
      window.stats.contexts.push(gl);
      for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced']) {
        const draw = gl[name];
        gl[name] = function (...args) { window.stats.draws++; return draw.apply(this, args); };
      }
    }
    return gl;
  };
  new PerformanceObserver((list) => { for (const entry of list.getEntries()) { window.stats.lcp = entry.startTime; window.stats.lcpNode = entry.element?.tagName ?? ''; } }).observe({ type: 'largest-contentful-paint', buffered: true });
  new PerformanceObserver((list) => { for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.stats.cls += entry.value; }).observe({ type: 'layout-shift', buffered: true });
};
/** Orta kadr sürəti və ən yavaş 5% kadrın müddəti. move: ölçmə boyu səhifəni sürüşdürür. */
const fps = (page, seconds, move) => page.evaluate(({ seconds, move }) => new Promise((resolve) => {
  const times = [];
  const [from, to] = move ?? [];
  const start = performance.now();
  let last = start;
  const step = (now) => {
    times.push(now - last);
    last = now;
    const part = (now - start) / (seconds * 1000);
    if (move) scrollTo({ top: from + (to - from) * Math.min(1, part), behavior: 'instant' });
    if (part < 1) return requestAnimationFrame(step);
    const sorted = times.slice(1).sort((a, b) => a - b);
    resolve({ fps: Math.round(1000 / (sorted.reduce((sum, value) => sum + value, 0) / sorted.length)), p95: +sorted[Math.floor(sorted.length * 0.95)].toFixed(1) });
  };
  requestAnimationFrame(step);
}), { seconds, move });
const draws = (page, wait) => page.evaluate(async (wait) => {
  const before = window.stats.draws;
  await new Promise((resolve) => setTimeout(resolve, wait));
  return window.stats.draws - before;
}, wait);

for (const [name, { cpu, network, ...options }] of Object.entries(devices)) {
  const context = await browser.newContext(options);
  await context.addInitScript(spy);
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  if (cpu) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
  if (network) await cdp.send('Network.emulateNetworkConditions', network);
  const sizes = new Map();
  let before = 0;
  cdp.on('Network.responseReceived', ({ requestId, response }) => sizes.set(requestId, { url: response.url, bytes: 0 }));
  cdp.on('Network.loadingFinished', ({ requestId, encodedDataLength }) => { const item = sizes.get(requestId); if (item) { item.bytes = encodedDataLength; before += encodedDataLength; } });

  await page.goto(base, { waitUntil: 'load' });
  await page.waitForSelector('.stage[data-ready=true]', { timeout: 60_000 });
  const ready = await page.evaluate(() => Math.round(performance.now()));
  await page.waitForTimeout(2500);
  const js = [...sizes.values()].filter((item) => /\.js(\?|$)/.test(item.url));
  const lcp = await page.evaluate(() => ({ lcp: Math.round(window.stats.lcp), node: window.stats.lcpNode }));
  const end = await page.evaluate(() => document.querySelector('.hall-hero').offsetHeight - innerHeight);
  const rest = await fps(page, 4);
  const scroll = await fps(page, 5, [0, end]);
  const open = await fps(page, 4);
  const canvas = await page.evaluate(() => { const item = document.querySelector('.stage canvas'); return `${item.width}x${item.height}`; });
  await page.evaluate(() => scrollTo({ top: document.body.scrollHeight, behavior: 'instant' }));
  await page.waitForTimeout(700);
  const away = await draws(page, 1500);
  const cls = await page.evaluate(() => +window.stats.cls.toFixed(4));
  console.log(`\n${name}: ana səhifə`);
  console.log(`  LCP ${lcp.lcp} ms (${lcp.node}), CLS ${cls}, 3D hazır ${ready} ms`);
  console.log(`  bütün səhifə ${Math.round(before / 1024)} KB, JS ${Math.round(js.reduce((sum, item) => sum + item.bytes, 0) / 1024)} KB, ən böyük JS ${Math.round(Math.max(...js.map((item) => item.bytes)) / 1024)} KB`);
  console.log(`  fps: bağlı pərdə ${rest.fps} (p95 ${rest.p95} ms), sürüşdürmə ${scroll.fps} (p95 ${scroll.p95} ms), afişa ${open.fps} (p95 ${open.p95} ms), canvas ${canvas}`);
  console.log(`  ekrandan çıxanda 1.5 saniyədə çəkiliş: ${away}`);

  for (const slug of (process.env.EVENTS ?? 'kuleyin-yaddasi,bir-axsam-iki-kreslo,xezer-sesi').split(',')) {
    await page.goto(`${base}/tedbirler/${slug}`, { waitUntil: 'load' });
    await page.locator('.stage').scrollIntoViewIfNeeded();
    await page.waitForSelector('.stage[data-ready=true]', { timeout: 60_000 });
    await page.waitForTimeout(1500);
    const { top, height } = await page.evaluate(() => { const box = document.querySelector('.stage').getBoundingClientRect(); return { top: box.top + window.scrollY, height: innerHeight }; });
    const moving = await fps(page, 3, [Math.max(0, top - height * 0.75), Math.max(0, top - height * 0.1)]);
    await page.waitForTimeout(2000);
    const still = await draws(page, 1500);
    const vitals = await page.evaluate(() => ({ lcp: Math.round(window.stats.lcp), node: window.stats.lcpNode, cls: +window.stats.cls.toFixed(4) }));
    console.log(`${name}: ${slug}: LCP ${vitals.lcp} ms (${vitals.node}), CLS ${vitals.cls}, sürüşdürmə ${moving.fps} fps (p95 ${moving.p95} ms), dayananda çəkiliş ${still}`);
  }

  if (!cpu) {
    // Yaddaş: ana səhifə ilə tədbir arasında keçid, səhifə yenilənmədən.
    await page.goto(base);
    const heap = async () => { await cdp.send('HeapProfiler.collectGarbage'); return Math.round((await cdp.send('Runtime.getHeapUsage')).usedSize / 1048576); };
    const heaps = [];
    for (let round = 0; round < 6; round++) {
      await page.waitForSelector('.hall-hero .stage[data-ready=true]');
      await page.locator('#events ol a').first().click();
      await page.waitForURL(/tedbirler\//);
      await page.locator('.stage').scrollIntoViewIfNeeded();
      await page.waitForSelector('main .stage[data-ready=true]');
      await page.locator('header a').first().click();
      await page.waitForSelector('.hall-hero');
      heaps.push(await heap());
    }
    await page.waitForTimeout(1500);
    const alive = await page.evaluate(() => ({ made: window.stats.contexts.length, alive: window.stats.contexts.filter((gl) => !gl.isContextLost()).length }));
    console.log(`yaddaş: 12 keçiddən sonra JS yaddaşı ${heaps.join(', ')} MB, açılan WebGL ${alive.made}, hələ açıq ${alive.alive}`);
    const gpu = await page.evaluate(() => { const gl = document.createElement('canvas').getContext('webgl2'); return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL); });
    console.log(`videokart: ${gpu}`);
  }
  await context.close();
}
await browser.close();
