'use client';

import { type Locale, LOCALES, type Localized } from '@sehne/shared';
import { useTranslations } from 'next-intl';
import type { Errors } from '@/lib/use-draft';
import { Choice } from './choice';
import { Field, TextField } from './field';

/** Bütün formanın dilini dəyişir. missing: əsas mətnləri hələ boş olan dillər. */
export function LanguageChoice({ value, onChange, missing }: { value: Locale; onChange: (locale: Locale) => void; missing: Locale[] }) {
  const t = useTranslations('languages');
  return (
    <div className="grid gap-2">
      <Choice legend={t('legend')} name="content-language" value={value} onChange={onChange} options={LOCALES.map((locale) => ({ value: locale, label: t(locale) }))} />
      <p className="text-sm text-muted">{missing.length ? t('missing', { list: missing.map((locale) => t(locale)).join(', ') }) : t('complete')}</p>
    </div>
  );
}

export function LocalizedField({ label, name, value, onChange, errors, lang, multiline, hint }: { label: string; name: string; value: Localized; onChange: (value: Localized) => void; errors: Errors; lang: Locale; multiline?: boolean; hint?: string }) {
  const t = useTranslations('languages');
  const Control = multiline ? TextField : Field;
  // Azərbaycanca mətn səhvdirsə, başqa dildə olanda da görünür.
  const error = errors[`${name}.${lang}`] ?? (lang !== 'az' && errors[`${name}.az`] ? t('fixAz', { message: errors[`${name}.az`]! }) : undefined);
  const original = lang === 'az' ? '' : value.az;
  return (
    <Control
      label={lang === 'az' ? label : `${label} (${t(lang)})`}
      lang={lang}
      value={value[lang]}
      onChange={(event: { target: { value: string } }) => onChange({ ...value, [lang]: event.target.value })}
      error={error}
      hint={original ? t('original', { text: original.length > 120 ? `${original.slice(0, 120)}...` : original }) : hint}
    />
  );
}
