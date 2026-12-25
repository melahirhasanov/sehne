import { OrderDetail } from '@/components/admin/orders';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('order');
export default async function Page({ params }: PageProps<'/admin/sifarisler/[id]'>) {
  const { id } = await params;
  return <OrderDetail key={id} id={id} />;
}
