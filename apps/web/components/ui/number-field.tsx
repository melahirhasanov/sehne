import { type ComponentProps, useState } from 'react';
import { Field } from './field';

const parse = (text: string) => (text.trim() ? Number(text.trim().replace(',', '.')) : null);
const show = (value: number | null) => (value === null || Number.isNaN(value) ? '' : String(value).replace('.', ','));

/** Boş sahə null, yanlış yazılış NaN verir: sxem onu "Rəqəm yaz" kimi qaytarır. Vergül də, nöqtə də olar. */
export function NumberField({ value, onChange, ...props }: Omit<ComponentProps<typeof Field>, 'value' | 'onChange' | 'type'> & { value: number | null; onChange: (value: number | null) => void }) {
  const [text, setText] = useState(show(value));
  return <Field inputMode="decimal" autoComplete="off" {...props} value={Object.is(parse(text), value) ? text : show(value)} onChange={(event) => { setText(event.target.value); onChange(parse(event.target.value)); }} />;
}
