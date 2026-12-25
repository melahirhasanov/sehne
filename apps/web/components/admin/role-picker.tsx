'use client';

import { canManageRole, type Role, ROLES } from '@sehne/shared';
import { useTranslations } from 'next-intl';
import { useLabels } from '@/lib/use-labels';
import { useCurrentUser } from '../shell';

/** Yalnız bu istifadəçinin verə bildiyi rollar göstərilir. */
export function RolePicker({ value, onChange, error }: { value: readonly Role[]; onChange: (roles: Role[]) => void; error?: string }) {
  const t = useTranslations('admin');
  const me = useCurrentUser();
  const { role } = useLabels();
  return (
    <fieldset>
      <legend className="mb-1.5 font-medium">{t('roles')}</legend>
      <div className="grid gap-x-6 sm:grid-cols-2">
        {ROLES.filter((item) => canManageRole(me.roles, item)).map((item) => (
          <label key={item} className="flex min-h-11 items-center gap-3">
            <input type="checkbox" className="size-5" checked={value.includes(item)} onChange={(event) => onChange(event.target.checked ? [...value, item] : value.filter((other) => other !== item))} />
            {role(item)}
          </label>
        ))}
      </div>
      {error && <p role="alert" className="mt-1.5 text-sm text-bad">{error}</p>}
    </fieldset>
  );
}
