import { CoursePageEditor } from '@/components/admin/course-site';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('courseSite');
export default async function Page({ params }: PageProps<'/admin/kurslar/[id]/sehife'>) {
  const { id } = await params;
  return <CoursePageEditor key={id} id={id} />;
}
