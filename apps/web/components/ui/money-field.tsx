'use client';

import { type ComponentProps, useState } from 'react';
import { aznText, parseAzn } from '@/lib/money';
import { Field } from './field';

/** İstifadəçi manat yazır, forma qəpik saxlayır. */
export function MoneyField({ value, onChange, ...props }: Omit<ComponentProps<typeof Field>, 'value' | 'onChange'> & { value: number; onChange: (qepik: number) => void }) {
  const [text, setText] = useState(aznText(value));
  // Dəyər kənardan dəyişibsə, yazılan mətn yox, yeni dəyər göstərilir.
  const shown = Object.is(parseAzn(text), value) ? text : aznText(value);
  return <Field {...props} inputMode="decimal" value={shown} onChange={(event) => { setText(event.target.value); onChange(parseAzn(event.target.value)); }} />;
}
