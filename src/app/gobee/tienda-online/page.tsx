import type { Metadata } from 'next';
import { getGobeeServerSession } from '@/lib/gobee/getGobeeServerSession';
import GobeeTiendaOnlineView from '@/components/gobee/GobeeTiendaOnlineView';

export const metadata: Metadata = {
  title: 'Tienda Online & Descarga App (0 MB) | GoBee Ecuador · Grupo SARA',
  description:
    'Instala la Super-App GoBee Cliente y GoBee Conductor en 1 toque en Android o iPhone con 0 MB de tienda, y conecta tus envíos con SARA Marketplace.',
};

export default async function GobeeTiendaOnlinePage() {
  const initialUser = await getGobeeServerSession();
  return <GobeeTiendaOnlineView initialUser={initialUser} />;
}
