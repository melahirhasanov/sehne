import { useEffect, useState } from 'react';
import type { ZodType } from 'zod';
import { ApiFailure } from './api';
import { messageOf } from './form';

export type Errors = Record<string, string>;

/** Çox hissəli formalar üçün: məlumat, sahə xətaları və saxlanmamış dəyişiklik xəbərdarlığı. */
export function useDraft<T>(initial: T) {
  const [value, setValue] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(value) !== JSON.stringify(saved);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const fail = (error: unknown) => {
    setFailure(messageOf(error));
    setErrors(error instanceof ApiFailure ? error.fields : {});
  };
  /** Eyni sxem serverdə də işləyir, burada cavab daha tez gəlir. */
  const submit = async <R>(schema: ZodType<R>, send: (data: R) => Promise<unknown>, /** Forma sxemdən fərqli quruluşdadırsa */ input: unknown = value): Promise<boolean> => {
    const parsed = schema.safeParse(input);
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((issue) => [issue.path.join('.'), issue.message]).reverse()));
      setFailure('Qırmızı ilə göstərilən sahələri düzəlt');
      return false;
    }
    setBusy(true);
    setFailure(null);
    setErrors({});
    try {
      await send(parsed.data);
      setSaved(value);
      return true;
    } catch (error) {
      fail(error);
      return false;
    } finally {
      setBusy(false);
    }
  };
  /** Düzəldilən sahənin köhnə xətası altında qalmasın. */
  const forget = (names: string[]) => {
    const rest = Object.entries(errors).filter(([path]) => !names.some((name) => path === name || path.startsWith(`${name}.`)));
    if (rest.length === Object.keys(errors).length) return;
    setErrors(Object.fromEntries(rest));
    if (!rest.length) setFailure(null);
  };
  const set = (changes: Partial<T>) => {
    setValue((current) => ({ ...current, ...changes }));
    forget(Object.keys(changes as object));
  };
  return { value, set, forget, /** Yükləmə bitənə qədər forma dəyişə bilər, ona görə son vəziyyətə əlavə olunur. */ change: setValue, errors, failure, fail, busy, dirty, submit };
}

/** Səhv olan ilk sahəyə aparır. */
export const focusFirstError = () => setTimeout(() => document.querySelector<HTMLElement>('main [aria-invalid="true"]')?.focus(), 50);
