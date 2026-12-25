import { expect, personPage, test } from './base';

test('tədbir: menecer yaradır, yarımçıq dərc olunmur, dərcdən sonra üç dildə saytda görünür', async ({ browser, page }) => {
  const manager = await personPage(browser, 'tedbir');
  await manager.goto('/admin/tedbirler');
  await manager.getByRole('button', { name: 'Tədbir yarat' }).click();
  await manager.getByRole('dialog').getByLabel('Tədbirin adı').fill('E2E işıq gecəsi');
  await manager.getByRole('button', { name: 'Davam et' }).click();
  await manager.waitForURL(/tedbirler\/[0-9a-f-]{36}/);
  const publish = async () => {
    await manager.getByRole('button', { name: 'Dərc et' }).click();
    await manager.getByRole('dialog').getByRole('button', { name: 'Dərc et' }).click();
  };
  await publish();
  await expect(manager.getByRole('dialog').getByText(/çatmır/)).toBeVisible();
  await manager.keyboard.press('Escape');

  await manager.getByLabel('Qısa təsvir').fill('Bir axşamlıq işıq və musiqi.');
  await manager.getByLabel('Tam mətn').fill('Birinci abzas.\n\n<script>window.pwned=1</script>');
  const time = manager.locator('section').filter({ has: manager.getByRole('heading', { name: 'Vaxt və yer', exact: true }) });
  const year = new Date().getFullYear() + 1;
  await time.getByLabel('Başlayır').fill(`${year}-03-05T19:00`);
  await time.getByLabel('Bitir').fill(`${year}-03-05T21:30`);
  await time.getByLabel('Məkan').selectOption({ index: 1 });
  await manager.getByRole('button', { name: 'Yadda saxla' }).click();
  await expect(manager.getByText('Yadda saxlanıldı.')).toBeVisible();
  const slug = await manager.getByLabel('Ünvan', { exact: true }).inputValue();
  expect((await page.goto(`/tedbirler/${slug}`))!.status()).toBe(404);

  await publish();
  await expect(manager.getByText('Tədbir saytdadır.')).toBeVisible();
  for (const lang of ['', '/ru', '/en']) {
    expect((await page.goto(`${lang}/tedbirler/${slug}`))!.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('E2E işıq gecəsi');
  }
  expect(await page.evaluate(() => 'pwned' in window)).toBe(false);
  await manager.context().close();
});
