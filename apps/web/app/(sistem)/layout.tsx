import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { Providers } from '@/components/providers';
import { themeStyle } from '@/lib/theme';
import { fontVariables } from '../fonts';
import '../globals.css';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('meta');
  return { title: { default: t('title'), template: `%s | ${t('brand')}` }, robots: { index: false } };
}

export default function SystemLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="az" className={fontVariables} data-scroll-behavior="smooth">
      <body className="theme" style={themeStyle('dark')}><NextIntlClientProvider><Providers>{children}</Providers></NextIntlClientProvider></body>
    </html>
  );
}
