import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/seo';

/** Domen işə düşəndə WEB_ORIGIN dəyişir, ünvan ondan götürülür. Sistem səhifələrində ayrıca noindex var. */
export const dynamic = 'force-dynamic';

export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: '*', allow: ['/', '/api/v1/media/'], disallow: '/api/' }, sitemap: `${SITE_URL}/sitemap.xml` };
}
