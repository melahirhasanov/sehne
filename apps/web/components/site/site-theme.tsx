'use client';

import { Moon, Sun } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { createContext, type ReactNode, use, useState } from 'react';
import { type Mode, themeStyle } from '@/lib/theme';

const SiteTheme = createContext<Mode>('dark');
const ChangeTheme = createContext<(mode: Mode) => void>(() => {});
export const useSiteMode = () => use(SiteTheme);

export function SiteBody({ initial, children }: { initial: Mode; children: ReactNode }) {
  const [mode, setMode] = useState(initial);
  return (
    <body className="theme" data-mode={mode} style={themeStyle(mode)}>
      <SiteTheme value={mode}><ChangeTheme value={setMode}>{children}</ChangeTheme></SiteTheme>
    </body>
  );
}

export function ThemeSwitch() {
  const t = useTranslations('nav');
  const setMode = use(ChangeTheme);
  const next = useSiteMode() === 'dark' ? 'light' : 'dark';
  const Icon = next === 'light' ? Sun : Moon;
  const label = t(next);
  function toggle() {
    setMode(next);
    document.cookie = `sehne-mode=${next}; Path=/; Max-Age=31536000; SameSite=Lax`;
  }
  return (
    <button type="button" aria-label={label} title={label} onClick={toggle}
      className="grid size-11 place-items-center rounded-full border border-current/35 hover:bg-ink/10">
      <Icon aria-hidden className="size-5" />
    </button>
  );
}
