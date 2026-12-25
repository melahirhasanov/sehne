import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { type Browser, expect, type Page, test as base } from '@playwright/test';

const password = process.env.SEED_PASSWORD ?? (existsSync('.env') ? parseEnv(readFileSync('.env', 'utf8')).SEED_PASSWORD : undefined);
export const PHONE = { width: 390, height: 844 };

/** Nümunə hesabla girir. who: seed.ts-dəki e-poçtun əvvəli. */
export async function signIn(page: Page, who: string) {
  const answer = await page.request.post('/api/v1/auth/login', { data: { email: `${who}@sehne.test`, password }, headers: { origin: 'http://localhost:3100' } });
  expect(answer.status(), `${who} girişi`).toBe(200);
}

export async function personPage(browser: Browser, who: string, viewport = { width: 1280, height: 900 }) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  await signIn(page, who);
  return page;
}

/** Hər testdə: konsolda xəta və ya CSP pozuntusu varsa, test keçmir. */
export const test = base.extend<{ quiet: void }>({
  quiet: [async ({ context }, use) => {
    const errors: string[] = [];
    context.on('console', (message) => { if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) errors.push(message.text()); });
    context.on('weberror', (error) => errors.push(String(error.error())));
    await use();
    expect(errors, 'konsol xətaları').toEqual([]);
  }, { auto: true }],
});
export { expect };
