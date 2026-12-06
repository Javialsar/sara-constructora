import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getGobeeServerSession } from '@/lib/gobee/getGobeeServerSession';
import GobeeLandingPortal from '@/components/gobee/GobeeLandingPortal';

export const metadata: Metadata = {
  title: 'GoBee Ecuador | GoBee Pasajero y GoBee Conductor · Grupo SARA',
  description:
    'Plataforma ecuatoriana de viajes, mandaditos, fletes MTOP y renta de vehículos. Conoce todos los beneficios de GoBee Pasajero y GoBee Conductor.',
};

interface GobeePageProps {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

export default async function GobeePage({ searchParams }: GobeePageProps) {
  const resolvedParams = await searchParams;
  const forceLanding = resolvedParams?.landing === '1';
  const isPwaSource = resolvedParams?.source === 'pwa';

  const initialUser = await getGobeeServerSession();

  if (isPwaSource && !forceLanding) {
    redirect(initialUser?.isDriver ? '/modulos/fletes/conductores' : '/modulos/fletes');
  }

  if (!forceLanding) {
    const hdrs = await headers();
    const ua = hdrs.get('user-agent') || '';
    const isMobilePhone = /(Android.*Mobile|iPhone|iPod|IEMobile|Windows Phone|Opera Mini)/i.test(ua);

    if (isMobilePhone) {
      if (initialUser) {
        redirect('/modulos/fletes/auth?rol=cliente&welcome=1');
      } else {
        redirect('/modulos/fletes/auth?rol=cliente');
      }
    }
  }

  return <GobeeLandingPortal initialUser={initialUser} forceLanding={forceLanding} />;
}
