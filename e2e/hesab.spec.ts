import { readFile } from 'node:fs/promises';
import { expect, personPage, signIn, test } from './base';

test('giriş: səhv şifrə izah olunur, başqasının bölməsi bağlıdır, çıxış işləyir', async ({ page }) => {
  await page.goto('/daxil-ol');
  await page.getByLabel('E-poçt').fill('sagird@sehne.test');
  await page.getByLabel('Şifrə', { exact: true }).fill('yanlis-sifre-123');
  await page.getByRole('button', { name: 'Daxil ol' }).click();
  await expect(page.getByRole('alert').filter({ hasText: /şifrə/i })).toBeVisible();

  await signIn(page, 'sagird');
  expect((await page.request.get('/api/v1/admin/users')).status()).toBe(403);
  await page.goto('/admin');
  await expect(page.getByRole('link', { name: 'İstifadəçilər' })).toHaveCount(0);
  await page.goto('/sagird');
  await page.getByRole('button', { name: 'Çıx', exact: true }).click();
  await page.waitForURL(/daxil-ol/);
  expect((await page.request.get('/api/v1/auth/me')).status()).toBe(401);
});

test('şəxsi məlumat: hərə özününkünü endirir, super admin hesabı silir', async ({ page, browser }) => {
  await signIn(page, 'mezmun');
  await page.goto('/hesab');
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Məlumatımı endir' }).click()]);
  expect(await readFile(await file.path(), 'utf8')).toContain('mezmun@sehne.test');

  const boss = await personPage(browser, 'super');
  await boss.goto('/admin/istifadeciler');
  await boss.getByRole('link', { name: 'Səbinə Məzmun' }).click();
  await boss.getByRole('button', { name: 'Hesabı həmişəlik sil' }).click();
  const dialog = boss.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: 'Hesabı həmişəlik sil' })).toBeDisabled();
  await dialog.getByLabel(/Təsdiq üçün/).fill('mezmun@sehne.test');
  await dialog.getByRole('button', { name: 'Hesabı həmişəlik sil' }).click();
  await boss.waitForURL(/istifadeciler$/);
  await expect(boss.getByText('Səbinə Məzmun')).toHaveCount(0);
  expect((await page.request.get('/api/v1/auth/me')).status()).toBe(401);
  await boss.context().close();
});
