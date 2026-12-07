import { redirect } from 'next/navigation';
import { requireMasterAdmin } from '@/lib/auth/serverAuthGuard';

export const dynamic = 'force-dynamic';

export default async function AdminFletesLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  try {
    await requireMasterAdmin();
  } catch {
    redirect('/admin/login?error=unauthorized');
  }

  return <>{children}</>;
}
