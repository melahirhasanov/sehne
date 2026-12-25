import { ParentHome } from '@/components/courses/student';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('parent');
export default function Page() {
  return <ParentHome />;
}
