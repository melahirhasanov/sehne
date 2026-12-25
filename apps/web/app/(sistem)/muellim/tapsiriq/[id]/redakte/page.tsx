import { EditWork } from '@/components/courses/works';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('work');
export default async function Page({ params }: PageProps<'/muellim/tapsiriq/[id]/redakte'>) {
  const { id } = await params;
  return <EditWork key={id} id={id} />;
}
