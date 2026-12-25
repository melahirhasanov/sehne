'use client';

import type { Area, Me, Permission } from '@sehne/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Bell, LogOut, Moon, Sun } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { createContext, type ReactNode, useContext, useEffect, useState } from 'react';
import { messageOf } from '@/lib/form';
import { useMode } from '@/lib/mode';
import { destination, HOME, logout, useMe } from '@/lib/session';
import { api } from '@/lib/api';
import { themeStyle } from '@/lib/theme';
import { AdminSearch } from './admin/search';
import { useUnread } from './cabinet/notices';
import { Button } from './ui/button';
import { Loading } from './ui/loadable';
import { Notice } from './ui/notice';

const MeContext = createContext<Me | null>(null);
/** Yalnız Shell içində: giriş etmiş istifadəçi. */
export function useCurrentUser(): Me {
  const me = useContext(MeContext);
  if (!me) throw new Error('useCurrentUser yalnız Shell içində işləyir');
  return me;
}

/** Bir işin səhifələri yan-yana durur, işçi yalnız icazəsi olanları görür. */
const ADMIN_LINKS = [
  ['/admin/tedbirler', 'events', 'event.read'],
  ['/admin/sifarisler', 'orders', 'order.read'],
  ['/admin/promo', 'promos', 'ticket.edit'],
  ['/admin/giris', 'checkin', 'ticket.checkin'],
  ['/admin/imza', 'queues', 'signing.run'],
  ['/admin/gorusler', 'meetings', 'meeting.run'],
  ['/admin/sorgular', 'requests', 'request.manage'],
  ['/admin/istekler', 'wishes', 'request.manage'],
  ['/admin/kurslar', 'courses', 'course.edit'],
  ['/admin/kurs-muracietleri', 'applications', 'course.edit'],
  ['/admin/maliyye', 'finance', 'finance.read'],
  ['/admin/hesabatlar', 'reports', 'finance.read', 'journal.read', 'order.read'],
  ['/admin/elanlar', 'broadcasts', 'notice.send'],
  ['/admin/ana-sehife', 'home', 'content.edit'],
  ['/admin/sehifeler', 'pages', 'content.edit'],
  ['/admin/sayt', 'site', 'content.edit'],
  ['/admin/qonaqlar', 'guests', 'guest.edit'],
  ['/admin/mekanlar', 'venues', 'venue.edit'],
  ['/admin/tipler', 'types', 'venue.edit'],
  ['/admin/istifadeciler', 'users', 'user.read'],
  ['/admin/rollar', 'roles', 'role.manage'],
  ['/admin/sebet', 'trash', 'event.delete', 'guest.edit', 'venue.edit', 'ticket.edit', 'content.edit'],
  ['/admin/jurnal', 'audit', 'audit.read'],
] as const satisfies readonly [string, string, ...(Permission | 'role.manage')[]][];

/** Admin başqasının hesabına baxır: heç nə dəyişə bilməz, bunu hər səhifədə görür. */
function Viewing({ me }: { me: Me }) {
  const t = useTranslations('shell');
  const queries = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  if (!me.viewer) return null;
  const stop = async () => {
    try {
      await api('/auth/view-as', { method: 'DELETE' });
      queries.clear();
      // Tam yüklənmə bilərəkdəndir: yaddaşda baxılan hesabın məlumatı qalmır.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign(`/admin/istifadeciler/${me.id}`);
    } catch (reason) {
      setError(messageOf(reason));
    }
  };
  return <div role="region" aria-label={t('viewing')} className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 bg-accent px-5 py-2 font-medium text-on-accent sm:px-10"><p>{t('viewingAs', { name: me.name })}{error && ` ${error}`}</p><button type="button" className="min-h-11 font-semibold underline underline-offset-4 outline-offset-2 hover:no-underline focus-visible:outline-3 focus-visible:outline-on-accent" onClick={() => void stop()}>{t('stopViewing')}</button></div>;
}

