import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Inject, Injectable } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import { ENV, type Env } from '../config/env.js';

const TEXT = {
  INVITE: {
    subject: 'Səhnə hesabın hazırdır',
    lines: ['Sənin üçün Səhnə hesabı yaradıldı. Şifrəni təyin et və daxil ol:', 'Link 7 gün işləyir. Bu məktubu gözləmirdinsə, nəzərə alma.'],
  },
  RESET: {
    subject: 'Yeni şifrə təyin et',
    lines: ['Şifrəni yeniləmək üçün linki aç:', 'Link 1 saat işləyir. Bunu sən istəməmisənsə, heç nə etmə, şifrən dəyişmir.'],
  },
} as const;

@Injectable()
export class MailService {
  private readonly transport: Transporter | null;

  constructor(@Inject(ENV) private readonly env: Env) {
    this.transport = env.SMTP_URL ? createTransport(env.SMTP_URL) : null;
  }

  async sendLink(kind: keyof typeof TEXT, to: { name: string; email: string }, token: string) {
    const { subject, lines } = TEXT[kind];
    // Açar # işarəsindən sonradır: server jurnallarına və Referer başlığına düşmür.
    const link = `${this.env.WEB_ORIGIN}/sifre/yeni#${token}`;
    const text = [`Salam, ${to.name}!`, lines[0], link, lines[1]].join('\n\n');
    await this.send({ to: to.email, subject, text });
  }

  async send({ to, subject, text, attachments = [] }: { to: string; subject: string; text: string; attachments?: { filename: string; content: Buffer }[] }) {
    if (this.transport) {
      await this.transport.sendMail({ from: this.env.MAIL_FROM, to, subject, text, attachments });
      return;
    }
    if (this.env.BREVO_API_KEY) {
      const [, name = 'Səhnə', email = this.env.MAIL_FROM] = /^\s*"?(.*?)"?\s*<(.+)>\s*$/.exec(this.env.MAIL_FROM) ?? [];
      const answer = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'api-key': this.env.BREVO_API_KEY, 'content-type': 'application/json' },
        body: JSON.stringify({ sender: { name, email }, to: [{ email: to }], subject, textContent: text, ...(attachments.length ? { attachment: attachments.map((item) => ({ name: item.filename, content: item.content.toString('base64') })) } : {}) }),
        signal: AbortSignal.timeout(20_000),
      });
      if (!answer.ok) throw new Error(`Brevo məktubu qəbul etmədi: ${answer.status}`);
      return;
    }
    await mkdir(this.env.MAIL_DIR, { recursive: true });
    const name = `${new Date().toISOString().replace(/[:.]/g, '-')}-${randomUUID().slice(0, 4)}`;
    const files = attachments.map((item) => `${name}-${item.filename}`);
    await Promise.all(attachments.map((item, index) => writeFile(join(this.env.MAIL_DIR, files[index]!), item.content)));
    await writeFile(join(this.env.MAIL_DIR, `${name}.txt`), [`Kimə: ${to}\nMövzu: ${subject}`, text, ...files.map((file) => `Əlavə: ${file}`)].join('\n\n') + '\n');
  }
}
