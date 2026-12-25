import { createHash } from 'node:crypto';
import { access, mkdir, open, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { Inject, Injectable } from '@nestjs/common';
import { ENV, type Env } from '../config/env.js';

/** Cloudinary-nin pulsuz planında bir fayl 10 MB-dan böyük ola bilmir, ona görə fayl hissələrə bölünür. */
const PART = 8 * 1024 * 1024;
const TIMEOUT = 60_000;
/** Səbəbi Cloudinary başlıqda yazır. İçində açar olmur. */
const refused = async (what: string, answer: Response) => new Error(`Cloudinary faylı ${what}: ${answer.status} ${answer.headers.get('x-cld-error') ?? (await answer.text().catch(() => '')).slice(0, 300)}`);

/**
 * Yüklənən faylların yeri. CLOUDINARY_URL boşdursa, yalnız MEDIA_DIR. Doludursa, əsas nüsxə Cloudinary-dədir,
 * MEDIA_DIR isə keşdir: diski müvəqqəti olan serverdə (Render) silinən fayl ilk açılışda geri gətirilir.
 * Cloudinary-də fayllar "authenticated" saxlanır, istifadəçi onları yalnız saytın öz icazə yoxlamasından keçib alır.
 */
@Injectable()
export class FileStore {
  readonly dir: string;
  private readonly cloud?: { api: string; key: string; secret: string };
  private readonly loading = new Map<string, Promise<boolean>>();

  constructor(@Inject(ENV) env: Env) {
    this.dir = resolve(env.MEDIA_DIR);
    if (env.CLOUDINARY_URL) {
      const url = new URL(env.CLOUDINARY_URL);
      this.cloud = { api: `${env.CLOUDINARY_API}/v1_1/${url.hostname}/raw`, key: decodeURIComponent(url.username), secret: decodeURIComponent(url.password) };
    }
  }

  path(name: string) {
    return join(this.dir, name);
  }

  async save(name: string, data: Buffer) {
    await mkdir(dirname(this.path(name)), { recursive: true });
    await writeFile(this.path(name), data);
    try {
      await this.push(name);
    } catch (error) {
      await rm(this.path(name), { force: true });
      throw error;
    }
  }

  /** Diskdəki faylı Cloudinary-yə göndərir. Birinci hissənin əvvəlindəki 4 bayt hissələrin sayıdır. */
  async push(name: string) {
    if (!this.cloud) return;
    const file = await open(this.path(name), 'r');
    try {
      const { size } = await file.stat();
      const parts = Math.max(1, Math.ceil(size / PART));
      // Sayı daşıyan birinci hissə sonda gedir: yarımçıq yükləmə tam fayl kimi görünmür.
      for (let index = parts - 1; index >= 0; index--) {
        const data = Buffer.alloc(Math.min(PART, size - index * PART));
        await file.read(data, 0, data.length, index * PART);
        const count = Buffer.alloc(4);
        count.writeUInt32BE(parts);
        const form = new FormData();
        for (const [key, value] of Object.entries(this.signed({ public_id: this.id(name, index), type: 'authenticated', overwrite: 'true' }))) form.set(key, value);
        form.set('file', new Blob(index ? [data] : [count, data]), 'fayl.dat');
        const answer = await fetch(`${this.cloud.api}/upload`, { method: 'POST', body: form, signal: AbortSignal.timeout(TIMEOUT) });
        if (!answer.ok) throw await refused('qəbul etmədi', answer);
      }
    } finally {
      await file.close();
    }
  }

  /** Fayl diskdə varsa və ya Cloudinary-dən gətirildisə, true. Eyni faylı eyni anda istəyənlər bir yükləməni gözləyir. */
  async ready(name: string, known: () => Promise<boolean> = async () => true): Promise<boolean> {
    if (await access(this.path(name)).then(() => true, () => false)) return true;
    if (!this.cloud || !(await known())) return false;
    let task = this.loading.get(name);
    if (!task) {
      task = this.pull(name).finally(() => this.loading.delete(name));
      this.loading.set(name, task);
    }
    return task;
  }

  private async pull(name: string): Promise<boolean> {
    const first = await this.part(name, 0);
    if (!first || first.length < 4) return false;
    const target = this.path(name);
    await mkdir(dirname(target), { recursive: true });
    const file = await open(`${target}.part`, 'w');
    try {
      await file.write(first, 4);
      for (let index = 1; index < first.readUInt32BE(); index++) {
        const data = await this.part(name, index);
        if (!data) throw new Error(`Cloudinary-də faylın ${index}-ci hissəsi yoxdur`);
        await file.write(data);
      }
      await file.close();
      await rename(`${target}.part`, target);
    } catch (error) {
      await file.close().catch(() => undefined);
      await rm(`${target}.part`, { force: true });
      throw error;
    }
    return true;
  }

  private async part(name: string, index: number): Promise<Buffer | null> {
    const query = new URLSearchParams(this.signed({ public_id: this.id(name, index), type: 'authenticated' }));
    const answer = await fetch(`${this.cloud!.api}/download?${query}`, { signal: AbortSignal.timeout(TIMEOUT) });
    if (answer.status === 404) return null;
    if (!answer.ok) throw await refused('vermədi', answer);
    return Buffer.from(await answer.arrayBuffer());
  }

  async remove(name: string) {
    if (this.cloud) {
      const size = await stat(this.path(name)).then((info) => info.size, () => null);
      const parts = size === null ? ((await this.part(name, 0))?.readUInt32BE() ?? 0) : Math.max(1, Math.ceil(size / PART));
      for (let index = 0; index < parts; index++) {
        const answer = await fetch(`${this.cloud.api}/destroy`, { method: 'POST', body: new URLSearchParams(this.signed({ public_id: this.id(name, index), type: 'authenticated', invalidate: 'true' })), signal: AbortSignal.timeout(TIMEOUT) });
        if (!answer.ok) throw await refused('silmədi', answer);
      }
    }
    await rm(this.path(name), { force: true });
  }

  /** Cloudinary "raw" faylın adında uzantı tələb edir. Əsl uzantı yazılmır: bəzi tipləri (PDF) ona görə bağlayır. */
  private id(name: string, index: number) {
    return `sehne/${name.replace(/\.[a-z]+$/, '')}-${index}.dat`;
  }
  private signed(params: Record<string, string>): Record<string, string> {
    const all: Record<string, string> = { ...params, timestamp: String(Math.floor(Date.now() / 1000)) };
    const text = Object.keys(all).sort().map((key) => `${key}=${all[key]}`).join('&');
    return { ...all, api_key: this.cloud!.key, signature: createHash('sha1').update(text + this.cloud!.secret).digest('hex') };
  }
}
