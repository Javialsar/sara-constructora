import { createSupabaseServerClient } from '@/lib/supabase/server';
import { isTransportistaFromMetadata } from '@/lib/fletes/profilePreference';

export interface GobeeInitialSessionUser {
  id: string;
  email: string;
  name: string;
  isDriver: boolean;
}

export async function getGobeeServerSession(): Promise<GobeeInitialSessionUser | null> {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) return null;

    const appMeta = (user.app_metadata || {}) as Record<string, unknown>;
    const userMeta = (user.user_metadata || {}) as Record<string, unknown>;
    const isDriver = isTransportistaFromMetadata(appMeta, userMeta);
    const rawName =
      String(userMeta.full_name || userMeta.nombre || '').trim() ||
      (user.email ? user.email.split('@')[0] : 'Usuario GoBee');

    return {
      id: user.id,
      email: user.email || '',
      name: rawName,
      isDriver,
    };
  } catch {
    return null;
  }
}
