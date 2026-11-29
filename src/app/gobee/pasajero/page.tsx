import type { Metadata } from 'next';
import { getGobeeServerSession } from '@/lib/gobee/getGobeeServerSession';
import GobeePasajeroView from '@/components/gobee/GobeePasajeroView';

export const metadata: Metadata = {
  title: 'GoBee Pasajero | Viajes, Envíos, Fletes y Renta con 1er Viaje Gratis · Grupo SARA',
  description:
    'Solicita viajes urbanos, mandaditos express, fletes y renta de vehículos en Ecuador con tarifa clara antes de subir, billetera con bonos y seguridad 360°.',
};

export default async function GobeePasajeroPage() {
  const initialUser = await getGobeeServerSession();
  return <GobeePasajeroView initialUser={initialUser} />;
}
