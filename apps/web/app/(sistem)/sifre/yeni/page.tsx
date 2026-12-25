import { NewPassword } from '@/components/auth/password-pages';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('newPassword');
export default function Page() {
  return <NewPassword />;
}
