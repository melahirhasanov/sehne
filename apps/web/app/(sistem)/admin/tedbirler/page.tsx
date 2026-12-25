import { Suspense } from 'react';
import { Events } from '@/components/admin/events';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('events');
export default function Page() {
  return <Suspense><Events /></Suspense>;
}
