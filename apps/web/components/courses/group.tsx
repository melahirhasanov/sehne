'use client';

import type { FeedPost, GroupHome, LessonRow, MaterialRow, Paged } from '@sehne/shared';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { createContext, type FormEvent, type ReactNode, useContext, useState } from 'react';
import { api } from '@/lib/api';
import { messageOf } from '@/lib/form';
import { useCourse } from '@/lib/use-course';
import { useLabels } from '@/lib/use-labels';
import { BackLink } from '../admin/form-parts';
import { PageHead } from '../shell';
import { ArchiveVideo } from '../site/archive-media';
import { Button } from '../ui/button';
import { Confirm } from '../ui/confirm';
import { TextField } from '../ui/field';
import { Loadable } from '../ui/loadable';
import { Notice } from '../ui/notice';
import { Pager } from '../ui/pager';
import { Empty } from '../ui/table';
import { Files } from './files';
import { LessonItem, LIST, LongText, Tabs } from './parts';

const GroupContext = createContext<GroupHome | null>(null);
/** Yalnız GroupFrame içində. */
export function useGroup(): GroupHome {
  const group = useContext(GroupContext);
  if (!group) throw new Error('useGroup yalnız GroupFrame içində işləyir');
  return group;
}

export function GroupFrame({ id, area, children }: { id: string; area: 'muellim' | 'sagird'; children: ReactNode }) {
  const { t } = useCourse();
  const query = useQuery({ queryKey: ['group', id], queryFn: () => api<GroupHome>(`/groups/${id}`) });
  const base = `/${area}/qrup/${id}`;
  const tabs = [
    { href: base, label: t('tabs.feed') },
    { href: `${base}/dersler`, label: t('tabs.lessons') },
    { href: `${base}/materiallar`, label: t('tabs.materials') },
    { href: `${base}/tapsiriqlar`, label: t('tabs.works') },
    ...(area === 'muellim'
      ? [{ href: `${base}/jurnal`, label: t('tabs.journal') }, { href: `${base}/sagirdler`, label: t('tabs.students') }, { href: `${base}/qayda`, label: t('tabs.policy') }]
      : [{ href: `${base}/qiymetler`, label: t('tabs.grades') }]),
  ];
  return (
    <>
      <BackLink href={`/${area}`}>{t(area === 'muellim' ? 'toTeacher' : 'toStudent')}</BackLink>
      <Loadable query={query}>
        {(group) => (
          <GroupContext value={group}>
            <PageHead title={group.name} text={[group.course, group.teachers.join(', ')].filter(Boolean).join('. ')} />
            {group.archived && <Notice className="mb-6">{t('archived')}</Notice>}
            <Tabs label={t('groupMenu')} items={tabs} />
            {children}
          </GroupContext>
        )}
      </Loadable>
    </>
  );
}

/** Lent, şərh və elan üçün bir sahəlik forma. */
function Composer({ label, submit, initial = '', max, onSend, onCancel }: { label: string; submit: string; initial?: string; max: number; onSend: (text: string) => Promise<unknown>; onCancel?: () => void }) {
  const { t } = useCourse();
  const [text, setText] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (!text.trim()) return setError(t('writeText'));
    setBusy(true);
    setError(null);
    try {
      await onSend(text);
      setText('');
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form noValidate className="grid gap-3" onSubmit={(event) => void send(event)}>
      <TextField label={label} rows={2} maxLength={max} autoFocus={Boolean(onCancel)} value={text} error={error ?? undefined} onChange={(event) => { setText(event.target.value); setError(null); }} />
      <div className="flex flex-wrap gap-3"><Button type="submit" variant={max > 1000 ? 'primary' : 'secondary'} loading={busy}>{submit}</Button>{onCancel && <Button variant="quiet" onClick={onCancel}>{t('close')}</Button>}</div>
    </form>
  );
}

function Post({ post, reload }: { post: FeedPost; reload: () => Promise<unknown> }) {
  const { t } = useCourse();
  const group = useGroup();
  const { dateTime } = useLabels();
  const [mode, setMode] = useState<'view' | 'edit' | 'comment'>('view');
  const done = async (work: Promise<unknown>) => { await work; await reload(); setMode('view'); };
  const teacher = group.role === 'teacher';
  return (
    <li className="grid gap-4 border-b border-line py-6">
      <p><span className="font-semibold">{post.author}</span> <span className="text-muted">{dateTime(post.at)}{post.edited && `, ${t('edited')}`}</span></p>
      {mode === 'edit' ? <Composer label={t('post')} submit={t('save')} max={5000} initial={post.text} onCancel={() => setMode('view')} onSend={(text) => done(api(`/teacher/posts/${post.id}`, { method: 'PUT', body: { text } }))} /> : <LongText className="text-lg">{post.text}</LongText>}
      {post.comments.length > 0 && (
        <ul className="grid gap-4 border-l-2 border-line pl-4">
          {post.comments.map((comment) => (
            <li key={comment.id} className="flex flex-wrap items-start justify-between gap-x-4">
              <div className="min-w-0"><p><span className="font-semibold">{comment.author}</span>{comment.teacher && `, ${t('teacher')}`} <span className="text-muted">{dateTime(comment.at)}</span></p><LongText>{comment.text}</LongText></div>
              {comment.removable && <Confirm label={t('delete')} title={t('deleteComment')} text={t('deleteCommentText')} action={() => done(api(`/comments/${comment.id}`, { method: 'DELETE' }))} />}
            </li>
          ))}
        </ul>
      )}
      {mode === 'comment' && <Composer label={t('comment')} submit={t('send')} max={1000} onCancel={() => setMode('view')} onSend={(text) => done(api(`/posts/${post.id}/comments`, { method: 'POST', body: { text } }))} />}
      {!group.archived && mode === 'view' && (
        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" onClick={() => setMode('comment')}>{t('addComment')}</Button>
          {teacher && post.mine && <Button variant="quiet" onClick={() => setMode('edit')}>{t('edit')}</Button>}
          {teacher && <Confirm label={t('delete')} title={t('deletePost')} text={t('deletePostText')} action={() => done(api(`/teacher/posts/${post.id}`, { method: 'DELETE' }))} />}
        </div>
      )}
    </li>
  );
}

