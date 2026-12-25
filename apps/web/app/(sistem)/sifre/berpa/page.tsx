import { ForgotPassword } from '@/components/auth/password-pages';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('forgot');
export default function Page() {
  return <ForgotPassword />;
}
