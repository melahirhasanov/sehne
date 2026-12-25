import { Account } from '@/components/account';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('account');
export default function Page() {
  return <Account />;
}
