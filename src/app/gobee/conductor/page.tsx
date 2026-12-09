import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getGobeeServerSession } from '@/lib/gobee/getGobeeServerSession';
import GobeeConductorView from '@/components/gobee/GobeeConductorView';

export const metadata: Metadata = {
  title: 'GoBee Conductor | Genera Ingresos con Viajes, Envíos, Fletes y Renta · Grupo SARA',
  description:
    'Regístrate como Socio Conductor o Propietario en GoBee Ecuador. Billetera dual transparente con retiro directo a tu banco, comisión competitiva y radar 24/7.',
};

interface GobeeConductorPageProps {
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}

export default async function GobeeConductorPage({ searchParams }: GobeeConductorPageProps) {
  const resolvedParams = searchParams ? await searchParams : {};
  const forceLanding = resolvedParams?.landing === '1';
  const initialUser = await getGobeeServerSession();

  if (!forceLanding) {
    const hdrs = await headers();
    const ua = hdrs.get('user-agent') || '';
    const isMobilePhone = /(Android.*Mobile|iPhone|iPod|IEMobile|Windows Phone|Opera Mini)/i.test(ua);
    if (isMobilePhone) {
      redirect('/modulos/fletes/auth?rol=conductor');
    }
  }

  return <GobeeConductorView initialUser={initialUser} />;
}