export function Feed() {
  const { t } = useCourse();
  const group = useGroup();
  const queries = useQueryClient();
  const [page, setPage] = useState(1);
  const feed = useQuery({ queryKey: ['feed', group.id, page], queryFn: () => api<Paged<FeedPost>>(`/groups/${group.id}/feed?page=${page}`), placeholderData: keepPreviousData });
  const reload = () => queries.invalidateQueries({ queryKey: ['feed', group.id] });
  return (
    <div className="grid max-w-3xl gap-6">
      {group.role === 'teacher' && !group.archived && <Composer label={t('newPost')} submit={t('publishPost')} max={5000} onSend={async (text) => { await api(`/teacher/groups/${group.id}/posts`, { method: 'POST', body: { text } }); setPage(1); await reload(); }} />}
      <Loadable query={feed}>
        {(data) => !data.items.length ? <Empty title={t('noPosts')} text={t(group.role === 'teacher' ? 'noPostsTeacher' : 'noPostsStudent')} /> : <div><ul className={LIST}>{data.items.map((post) => <Post key={post.id} post={post} reload={reload} />)}</ul><Pager data={data} onPage={setPage} /></div>}
      </Loadable>
    </div>
  );
}

export function LessonList({ rows }: { rows: LessonRow[] }) {
  const { t } = useCourse();
  const group = useGroup();
  const [now] = useState(() => Date.now());
  const teacher = group.role === 'teacher';
  const next = rows.filter((row) => Date.parse(row.endsAt) > now);
  const past = rows.filter((row) => Date.parse(row.endsAt) <= now).reverse();
  const item = (row: LessonRow) => <LessonItem key={row.id} lesson={row} href={`/${teacher ? 'muellim' : 'sagird'}/ders/${row.id}`}>{teacher && !row.cancelled && row.marked > 0 && <span className="nums text-muted">{t('marked', { count: row.marked })}</span>}{teacher && !row.cancelled && row.marked === 0 && Date.parse(row.endsAt) <= now && <span className="font-medium text-warn">{t('notMarked')}</span>}</LessonItem>;
  if (!rows.length) return <Empty title={t('noLessons')} text={t(teacher ? 'noLessonsTeacher' : 'noLessonsStudent')} />;
  return (
    <div className="grid gap-10">
      <section><h2 className="mb-3 text-2xl">{t('nextLessons')}</h2>{next.length ? <ul className={LIST}>{next.map(item)}</ul> : <p className="text-muted">{t('noNext')}</p>}</section>
      {past.length > 0 && <section><h2 className="mb-3 text-2xl">{t('pastLessons')}</h2><ul className={LIST}>{past.map(item)}</ul></section>}
    </div>
  );
}
export const useLessons = (groupId: string) => useQuery({ queryKey: ['lessons', groupId], queryFn: () => api<LessonRow[]>(`/groups/${groupId}/lessons`) });
export const useMaterials = (groupId: string) => useQuery({ queryKey: ['materials', groupId], queryFn: () => api<MaterialRow[]>(`/groups/${groupId}/materials`) });

export function MaterialView({ item, children }: { item: MaterialRow; children?: ReactNode }) {
  const { t } = useCourse();
  const { dateTime } = useLabels();
  return (
    <li className="grid gap-4 border-b border-line py-6">
      <div><h3 className="text-xl break-words">{item.title}</h3><p className="mt-1 text-muted">{item.lesson ? t('forLesson', { date: dateTime(item.lesson.startsAt), topic: item.lesson.topic || t('noTopic') }) : dateTime(item.at)}</p></div>
      {item.text && <LongText>{item.text}</LongText>}
      {item.url && (item.embed ? <div className="max-w-2xl"><ArchiveVideo video={{ title: item.title, embed: item.embed }} /></div> : <a href={item.url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center break-all underline">{item.url}</a>)}
      <Files files={item.files} />
      {children}
    </li>
  );
}

export function StudentLessons() {
  return <Loadable query={useLessons(useGroup().id)}>{(rows) => <LessonList rows={rows} />}</Loadable>;
}
export function StudentMaterials() {
  const { t } = useCourse();
  return <Loadable query={useMaterials(useGroup().id)}>{(rows) => rows.length ? <ul className={LIST}>{rows.map((item) => <MaterialView key={item.id} item={item} />)}</ul> : <Empty title={t('noMaterials')} text={t('noMaterialsStudent')} />}</Loadable>;
}

/** Müəllim və şagirdin ana səhifəsindəki qrup siyahısı. */
export function GroupLinks({ area, groups }: { area: 'muellim' | 'sagird'; groups: { id: string; name: string; course: string; archived: boolean; note: string }[] }) {
  const { t } = useCourse();
  return <ul className={LIST}>{groups.map((group) => <li key={group.id} className="border-b border-line"><Link href={`/${area}/qrup/${group.id}`} className="flex min-h-14 flex-wrap items-center justify-between gap-x-6 py-2 hover:underline"><span className="min-w-0"><span className="block text-lg font-semibold break-words">{group.name}</span><span className="text-muted">{group.course}{group.archived && `, ${t('inArchive')}`}</span></span><span className="nums">{group.note}</span></Link></li>)}</ul>;
}
