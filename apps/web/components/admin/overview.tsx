'use client';

import { formatAzn, type Overview, type Today } from '@sehne/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { api } from '@/lib/api';
import { useDates } from '@/lib/use-dates';
import { useLabels } from '@/lib/use-labels';
import { PageHead, Section, useCurrentUser } from '../shell';
import { Loadable } from '../ui/loadable';
import { Empty } from '../ui/table';

const row = 'flex min-h-12 items-center justify-between gap-4 border-b border-line py-2 hover:underline';
const TODO = { requests: '/admin/sorgular', applications: '/admin/kurs-muracietleri', wishes: '/admin/istekler', review: '/admin/sifarisler?status=REVIEW', refunds: '/admin/sifarisler?refund=requested', overdue: '/admin/maliyye/hesablar?state=overdue' } as const;
const TODAY = ['event.read', 'finance.read', 'journal.read', 'order.read', 'course.edit', 'request.manage'] as const;

function TodayPart({ data }: { data: Today }) {
  const t = useTranslations('admin.today');
  const { hours } = useDates();
  const me = useCurrentUser();
  const stats: [label: string, value: string, note?: string][] = [];
  if (data.sales) stats.push([t('tickets'), formatAzn(data.sales.tickets)], [t('courses'), formatAzn(data.sales.courses), data.sales.demo ? t('demo', { sum: formatAzn(data.sales.demo) }) : undefined]);
  if (data.students) stats.push([t('students'), String(data.students.active)], [t('attendance'), data.students.attendance === null ? '–' : `${data.students.attendance}%`, t('attendanceNote')]);
  const todo = (Object.keys(TODO) as (keyof typeof TODO)[]).filter((key) => data.todo[key]);
  return (
    <>
      {stats.length > 0 && <dl className="grid grid-cols-2 gap-x-6 gap-y-5 border-t border-line py-6 lg:grid-cols-4">{stats.map(([label, value, note]) => <div key={label}><dt>{label}</dt><dd className="display nums text-3xl">{value}</dd>{note && <dd className="text-muted">{note}</dd>}</div>)}</dl>}
      {data.events && (
        <Section title={t('events')}>
          {data.events.length ? <ul className="border-t border-line">{data.events.map((event) => <li key={event.id}><Link className={row} href={`/admin/tedbirler/${event.id}`}><span className="min-w-0 break-words"><span className="nums mr-4 text-muted">{hours(event)}</span>{event.title}</span><span className="nums shrink-0 text-muted">{t('arrived', { arrived: event.arrived, tickets: event.tickets })}</span></Link></li>)}</ul> : <p className="text-muted">{t('noEvents')}</p>}
        </Section>
      )}
      {data.lessons && (
        <Section title={t('lessons')}>
          {data.lessons.length ? <ul className="border-t border-line">{data.lessons.map((lesson) => { const text = <span className="min-w-0 break-words"><span className="nums mr-4 text-muted">{hours(lesson)}</span>{lesson.course}, {lesson.group}</span>; return <li key={lesson.id}>{me.permissions.includes('course.edit') ? <Link className={row} href={`/admin/kurslar/${lesson.courseId}/qrup/${lesson.groupId}`}>{text}</Link> : <div className="flex min-h-12 items-center border-b border-line py-2">{text}</div>}</li>; })}</ul> : <p className="text-muted">{t('noLessons')}</p>}
        </Section>
      )}
      <Section title={t('todo')}>
        {todo.length ? <ul className="border-t border-line">{todo.map((key) => <li key={key}><Link className={row} href={TODO[key]}><span>{t(`waiting.${key}`)}</span><span className="nums text-xl font-semibold">{data.todo[key]}</span></Link></li>)}</ul> : <p className="text-muted">{t('nothing')}</p>}
      </Section>
    </>
  );
}

