import type { ReactNode } from 'react';
import { SiteFooter, SiteHeader, SkipLink } from './site-header';

export function SiteShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col">
      <SkipLink href="#main" />
      <SiteHeader />
      <main id="main" tabIndex={-1} className="flex-1 px-5 py-8 outline-none sm:px-10 lg:py-12">{children}</main>
      <SiteFooter />
    </div>
  );
}
