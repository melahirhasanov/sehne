import type { Metadata } from 'next';

/** Ünvanın özü açardır: axtarışa düşməsin, başqa sayta Referer kimi getməsin. */
export const privatePage = (title: string): Metadata => ({ title, robots: { index: false, follow: false }, referrer: 'no-referrer' });
