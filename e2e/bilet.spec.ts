import { expect, PHONE, personPage, test } from './base';

test('bilet: rədd olunan kart, uğurlu ödəniş, QR və girişdə bir dəfə keçid', async ({ page, browser }) => {
  await page.setViewportSize(PHONE);
  await page.goto('/tedbirler/kuleyin-yaddasi');
  await page.getByRole('link', { name: 'Bilet al' }).click();
  await page.getByRole('button', { name: 'Adi bilet: bir bilet artır' }).click();
  await page.getByLabel('Ad və soyad').fill('Şəfiqə Yoxlama');
  await page.getByLabel('E-poçt').fill('sefiqe@e2e.test');
  await page.getByLabel('Kitabı yerində').selectOption('yes');
  await page.locator('label', { hasText: /\d\d:\d\d/ }).first().click();
  await page.getByRole('button', { name: 'Ödənişə keç' }).click();

  await page.getByLabel('Bank rədd edir').check();
  await page.getByRole('button', { name: /ödə$/ }).click();
  await expect(page.getByRole('heading', { name: 'Ödəniş alınmadı' })).toBeVisible();
  await page.getByRole('button', { name: 'Yenidən ödə' }).click();
  await page.getByRole('button', { name: /ödə$/ }).click();
  await page.getByRole('link', { name: 'Bileti aç' }).click();
  await expect(page.getByRole('heading', { name: 'Biletlərin hazırdır' })).toBeVisible();
  await page.getByRole('link', { name: 'QR kodu aç' }).click();
  await expect(page.getByRole('img', { name: /QR/ })).toBeVisible();

  const code = page.url().split('/').pop()!;
  const staff = await personPage(browser, 'giris');
  await staff.goto('/admin/giris');
  await staff.getByRole('link', { name: /Küləyin/ }).click();
  const check = async (value: string, result: string) => {
    await staff.getByLabel('Biletin kodu').fill(value);
    await staff.getByRole('button', { name: 'Yoxla', exact: true }).click();
    await expect(staff.getByText(result).first()).toBeVisible();
  };
  await check(code, 'Keçə bilər');
  await check(code, 'Artıq istifadə olunub');
  await check(`${code.slice(0, -1)}${code.endsWith('0') ? '1' : '0'}`, 'Etibarsız kod');
  await staff.context().close();
});
