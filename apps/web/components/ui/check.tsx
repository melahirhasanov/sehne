import type { ComponentProps, ReactNode } from 'react';

export function Check({ children, ...props }: ComponentProps<'input'> & { children: ReactNode }) {
  return <label className="flex min-h-12 w-fit items-center gap-3 font-medium"><input type="checkbox" className="size-5 shrink-0" {...props} />{children}</label>;
}
