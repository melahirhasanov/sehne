import { WorkPage } from '@/components/courses/works';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('work');
export default async function Page({ params }: PageProps<'/muellim/tapsiriq/[id]'>) {
  const { id } = await params;
  return <WorkPage key={id} id={id} />;
}
