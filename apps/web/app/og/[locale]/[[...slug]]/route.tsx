import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { hasLocale } from 'next-intl';
import { ImageResponse } from 'next/og';
import { SITE_MESSAGES } from '@/i18n/messages';
import { routing } from '@/i18n/routing';
import { bakuDate } from '@/lib/baku-date';
import { getEvent } from '@/lib/site-api';
import { TOKENS } from '@/lib/theme';

const asset = (name: string) => readFile(join(process.cwd(), 'assets', name));
const files = Promise.all([asset('og.jpg'), asset('fonts/og-display.ttf')]);

/** Link paylaşılanda görünən şəkil: afişa kimi ad, tarix və yer. */
export async function GET(_request: Request, { params }: RouteContext<'/og/[locale]/[[...slug]]'>) {
  const { locale, slug = [] } = await params;
  if (!hasLocale(routing.locales, locale) || slug.length > 1) return new Response(null, { status: 404 });
  const site = SITE_MESSAGES[locale];
  const event = slug[0] ? await getEvent(slug[0], locale) : null;
  if (slug[0] && !event) return new Response(null, { status: 404 });
  const [poster, font] = await files;
  const date = event && bakuDate(event.startsAt);
  const title = event?.title ?? site.home.title;
  const line = event && date ? [`${date.day} ${site.months[date.month]} ${date.year}, ${date.time}`, event.cancelled ? site.event.cancelled : (event.venue?.name ?? site.event.formats.ONLINE)].join('. ') : site.nav.place;
  const { bg, ink, accent } = TOKENS.dark;
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'flex-end', color: ink, fontFamily: 'Display' }}>
        {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- şəkil generatoru next/image tanımır */}
        <img src={`data:image/jpeg;base64,${poster.toString('base64')}`} width={1200} height={630} style={{ position: 'absolute', inset: 0 }} />
        <div style={{ display: 'flex', flexDirection: 'column', width: '100%', background: bg, padding: '36px 56px 44px' }}>
          <div style={{ display: 'block', fontSize: title.length > 60 ? 58 : title.length > 28 ? 80 : 112, lineHeight: 1.05, letterSpacing: '-0.02em', lineClamp: 2 }}>{title}</div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 20, fontSize: 38, color: accent }}><span>{line}</span>{event && <span>{site.nav.brand}</span>}</div>
        </div>
      </div>
    ),
    { width: 1200, height: 630, fonts: [{ name: 'Display', data: font, weight: 800 }], headers: { 'Cache-Control': 'public, max-age=3600' } },
  );
}
