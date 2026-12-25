import { ChildPage } from '@/components/courses/student';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('child');
export default async function Page({ params }: PageProps<'/valideyn/ovlad/[id]'>) {
  const { id } = await params;
  return <ChildPage key={id} id={id} />;
}
