import { StageAdmin } from '@/components/admin/stage';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('stageAdmin');
export default async function Page({ params }: PageProps<'/admin/tedbirler/[id]/canli'>) {
  const { id } = await params;
  return <StageAdmin key={id} id={id} />;
}
