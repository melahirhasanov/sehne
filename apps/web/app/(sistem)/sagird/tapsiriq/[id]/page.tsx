import { StudentWorkPage } from '@/components/courses/student';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('work');
export default async function Page({ params }: PageProps<'/sagird/tapsiriq/[id]'>) {
  const { id } = await params;
  return <StudentWorkPage key={id} id={id} />;
}