/** area verilməsə, girmiş hər kəs üçündür. Əsl qoruma API-dədir, bura yalnız düzgün səhifəni göstərir. */
export function Shell({ area, children }: { area?: Area; children: ReactNode }) {
  const t = useTranslations('shell');
  const common = useTranslations('common');
  const [mode, setMode] = useMode();
  const router = useRouter();
  const pathname = usePathname();
  const { data: me, error, refetch } = useMe();
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const unread = useUnread(me?.state === 'ready');
  const allowed = me?.state === 'ready' && (!area || me.areas.includes(area));

  useEffect(() => {
    if (me === undefined || allowed) return;
    router.replace(me?.state === 'ready' ? destination(me.areas) : `/daxil-ol?next=${encodeURIComponent(pathname + window.location.search)}`);
  }, [me, allowed, pathname, router]);

  if (!allowed) {
    return (
      <main className="theme grid min-h-svh place-items-center p-6" style={themeStyle(mode)}>
        {me === undefined && error ? <div className="grid gap-4"><Notice tone="bad">{messageOf(error)}</Notice><Button variant="secondary" onClick={() => void refetch()}>{common('retry')}</Button></div> : <Loading />}
      </main>
    );
  }

  const admin = me.areas.includes('admin');
  const links = [
    ...(area === 'admin' || (!area && admin)
      ? [
          { href: '/admin', label: t('overview') },
          ...ADMIN_LINKS.filter(([, , ...needs]) => needs.some((item) => me.permissions.includes(item))).map(([href, label]) => ({ href, label: t(label) })),
        ]
      : []),
    ...me.areas.filter((item) => item !== 'admin' || (area && area !== 'admin')).flatMap((item) => [{ href: HOME[item], label: t(item) }, ...(item === 'teacher' && area === 'teacher' ? [{ href: '/muellim/suallar', label: t('bank') }] : []), ...(item === 'student' && area !== 'teacher' ? [{ href: '/sagird/nailiyyetler', label: t('progress') }] : [])]),
    ...(me.areas.includes('student') || me.areas.includes('parent') ? [{ href: '/odenisler', label: t('invoices') }] : []),
    { href: '/bildirisler', label: t('notices') },
    { href: '/hesab', label: t('account') },
  ];
  const inside = (href: string) => (href === '/admin' ? pathname === href : pathname === href || pathname.startsWith(`${href}/`));
  /** "Sual bankı" müəllim kabinetinin içindədir: ən uzun uyğun ünvan aktivdir. */
  const current = links.map((link) => link.href).filter(inside).sort((a, b) => b.length - a.length)[0];

  return (
    <MeContext value={me}>
      <div className="theme min-h-svh lg:grid lg:grid-cols-[16rem_1fr]" style={themeStyle(mode)}>
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:bg-accent focus:px-4 focus:py-3 focus:text-on-accent">{t('skip')}</a>
        <header className="border-b border-line bg-surface lg:sticky lg:top-0 lg:flex lg:h-svh lg:flex-col lg:overflow-y-auto lg:border-r lg:border-b-0">
          <div className="flex items-center justify-between gap-3 px-5 py-3 lg:block lg:py-6">
            <Link href="/" className="display inline-flex min-h-11 items-center text-2xl">{t('brand')}</Link>
            <p className="min-w-0 truncate text-muted lg:mt-2">{me.name}</p>
          </div>
          {admin && (area === 'admin' || !area) && <div className="px-2"><AdminSearch /></div>}
          <nav aria-label={t('label')} className="flex overflow-x-auto px-2 lg:grid lg:shrink-0 lg:overflow-visible lg:px-0">
            {links.map(({ href, label }) => (
              <Link key={href} href={href} aria-current={href === current ? 'page' : undefined} className="relative inline-flex min-h-12 shrink-0 items-center px-3 font-medium -outline-offset-3 hover:underline aria-[current=page]:bg-accent aria-[current=page]:text-on-accent aria-[current=page]:no-underline lg:px-5">{label}{href === '/bildirisler' && unread > 0 && <span className="nums ml-2 inline-flex items-center gap-1 font-semibold"><Bell aria-hidden className="size-4" /><span className="sr-only">{t('unread')} </span>{unread}</span>}</Link>
            ))}
          </nav>
          <div className="flex flex-wrap px-2 lg:mt-auto lg:grid lg:justify-items-start lg:pb-4">
            <Button variant="quiet" onClick={() => setMode(mode === 'dark' ? 'light' : 'dark')}>
              {mode === 'dark' ? <Sun aria-hidden className="size-5" /> : <Moon aria-hidden className="size-5" />}{mode === 'dark' ? t('light') : t('dark')}
            </Button>
            <Button variant="quiet" onClick={() => void logout().catch((reason: unknown) => setLogoutError(messageOf(reason)))}><LogOut aria-hidden className="size-5" />{t('logout')}</Button>
            {logoutError && <Notice tone="bad" className="mx-3">{logoutError}</Notice>}
          </div>
        </header>
        <div className="min-w-0"><Viewing me={me} /><main id="main" tabIndex={-1} className="min-w-0 px-5 py-8 outline-none sm:px-10 lg:py-12"><div className="max-w-6xl">{children}</div></main></div>
      </div>
    </MeContext>
  );
}

export function PageHead({ title, text, children }: { title: string; text?: string; children?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
      <div><h1 className="text-4xl break-words sm:text-5xl">{title}</h1>{text && <p className="mt-3 max-w-[60ch] text-lg text-muted">{text}</p>}</div>
      {children}
    </div>
  );
}
export function Section({ title, text, children }: { title: string; text?: string; children: ReactNode }) {
  return (
    <section className="grid gap-5 border-t border-line py-8 xl:grid-cols-[16rem_1fr] xl:gap-10">
      <div><h2 className="text-2xl">{title}</h2>{text && <p className="mt-2 text-muted">{text}</p>}</div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}
