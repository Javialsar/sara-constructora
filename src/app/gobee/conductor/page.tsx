import type { Metadata } from 'next';
import { getGobeeServerSession } from '@/lib/gobee/getGobeeServerSession';
import GobeeConductorView from '@/components/gobee/GobeeConductorView';

export const metadata: Metadata = {
  title: 'GoBee Conductor | Genera Ingresos con Viajes, Envíos, Fletes y Renta · Grupo SARA',
  description:
    'Regístrate como Socio Conductor o Propietario en GoBee Ecuador. Billetera dual transparente con retiro directo a tu banco, comisión competitiva y radar 24/7.',
};

export default async function GobeeConductorPage() {
  const initialUser = await getGobeeServerSession();
  return <GobeeConductorView initialUser={initialUser} />;
}
