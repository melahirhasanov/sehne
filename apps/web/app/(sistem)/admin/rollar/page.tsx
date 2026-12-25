import { RolesPage } from '@/components/admin/roles';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('roles');
export default function Page() {
  return <RolesPage />;
}
