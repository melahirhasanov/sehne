import { GroupFrame } from '@/components/courses/group';

export default async function Layout({ children, params }: LayoutProps<'/sagird/qrup/[id]'>) {
  const { id } = await params;
  return <GroupFrame key={id} id={id} area="sagird">{children}</GroupFrame>;
}
