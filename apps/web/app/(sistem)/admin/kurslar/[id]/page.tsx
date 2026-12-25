import { CoursePage } from '@/components/admin/courses';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('course');
export default async function Page({ params }: PageProps<'/admin/kurslar/[id]'>) {
  const { id } = await params;
  return <CoursePage key={id} id={id} />;
}
