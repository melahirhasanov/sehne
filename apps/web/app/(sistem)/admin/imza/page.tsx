import { QueueList } from '@/components/admin/queue';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('queues');
export default function Page() {
  return <QueueList />;
}
