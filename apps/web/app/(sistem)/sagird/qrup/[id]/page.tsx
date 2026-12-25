import { Feed } from '@/components/courses/group';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('feed');
export default function Page() {
  return <Feed />;
}
