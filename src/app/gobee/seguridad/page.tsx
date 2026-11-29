import type { Metadata } from 'next';
import { getGobeeServerSession } from '@/lib/gobee/getGobeeServerSession';
import GobeeSeguridadView from '@/components/gobee/GobeeSeguridadView';

export const metadata: Metadata = {
  title: 'Seguridad Activa 360° | GoBee Ecuador · Grupo SARA',
  description:
    'Botón SOS flotante hacia ECU-911 con audio silencioso, link de rastreo en vivo por WhatsApp sin instalar app, placa verificada, PIN de 4 dígitos y Acta Digital e-POD.',
};

export default async function GobeeSeguridadPage() {
  const initialUser = await getGobeeServerSession();
  return <GobeeSeguridadView initialUser={initialUser} />;
}
