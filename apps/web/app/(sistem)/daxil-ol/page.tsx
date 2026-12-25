import { Login } from '@/components/auth/login';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('login');
export default async function Page({ searchParams }: PageProps<'/daxil-ol'>) {
  const { next } = await searchParams;
  return <Login next={typeof next === 'string' ? next : undefined} />;
}
