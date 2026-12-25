import { expect, PHONE, personPage, test } from './base';

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toLocaleString('sv', { timeZone: 'Asia/Baku' }).slice(0, 16).replace(' ', 'T');

test('kurs: müəllim tapşırıq verir, şagird təhvil verir, qiymət valideynə çatır', async ({ browser }) => {
  const teacher = await personPage(browser, 'muellim');
  await teacher.goto('/muellim');
  await teacher.getByRole('link', { name: /B1 axşam qrupu.*\d şagird/ }).click();
  await teacher.getByRole('link', { name: 'Tapşırıqlar', exact: true }).click();
  await teacher.getByRole('link', { name: 'Tapşırıq yarat' }).click();
  await teacher.getByLabel('Ad', { exact: true }).fill('E2E hesabat');
  await teacher.getByLabel('Tapşırığın mətni').fill('Üç cümlə yaz');
  await teacher.getByLabel('Son tarix').fill(inDays(3));
  await teacher.getByLabel('Maksimum bal').fill('20');
  await teacher.getByRole('button', { name: 'Qrupa göndər' }).click();
  await expect(teacher.getByRole('heading', { name: 'Cavablar' })).toBeVisible();

  const student = await personPage(browser, 'sagird', PHONE);
  await student.goto('/sagird');
  await student.getByRole('link', { name: 'E2E hesabat' }).first().click();
  await student.getByLabel('Cavab', { exact: true }).fill('I have written three sentences.');
  await student.getByRole('button', { name: 'Təhvil ver' }).click();
  await expect(student.getByText('İş göndərildi.')).toBeVisible();

  await teacher.reload();
  await teacher.getByRole('link', { name: 'Aysel Şagird' }).click();
  await expect(teacher.getByText('I have written three sentences.')).toBeVisible();
  await teacher.getByLabel('Bal, ən çox 20').fill('18,5');
  await teacher.getByRole('button', { name: 'Qiyməti saxla' }).click();
  await expect(teacher.getByText('Qiymət yadda saxlandı')).toBeVisible();

  await student.reload();
  await expect(student.getByText('92,5 / 100')).toBeVisible();

  const parent = await personPage(browser, 'valideyn', PHONE);
  await parent.goto('/valideyn');
  await parent.getByRole('link', { name: 'Aysel Şagird' }).first().click();
  await parent.getByRole('link', { name: /B1 axşam qrupu/ }).click();
  await expect(parent.getByText('E2E hesabat')).toBeVisible();
  for (const page of [teacher, student, parent]) await page.context().close();
});

test('quiz: şagird başlayır, cavab verir, təhvil verir', async ({ browser }) => {
  const student = await personPage(browser, 'sagird2', PHONE);
  await student.goto('/sagird');
  await student.getByRole('link', { name: 'Quiz: Present Perfect' }).first().click();
  await student.getByRole('button', { name: 'Başla', exact: true }).click();
  await expect(student.getByText(/Sual 1 \/ 7/)).toBeVisible();
  for (let next = 2; next <= 7; next++) {
    await student.getByRole('button', { name: 'Növbəti', exact: true }).click();
    await expect(student.getByText(new RegExp(`Sual ${next} / 7`))).toBeVisible();
  }
  await student.getByRole('button', { name: 'Təhvil ver' }).click();
  await student.getByRole('dialog').getByRole('button', { name: 'Təhvil ver' }).click();
  await expect(student.getByText(/ \/ 7/).first()).toBeVisible();
  await expect(student.getByRole('button', { name: 'Təhvil ver' })).toHaveCount(0);
  await student.context().close();
});
