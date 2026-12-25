import Image from 'next/image';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import hall from '@/assets/posters/hall.webp';

/** Giriş səhifələri zalın içindədir: solda forma, geniş ekranda sağda səhnə. */
export function AuthPage({ title, text, children }: { title: string; text?: string; children: ReactNode }) {
  const t = useTranslations('nav');
  return (
    <div className="grid min-h-svh lg:grid-cols-[minmax(30rem,1fr)_1.2fr]">
      <main className="flex flex-col px-5 py-3 sm:px-10">
        <Link href="/" className="display inline-flex min-h-11 items-center self-start text-2xl">{t('brand')}</Link>
        <div className="my-auto w-full max-w-md py-10">
          <h1 className="text-5xl">{title}</h1>
          {text && <p className="mt-4 text-lg">{text}</p>}
          <div className="mt-8">{children}</div>
        </div>
      </main>
      <div aria-hidden className="relative hidden lg:block"><Image src={hall} alt="" fill sizes="55vw" className="object-cover" preload /></div>
    </div>
  );
}
