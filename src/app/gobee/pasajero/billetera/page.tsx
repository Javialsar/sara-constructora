import type { Metadata } from 'next';
import { getGobeeServerSession } from '@/lib/gobee/getGobeeServerSession';
import GobeePassengerWalletHub from '@/components/gobee/GobeePassengerWalletHub';

export const metadata: Metadata = {
  title: 'Mi Billetera GoBee | Recargas, P2P, Referidos e Historial · Grupo SARA',
  description:
    'Gestiona tu Saldo Recargado, Saldo Promocional, progreso de Cashback, transferencias P2P entre pasajeros, referidos e historial con RIDE SRI en GoBee Ecuador.',
};

export const dynamic = 'force-dynamic';

export default async function GobeePassengerWalletPage() {
  const initialUser = await getGobeeServerSession();
  return <GobeePassengerWalletHub initialUser={initialUser} />;
}
