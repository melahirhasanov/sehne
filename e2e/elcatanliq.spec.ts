import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, PHONE, signIn, test } from './base';

const axe = readFileSync('node_modules/axe-core/axe.min.js', 'utf8');
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
type Found = { id: string; nodes: { target: string[]; failureSummary: string }[] };

const SITE = ['/', '/ru', '/en', '/tedbirler', '/tedbirler/kuleyin-yaddasi', '/tedbirler/kuleyin-yaddasi/qeydiyyat', '/tedbirler/kuleyin-yaddasi/canli', '/tedbirler/kuleyin-yaddasi/ekran', '/kurslar', '/arxiv', '/tedbir-teskil-et', '/kimi-gormek-isteyirsen', '/sertifikat', '/daxil-ol', '/qosul', '/yoxdur-bele-sehife'];
const CABINETS: Record<string, string[]> = {
  sagird: ['/sagird', '/hesab', '/bildirisler', '/odenisler'],
  muellim: ['/muellim', '/muellim/suallar'],
  valideyn: ['/valideyn'],
  admin: ['/admin', '/admin/tedbirler', '/admin/tedbirler/ilk', '/admin/sifarisler', '/admin/kurslar', '/admin/istifadeciler', '/admin/maliyye', '/admin/hesabatlar', '/admin/ana-sehife', '/admin/sayt', '/admin/gorusler'],
};

async function open(page: Page, path: string) {
  if (path.endsWith('/ilk')) {
    await page.goto(path.slice(0, -4));
    await page.locator('main a[href*="/admin/tedbirler/"]').first().click();
    await page.waitForURL(/[0-9a-f-]{36}/);
  } else await page.goto(path);
  await page.locator('h1').first().waitFor();
  await page.waitForFunction(() => !/Yüklənir/.test(document.querySelector('main')?.textContent ?? ''));
}

/** axe-core ilə WCAG 2.2 AA, üstəgəl: yana sürüşmə yoxdur, bir h1, 24 px-dən kiçik düymə yoxdur. */
async function check(page: Page, path: string, mode: string) {
  await open(page, path);
  await page.evaluate(axe);
  const found = await page.evaluate(async (tags) => {
    const run = (window as unknown as { axe: { run: (target: Document, options: object) => Promise<{ violations: Found[] }> } }).axe.run;
    return (await run(document, { runOnly: tags })).violations.map(({ id, nodes }) => ({ id, nodes: nodes.map(({ target, failureSummary }) => ({ target, failureSummary })) }));
  }, TAGS);
  const problems = found.flatMap(({ id, nodes }) => nodes.slice(0, 3).map((node) => `${path} [${mode}] ${id}: ${node.target.join(' ')} | ${node.failureSummary.split('\n')[1]?.trim()}`));
  const extra = await page.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, h1: document.querySelectorAll('h1').length }));
  if (extra.over > 0) problems.push(`${path} [${mode}] yana sürüşür: ${extra.over}px`);
  if (extra.h1 !== 1) problems.push(`${path} [${mode}] h1 sayı: ${extra.h1}`);
  return problems;
}

for (const [mode, viewport] of [['light', { width: 1280, height: 900 }], ['dark', PHONE], ['light', { width: 320, height: 640 }]] as const) {
  for (const [who, paths] of Object.entries({ '': SITE, ...CABINETS })) {
    test(`əlçatanlıq: ${who || 'sayt'}, ${mode}, ${viewport.width}px`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.setViewportSize(viewport);
      await page.addInitScript((value) => localStorage.setItem('sehne-mode', value), mode);
      if (who) await signIn(page, who);
      const problems: string[] = [];
      for (const path of paths) problems.push(...(await check(page, path, `${mode} ${viewport.width}`)));
      expect(problems).toEqual([]);
    });
  }
}

test('klaviatura: birinci Tab məzmuna keçiddir, fokus həmişə görünür', async ({ page }) => {
  await page.goto('/tedbirler');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Məzmuna keç' })).toBeFocused();
  for (let step = 0; step < 15; step++) {
    await page.keyboard.press('Tab');
    const focus = await page.evaluate(() => {
      const node = document.activeElement as HTMLElement;
      const style = getComputedStyle(node);
      const box = node.getBoundingClientRect();
      const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      return { name: node.textContent?.slice(0, 40) || node.getAttribute('aria-label'), ring: style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) >= 1, seen: !top || node.contains(top) || top.contains(node) || !!node.closest('label')?.contains(top) };
    });
    expect(focus, `${step}-ci addım`).toMatchObject({ ring: true, seen: true });
  }
});
