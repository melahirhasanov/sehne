import { JoinPage } from '@/components/auth/join';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('join');
export default async function Page({ searchParams }: PageProps<'/qosul'>) {
  const { kod } = await searchParams;
  return <JoinPage code={typeof kod === 'string' ? kod : ''} />;
}
