import { z } from 'zod';
import { ROLES } from './access.js';

export const NOTICE_KINDS = ['absent', 'work', 'quiz', 'due', 'grade', 'risk', 'invoice', 'invoice_late', 'certificate', 'meeting', 'broadcast'] as const;
export type NoticeKind = (typeof NOTICE_KINDS)[number];
export type NoticeRow = { id: string; kind: NoticeKind; title: string; text: string; href: string; read: boolean; at: string };
export type NoticePage = { items: NoticeRow[]; unread: number; total: number; page: number; pageSize: number };
export const noticesQuerySchema = z.object({ page: z.coerce.number().int().min(1).max(1000).default(1) });
export const noticePrefsSchema = z.object({ mail: z.boolean(), weekly: z.boolean() });
export type NoticePrefs = z.infer<typeof noticePrefsSchema>;

export const broadcastSchema = z.object({
  title: z.string().trim().min(3, 'Başlığı yaz').max(120), text: z.string().trim().min(3, 'Mətni yaz').max(3000),
  audience: z.union([z.object({ role: z.enum(['STUDENT', 'PARENT', 'TEACHER'] as const satisfies readonly (typeof ROLES)[number][]) }), z.object({ groupId: z.uuid(), parents: z.boolean() })], { error: 'Kimə göndərildiyini seç' }),
  mail: z.boolean(),
});
export type BroadcastInput = z.infer<typeof broadcastSchema>;
export type BroadcastRow = { id: string; title: string; text: string; label: string; people: number; read: number; mail: boolean; author: string; createdAt: string };
export type BroadcastPage = { items: BroadcastRow[]; groups: { id: string; name: string }[] };

export type UserImportResult = { added: number; linked: number; errors: { row: number; message: string }[] };
