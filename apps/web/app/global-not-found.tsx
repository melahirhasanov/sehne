import type { Metadata } from 'next';
import site from '@/messages/site/az.json';
import { themeStyle } from '@/lib/theme';
import { fontVariables } from './fonts';
import './globals.css';

export const metadata: Metadata = { title: `${site.notFound.title} | ${site.meta.brand}` };

/** Admin və kabinet daxilində olmayan ünvanlar. */
export default function GlobalNotFound() {
  return (
    <html lang="az" className={fontVariables}>
      <body className="theme" style={themeStyle('dark')}>
        <main className="px-5 py-20 sm:px-10">
          <h1 className="text-5xl sm:text-7xl">{site.notFound.title}</h1>
          <p className="mt-5 max-w-[52ch] text-lg">{site.notFound.text}</p>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- bu səhifə tərtibatdan kənardadır, tam yüklənmə lazımdır */}
          <a href="/" className="mt-8 inline-flex min-h-12 items-center bg-accent px-6 font-semibold text-on-accent">{site.notFound.home}</a>
        </main>
      </body>
    </html>
  );
}
