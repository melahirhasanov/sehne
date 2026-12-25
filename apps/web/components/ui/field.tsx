import { CircleAlert } from 'lucide-react';
import { type ComponentProps, useId } from 'react';
import { cn } from '@/lib/cn';

const control = 'min-h-12 w-full border border-line bg-surface px-3.5 text-base text-ink aria-invalid:border-bad';

function FieldError({ id, children }: { id: string; children: string }) {
  return <p id={id} className="flex items-center gap-1.5 text-sm text-bad"><CircleAlert aria-hidden className="size-4 shrink-0" />{children}</p>;
}

export function Field({ label, error, hint, className, ...props }: ComponentProps<'input'> & { label: string; error?: string; hint?: string }) {
  const id = useId();
  return (
    <div className={cn('grid content-start gap-1.5', className)}>
      <label htmlFor={id} className="font-medium">{label}</label>
      <input id={id} className={control} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined} {...props} />
      {hint && !error && <p id={`${id}-hint`} className="text-sm text-muted">{hint}</p>}
      {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
    </div>
  );
}

export function TextField({ label, error, hint, className, ...props }: ComponentProps<'textarea'> & { label: string; error?: string; hint?: string }) {
  const id = useId();
  return (
    <div className={cn('grid content-start gap-1.5', className)}>
      <label htmlFor={id} className="font-medium">{label}</label>
      <textarea id={id} rows={4} className={cn(control, 'field-sizing-content min-h-28 py-3')} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined} {...props} />
      {hint && !error && <p id={`${id}-hint`} className="text-sm text-muted">{hint}</p>}
      {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
    </div>
  );
}

export function SelectField({ label, error, children, ...props }: ComponentProps<'select'> & { label: string; error?: string }) {
  const id = useId();
  return (
    <div className="grid min-w-0 content-start gap-1.5">
      <label htmlFor={id} className="font-medium">{label}</label>
      <select id={id} className={control} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined} {...props}>{children}</select>
      {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
    </div>
  );
}
