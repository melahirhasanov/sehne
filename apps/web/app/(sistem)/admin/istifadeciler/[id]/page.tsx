import { UserPage } from '@/components/admin/user-page';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('user');
export default async function Page({ params }: PageProps<'/admin/istifadeciler/[id]'>) {
  return <UserPage id={(await params).id} />;
}
