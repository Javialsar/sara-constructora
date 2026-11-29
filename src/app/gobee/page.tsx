import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { isTransportistaFromMetadata } from '@/lib/fletes/profilePreference';
import GobeeLandingPortal, { type GobeeInitialSessionUser } from '@/components/gobee/GobeeLandingPortal';

export const metadata: Metadata = {
  title: 'GoBee Ecuador | Viajes, Mandaditos, Fletes MTOP y Renta de Vehículos · Grupo SARA',
  description:
    'Muévete, envía paquetes, cotiza fletes de carga y alquila vehículos por horas o días en Ecuador. Tarifa clara en dólares, rastreo GPS sin app, botón SOS ECU-911 y respaldo Grupo SARA.',
};

interface GobeePageProps {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

export default async function GobeePage({ searchParams }: GobeePageProps) {
  const resolvedParams = await searchParams;
  const forceLanding = resolvedParams?.landing === '1';
  const isPwaSource = resolvedParams?.source === 'pwa';

  let initialUser: GobeeInitialSessionUser | null = null;

  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      const appMeta = (user.app_metadata || {}) as Record<string, unknown>;
      const userMeta = (user.user_metadata || {}) as Record<string, unknown>;
      const isDriver = isTransportistaFromMetadata(appMeta, userMeta);
      const rawName =
        String(userMeta.full_name || userMeta.nombre || '').trim() ||
        (user.email ? user.email.split('@')[0] : 'Usuario GoBee');

      initialUser = {
        id: user.id,
        email: user.email || '',
        name: rawName,
        isDriver,
      };
    }
  } catch {
    // Continuar como visitante público si falla lectura de cookies
  }

  // 1. Si viene desde ícono PWA instalado (?source=pwa), saltar directo a cabina operativa
  if (isPwaSource && !forceLanding) {
    redirect(initialUser?.isDriver ? '/modulos/fletes/conductores' : '/modulos/fletes');
  }

  // 2. En dispositivos móviles (< 768px / teléfonos), presentar la Pantalla de Bienvenida Dinámica por Hora:
  //    - Si NO tiene sesión: abre el selector dual Cliente/Conductor para autenticarse o registrarse.
  //    - Si YA tiene sesión: muestra saludo personalizado de 1.2s por hora y entra directo al mapa/cabina.
  if (!forceLanding) {
    const hdrs = await headers();
    const ua = hdrs.get('user-agent') || '';
    const isMobilePhone = /(Android.*Mobile|iPhone|iPod|IEMobile|Windows Phone|Opera Mini)/i.test(ua);

    if (isMobilePhone) {
      if (initialUser) {
        redirect('/modulos/fletes/auth?welcome=1');
      } else {
        redirect('/modulos/fletes/auth');
      }
    }
  }

  return <GobeeLandingPortal initialUser={initialUser} forceLanding={forceLanding} />;
}
