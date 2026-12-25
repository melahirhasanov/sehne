import { Inject, Injectable } from '@nestjs/common';
import type { HomeInput, Localized, SiteSettings } from '@sehne/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

const none = (): Localized => ({ az: '', ru: '', en: '' });
const section = (kind: HomeInput['sections'][number]['kind']): HomeInput['sections'][number] => ({ kind, visible: true, title: none(), text: none(), button: none(), href: '', imageId: null });
type Settings = { site: SiteSettings; home: HomeInput };

/** Admin heç nə yazmayıbsa, sayt öz mətnləri ilə işləyir. */
const DEFAULTS: { [K in keyof Settings]: () => Settings[K] } = {
  site: () => ({ phone: '', email: '', address: none(), instagram: '', facebook: '', youtube: '', telegram: '', banner: { visible: false, text: none(), href: '' }, seo: { title: none(), description: none() }, maintenance: false, signer: { name: '', role: none() }, blockAfterDays: null }),
  home: () => ({ hero: { title: none(), text: none(), button: none(), imageId: null }, sections: [section('events'), section('courses'), section('wish'), section('archive')] }),
};

@Injectable()
export class SettingsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async get<K extends keyof Settings>(key: K, tx: Prisma.TransactionClient = this.prisma): Promise<Settings[K]> {
    const row = await tx.setting.findUnique({ where: { key } });
    return { ...DEFAULTS[key](), ...(row?.value as object | undefined) } as Settings[K];
  }

  async set<K extends keyof Settings>(key: K, value: Settings[K], tx: Prisma.TransactionClient) {
    await tx.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
  }
}
