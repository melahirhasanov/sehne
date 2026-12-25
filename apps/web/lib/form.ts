import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import { ApiFailure } from './api';

export const messageOf = (error: unknown) => (error instanceof ApiFailure ? error.message : 'Gözlənilməz xəta baş verdi, yenidən cəhd et');

/** Serverdən gələn sahə xətalarını formanın öz sahələrinə yazır, qalanını ümumi xəta kimi göstərir. */
export function showErrors<T extends FieldValues>(error: unknown, setError: UseFormSetError<T>, names: readonly Path<T>[]) {
  const fields = error instanceof ApiFailure ? error.fields : {};
  const known = names.filter((name) => fields[name]);
  known.forEach((name, index) => setError(name, { message: fields[name] }, { shouldFocus: index === 0 }));
  if (!known.length) setError('root', { message: messageOf(error) });
}
