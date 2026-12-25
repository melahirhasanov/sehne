// 3D açılmayan cihazlar üçün statik şəkilləri real səhnədən çəkir. Sayt işləyərkən: node scripts/posters.mjs
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import sharp from 'sharp';

const base = process.env.WEB_ORIGIN ?? 'http://localhost:3000';
const out = join(import.meta.dirname, '../assets/posters');
const WIDE = [1440, 900];
const TALL = [390, 844];
const BOX = [1200, 750];
const halls = ['talk', 'signing', 'lecture', 'concert'];
const shots = [
  ['hall', 'talk', 0, WIDE], ['hall-mobile', 'talk', 0, TALL],
  ...halls.flatMap((kind) => [[`stage-${kind}`, kind, 1, WIDE], [`stage-${kind}-mobile`, kind, 1, TALL]]),
  ...['book', 'mic', 'lights'].flatMap((kind) => [[kind, kind, 0.25, BOX], [`${kind}-open`, kind, 1, BOX]]),
];
const browser = await chromium.launch({ channel: 'msedge', args: ['--ignore-gpu-blocklist'] });
async function shoot([name, kind, open, [width, height]]) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: width < 500 ? 2 : 1 });
  await page.goto(`${base}/dizayn`, { waitUntil: 'networkidle' });
  await page.locator('#scenes select').selectOption(kind);
  await page.locator('#scenes input[type=range]').fill(String(open * 100));
  await page.locator('#scenes .stage').scrollIntoViewIfNeeded();
  await page.addStyleTag({ content: '*{visibility:hidden!important}html,body{background:none!important}.stage{position:fixed!important;inset:0;width:100vw;height:100vh;aspect-ratio:auto!important}.stage-canvas,.stage-canvas *{visibility:visible!important}' });
  await page.waitForSelector('#scenes .stage[data-ready=true]', { state: 'attached' });
  await page.waitForTimeout(2500);
  const image = await page.screenshot({ omitBackground: true });
  const { size } = await sharp(image).webp({ quality: 82 }).toFile(join(out, `${name}.webp`));
  console.log(`${name}: ${Math.round(size / 1024)} KB`);
  await page.close();
}
// Üç-üç: birdən çox səhnə eyni anda videokartı yavaşladır.
for (let i = 0; i < shots.length; i += 3) await Promise.all(shots.slice(i, i + 3).map(shoot));
await browser.close();
