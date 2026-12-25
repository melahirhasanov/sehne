import { SalesEditor } from '@/components/admin/sales';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('sales');
export default async function Page({ params }: PageProps<'/admin/tedbirler/[id]/biletler'>) {
  const { id } = await params;
  return <SalesEditor key={id} id={id} />;
}
