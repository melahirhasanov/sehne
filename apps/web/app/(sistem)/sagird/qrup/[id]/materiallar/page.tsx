import { StudentMaterials } from '@/components/courses/group';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('materials');
export default function Page() {
  return <StudentMaterials />;
}
