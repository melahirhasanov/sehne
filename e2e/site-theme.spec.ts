import { expect, test } from './base';

test('Gündüz rejimi səhifə yenilənəndə və dil dəyişəndə saxlanılır', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Gündüz rejiminə keç' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-mode', 'light');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Gecə rejiminə keç' })).toBeVisible();
  await page.goto('/en');
  await page.getByRole('button', { name: 'Switch to dark mode' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-mode', 'dark');
});
