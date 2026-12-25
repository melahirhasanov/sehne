import { Suspense } from 'react';
import { Orders } from '@/components/admin/orders';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('orders');
export default function Page() {
  return <Suspense><Orders /></Suspense>;
}
