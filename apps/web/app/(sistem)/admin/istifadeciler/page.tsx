import { Suspense } from 'react';
import { Users } from '@/components/admin/users';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('users');
export default function Page() {
  return <Suspense><Users /></Suspense>;
}
