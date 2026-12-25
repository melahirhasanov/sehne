import { QrScreen } from '@/components/courses/attendance';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('qr');
export default async function Page({ params }: PageProps<'/muellim/ders/[id]/qr'>) {
  const { id } = await params;
  return <QrScreen key={id} id={id} />;
}
