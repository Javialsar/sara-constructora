import { NextRequest, NextResponse } from 'next/server';
import { requireServerAuth } from '@/lib/auth/serverAuthGuard';
import { canAccessModule } from '@/lib/auth/moduleGuards';
import { fetchGobeeAdminDirectoryData } from '@/lib/gobee/adminDirectoryService';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const { user, isAdmin } = await requireServerAuth(req);
    const hasMaster = canAccessModule(
      { app_metadata: user.app_metadata || {}, user_metadata: {} },
      'sara_master'
    );
    if (!isAdmin && !hasMaster) {
      return NextResponse.json(
        { success: false, error: 'Acceso denegado: Se requiere rol administrador.' },
        { status: 403 }
      );
    }

    const result = await fetchGobeeAdminDirectoryData();
    return NextResponse.json({
      success: true,
      ...result,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error cargando directorio GoBee';
    const status = msg.includes('No autenticado') ? 401 : 500;
    return NextResponse.json({ success: false, error: msg }, { status });
  }
}
