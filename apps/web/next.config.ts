import { join } from 'node:path';
import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';
import { contentPolicy } from './lib/csp';

const api = `http://127.0.0.1:${process.env.API_PORT ?? 4000}`;

const config: NextConfig = {
  turbopack: { root: join(import.meta.dirname, '../..') },
  poweredByHeader: false,
  // İki kök tərtibat var (sayt və sistem), ümumi 404 ayrıca fayldadır.
  experimental: { globalNotFound: true },
  rewrites: async () => [{ source: '/api/:path*', destination: `${api}/api/:path*` }],
  headers: async () => [
    {
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), display-capture=(self), geolocation=(), payment=()' },
        // Dev rejimi eval və ws istifadə edir, ona görə siyasət yalnız istehsal yığımındadır. LIVEKIT_URL build zamanı oxunur.
        ...(process.env.NODE_ENV === 'production' ? [{ key: 'Content-Security-Policy', value: contentPolicy(process.env.LIVEKIT_URL) }] : []),
        ...(process.env.DEMO_SITE === 'true' ? [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] : []),
        ...(process.env.WEB_ORIGIN?.startsWith('https://') ? [{ key: 'Strict-Transport-Security', value: 'max-age=31536000' }] : []),
      ],
    },
  ],
};

export default createNextIntlPlugin('./i18n/request.ts')(config);
