import { afterEach, expect, it, vi } from 'vitest';
import { loadEnv } from '../src/config/env.js';
import { MailService } from '../src/mail/mail.service.js';

afterEach(() => vi.unstubAllGlobals());
const mail = () => new MailService({ ...loadEnv(), SMTP_URL: undefined, BREVO_API_KEY: 'acar', MAIL_FROM: 'Səhnə <bizim@sehne.test>' });
const letter = { to: 'qonaq@sehne.test', subject: 'Bilet', text: 'Salam', attachments: [{ filename: 'bilet.pdf', content: Buffer.from('pdf') }] };

it('SMTP olmayanda məktub və əlavəsi Brevo-ya https ilə gedir', async () => {
  const send = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => new Response('{}', { status: 201 }));
  vi.stubGlobal('fetch', send);
  await mail().send(letter);
  const [url, init] = send.mock.calls[0]!;
  expect(url).toBe('https://api.brevo.com/v3/smtp/email');
  expect(init.headers).toMatchObject({ 'api-key': 'acar' });
  expect(JSON.parse(init.body as string)).toEqual({ sender: { name: 'Səhnə', email: 'bizim@sehne.test' }, to: [{ email: 'qonaq@sehne.test' }], subject: 'Bilet', textContent: 'Salam', attachment: [{ name: 'bilet.pdf', content: Buffer.from('pdf').toString('base64') }] });
});

it('Brevo rədd etsə, xəta qalxır ki, növbə məktubu sonra yenidən göndərsin', async () => {
  vi.stubGlobal('fetch', async () => new Response('', { status: 401 }));
  await expect(mail().send(letter)).rejects.toThrow('401');
});
