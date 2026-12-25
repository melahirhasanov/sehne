import { EventRoomPage } from '@/components/admin/meetings';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('eventRoom');
export default async function Page({ params }: PageProps<'/admin/tedbirler/[id]/onlayn'>) {
  const { id } = await params;
  return <EventRoomPage key={id} id={id} />;
}