export function AdminOverview() {
  const t = useTranslations('admin');
  const me = useCurrentUser();
  const { role } = useLabels();
  const canRead = me.permissions.includes('user.read');
  const overview = useQuery({ queryKey: ['overview'], queryFn: () => api<Overview>('/admin/overview'), enabled: canRead });
  const canToday = TODAY.some((permission) => me.permissions.includes(permission));
  const today = useQuery({ queryKey: ['today'], queryFn: () => api<Today>('/admin/today'), enabled: canToday, refetchInterval: 60_000 });
  return (
    <>
      <PageHead title={t('hello', { name: me.name })} />
      {/* Yüklənəndə yer saxlanır ki, aşağıdakı bölmələr tullanmasın. */}
      {canToday && <div className={today.isPending ? 'min-h-svh' : undefined}><Loadable query={today}>{(data) => <TodayPart data={data} />}</Loadable></div>}
      {me.permissions.includes('event.read') && (
        <Section title={t('eventsWork')}>
          <ul className="border-t border-line">
            <li><Link className={row} href="/admin/tedbirler">{t('eventsAll')}</Link></li>
            <li><Link className={row} href="/admin/tedbirler?state=draft">{t('eventsDraft')}</Link></li>
            {me.permissions.includes('guest.edit') && <li><Link className={row} href="/admin/qonaqlar">{t('guestsAll')}</Link></li>}
            {me.permissions.includes('meeting.run') && <li><Link className={row} href="/admin/gorusler">{t('meetingsOpen')}</Link></li>}
          </ul>
        </Section>
      )}
      {me.permissions.includes('course.edit') && <Section title={t('coursesWork')}><ul className="border-t border-line"><li><Link className={row} href="/admin/kurslar">{t('coursesAll')}</Link></li></ul></Section>}
      {(me.permissions.includes('order.read') || me.permissions.includes('ticket.checkin') || me.permissions.includes('signing.run')) && (
        <Section title={t('ticketWork')}>
          <ul className="border-t border-line">
            {me.permissions.includes('ticket.checkin') && <li><Link className={row} href="/admin/giris">{t('openCheckin')}</Link></li>}
            {me.permissions.includes('signing.run') && <li><Link className={row} href="/admin/imza">{t('openQueue')}</Link></li>}
            {me.permissions.includes('order.read') && (
              <>
                <li><Link className={row} href="/admin/sifarisler">{t('ordersAll')}</Link></li>
              </>
            )}
          </ul>
        </Section>
      )}
      {me.permissions.includes('finance.read') && <Section title={t('moneyWork')}><ul className="border-t border-line"><li><Link className={row} href="/admin/maliyye">{t('financeOpen')}</Link></li><li><Link className={row} href="/admin/hesabatlar">{t('reportsOpen')}</Link></li></ul></Section>}
      {me.permissions.includes('content.edit') && <Section title={t('siteWork')}><ul className="border-t border-line"><li><Link className={row} href="/admin/ana-sehife">{t('homeOpen')}</Link></li><li><Link className={row} href="/admin/sehifeler">{t('pagesOpen')}</Link></li><li><Link className={row} href="/admin/sayt">{t('siteOpen')}</Link></li></ul></Section>}
      {!me.permissions.length && <Empty title={t('noAccess')} text={t('noAccessText', { role: me.roles.map(role).join(', ') })} />}
      {canRead && (
        <Loadable query={overview}>
          {(data) => (
            <>
              <Section title={t('accounts')}>
                <ul className="border-t border-line">{(['active', 'invited', 'blocked'] as const).map((status) => <li key={status}><Link className={row} href={`/admin/istifadeciler?status=${status}`}><span>{t(`status.${status}`)}</span><span className="nums text-xl font-semibold">{data[status]}</span></Link></li>)}</ul>
              </Section>
              <Section title={t('byRole')}>
                <ul className="border-t border-line">{data.byRole.map((item) => <li key={item.role}><Link className={row} href={`/admin/istifadeciler?role=${item.role}`}><span>{role(item.role)}</span><span className="nums text-xl font-semibold">{item.users}</span></Link></li>)}</ul>
              </Section>
            </>
          )}
        </Loadable>
      )}
    </>
  );
}
