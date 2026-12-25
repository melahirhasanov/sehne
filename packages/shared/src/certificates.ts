import { z } from 'zod';
import type { PersonRef } from './account.js';
import { LOCALES } from './locale.js';

/** EVENT iştirak, COURSE kursu bitirmə, DIPLOMA yüksək balla bitirmə. */
export const CERTIFICATE_KINDS = ['EVENT', 'COURSE', 'DIPLOMA'] as const;
export type CertificateKind = (typeof CERTIFICATE_KINDS)[number];

const percent = (message: string) => z.number({ error: 'Faizi yaz' }).int('Tam ədəd yaz').min(1, message).max(100, message);
export const certificateRulesSchema = z
  .object({ certificates: z.boolean(), passPercent: percent('1 ilə 100 arasında yaz'), diplomaPercent: percent('1 ilə 100 arasında yaz') })
  .refine((rules) => rules.diplomaPercent > rules.passPercent, { path: ['diplomaPercent'], message: 'Diplom üçün bal sertifikatdan yüksək olmalıdır' });
export type CertificateRules = z.infer<typeof certificateRulesSchema>;

/** Kursun sonunda hansı sənəd düşür. Balı olmayan şagirdə sənəd verilmir. */
export function certificateFor(average: number | null, { passPercent, diplomaPercent }: Pick<CertificateRules, 'passPercent' | 'diplomaPercent'>): 'COURSE' | 'DIPLOMA' | null {
  if (average === null || average < passPercent) return null;
  return average >= diplomaPercent ? 'DIPLOMA' : 'COURSE';
}

/** Oxşar hərfsiz 12 işarə: SN-7KQ2-M9XT-4HWP */
export const CERTIFICATE_CODE = /^SN(-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}){3}$/;
export const issueSchema = z.object({ studentIds: z.array(z.uuid()).min(1, 'Ən azı bir şagird seç').max(200) });
export const revokeSchema = z.object({ reason: z.string().trim().min(3, 'Səbəbi yaz').max(300) });
export const certificateQuerySchema = z.object({ lang: z.enum(LOCALES).default('az') });

export type CertificateView = {
  code: string;
  kind: CertificateKind;
  name: string;
  title: string;
  /** Tədbirin və ya kursun tarixi, ISO */
  from: string;
  to: string;
  /** Keçilmiş dərslərin saatı. Tədbirdə null. */
  hours: number | null;
  percent: number | null;
  issuedAt: string;
  revoked: string | null;
  qr: string;
};
export type MyCertificate = { code: string; kind: CertificateKind; title: string; name: string; percent: number | null; issuedAt: string };
export type GroupCertificateRow = PersonRef & {
  average: number | null;
  /** Yoxlanmamış iş qalıb: bal hələ dəyişə bilər */
  unchecked: number;
  suggested: 'COURSE' | 'DIPLOMA' | null;
  issued: { code: string; kind: CertificateKind; percent: number | null; issuedAt: string; revoked: string | null } | null;
};
export type GroupCertificates = { rules: CertificateRules; ended: boolean; endsOn: string; rows: GroupCertificateRow[] };
export type EventCertificates = { enabled: boolean; ended: boolean; visitors: number; issued: number };
