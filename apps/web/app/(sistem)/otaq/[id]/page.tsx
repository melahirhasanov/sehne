import { RoomPage } from '@/components/room/room-page';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('room');
export default async function Page({ params }: PageProps<'/otaq/[id]'>) {
  const { id } = await params;
  return <RoomPage key={id} id={id} />;
}
