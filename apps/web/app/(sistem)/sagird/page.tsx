import { StudentHome } from '@/components/courses/student';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('student');
export default async function Page({ searchParams }: PageProps<'/sagird'>) {
  const { kod } = await searchParams;
  return <StudentHome code={typeof kod === 'string' ? kod : ''} />;
}
