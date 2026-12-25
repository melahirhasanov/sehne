import { VenueEditor } from '@/components/admin/venues';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('venue');
export default async function Page({ params }: PageProps<'/admin/mekanlar/[id]'>) {
  const { id } = await params;
  return <VenueEditor key={id} id={id} />;
}
