import { notFound } from 'next/navigation';
import { NewWork } from '@/components/courses/works';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('work');
export default async function Page({ searchParams }: PageProps<'/muellim/tapsiriq/yeni'>) {
  const { qrup } = await searchParams;
  if (typeof qrup !== 'string') notFound();
  return <NewWork groupId={qrup} />;
}
