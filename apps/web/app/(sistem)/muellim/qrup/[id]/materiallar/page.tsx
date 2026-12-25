import { TeacherMaterials } from '@/components/courses/teacher';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('materials');
export default async function Page({ searchParams }: PageProps<'/muellim/qrup/[id]/materiallar'>) {
  const { ders } = await searchParams;
  return <TeacherMaterials lessonId={typeof ders === 'string' ? ders : undefined} />;
}
