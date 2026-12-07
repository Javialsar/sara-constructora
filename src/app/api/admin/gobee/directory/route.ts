import { NextRequest, NextResponse } from 'next/server';
import { requireMasterAdmin } from '@/lib/auth/serverAuthGuard';
import { fetchGobeeAdminDirectoryData } from '@/lib/gobee/adminDirectoryService';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    await requireMasterAdmin(req);
    const result = await fetchGobeeAdminDirectoryData();
    return NextResponse.json({
      success: true,
      ...result,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error cargando directorio GoBee';
    const status = msg.includes('No autenticado') ? 401 : msg.includes('Acceso denegado') ? 403 : 500;
    return NextResponse.json({ success: false, error: msg }, { status });
  }
}
