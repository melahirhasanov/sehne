import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import type messages from '@/messages/az.json';

export const titled = (key: keyof typeof messages.titles) => async (): Promise<Metadata> => ({ title: (await getTranslations('titles'))(key) });
