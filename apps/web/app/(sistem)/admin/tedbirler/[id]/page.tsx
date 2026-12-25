import { EventEditor } from '@/components/admin/event-editor';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('event');
export default async function Page({ params }: PageProps<'/admin/tedbirler/[id]'>) {
  const { id } = await params;
  return <EventEditor key={id} id={id} />;
}
