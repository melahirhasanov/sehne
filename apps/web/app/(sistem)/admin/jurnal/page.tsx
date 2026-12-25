import { Audit } from '@/components/admin/audit';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('audit');
export default function Page() {
  return <Audit />;
}
