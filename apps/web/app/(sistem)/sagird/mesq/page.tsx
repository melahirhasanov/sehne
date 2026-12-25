import { PracticePage } from '@/components/cabinet/progress';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('practice');
export default async function Page({ searchParams }: PageProps<'/sagird/mesq'>) {
  const { movzu } = await searchParams;
  const topic = typeof movzu === 'string' ? movzu : '';
  return <PracticePage key={topic} topic={topic} />;
}
