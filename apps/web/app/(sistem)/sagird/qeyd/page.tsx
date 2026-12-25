import { ScanPage } from '@/components/courses/lesson';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('scan');
export default async function Page({ searchParams }: PageProps<'/sagird/qeyd'>) {
  const { kod } = await searchParams;
  return <ScanPage code={typeof kod === 'string' ? kod : ''} />;
}
