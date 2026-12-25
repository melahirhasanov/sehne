import { SiteSettingsPage } from '@/components/admin/site';
import { titled } from '@/lib/titled';

export const generateMetadata = titled('siteSettings');
export default function Page() {
  return <SiteSettingsPage />;
}
