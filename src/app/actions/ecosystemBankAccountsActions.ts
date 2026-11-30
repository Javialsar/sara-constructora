'use server';

// ============================================================================
// SERVER ACTIONS: CUENTAS BANCARIAS Y CÓDIGOS QR DEL ECOSISTEMA GRUPO SARA
// Fuente única de verdad desde /admin/configuracion hacia todas las pasarelas
// de recarga GoBee y cobros del ecosistema.
// ============================================================================

import { createSupabaseAdminClient } from '@/lib/supabase-server';
import { requireMasterAdmin } from '@/lib/auth/serverAuthGuard';
import {
  DEFAULT_CUENTAS_BANCARIAS,
  type CuentaBancariaEmpresa,
} from '@/lib/services/datosBancariosService';

/**
 * Obtiene las cuentas bancarias activas configuradas por el Administrador del Ecosistema
 * en /admin/configuracion (incluyendo sus imágenes QR oficiales).
 */
export async function getPublicEcosystemBankAccountsAction(): Promise<CuentaBancariaEmpresa[]> {
  try {
    const admin = await createSupabaseAdminClient();
    const { data } = await admin
      .from('parametros_globales')
      .select('indirectos_default')
      .eq('id', 1)
      .maybeSingle();

    const raw = (data?.indirectos_default as Record<string, unknown>) || {};
    const cuentas = raw.cuentas_bancarias as CuentaBancariaEmpresa[] | undefined;

    if (Array.isArray(cuentas) && cuentas.length > 0) {
      const activas = cuentas.filter((c) => c && c.activa !== false);
      if (activas.length > 0) return activas;
    }
  } catch (err) {
    console.warn('[ecosystemBankAccountsActions] Fallback a cuentas por defecto:', err);
  }
  return DEFAULT_CUENTAS_BANCARIAS;
}

/**
 * Guarda las cuentas bancarias y URLs de códigos QR desde /admin/configuracion
 * bajo guardia Zero-Trust requireMasterAdmin().
 */
export async function saveAdminEcosystemBankAccountsAction(
  cuentas: CuentaBancariaEmpresa[]
): Promise<{ success: boolean; error?: string }> {
  try {
    await requireMasterAdmin();
    const admin = await createSupabaseAdminClient();

    const sanitized: CuentaBancariaEmpresa[] = (Array.isArray(cuentas) ? cuentas : []).map(
      (c, idx) => ({
        id: (c.id || `cta-${idx + 1}`).trim(),
        banco: (c.banco || 'Banco Pichincha').trim(),
        tipoCuenta: c.tipoCuenta === 'Ahorros' ? 'Ahorros' : 'Corriente',
        numeroCuenta: (c.numeroCuenta || '').trim(),
        cedulaRuc: (c.cedulaRuc || '').trim(),
        beneficiario: (c.beneficiario || 'SARA CONSTRUCTORA CIA. LTDA.').trim(),
        correoComprobantes: (c.correoComprobantes || '').trim(),
        activa: c.activa !== false,
        qrUrl: c.qrUrl ? c.qrUrl.trim() : undefined,
      })
    );

    const { data: current } = await admin
      .from('parametros_globales')
      .select('indirectos_default')
      .eq('id', 1)
      .maybeSingle();

    const rawIndirectos = ((current?.indirectos_default as Record<string, unknown>) || {}) as Record<
      string,
      unknown
    >;

    const { error } = await admin
      .from('parametros_globales')
      .update({
        indirectos_default: {
          ...rawIndirectos,
          cuentas_bancarias: sanitized,
        },
        updated_at: new Date().toISOString(),
      })
      .eq('id', 1);

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Error al guardar cuentas bancarias',
    };
  }
}

/**
 * Sube una imagen de Código QR bancario al bucket público `sara-assets` (creándolo si no existe)
 * con respaldo base64 embebido si el almacenamiento externo presenta restricción.
 */
export async function uploadAdminBankQrAction(formData: FormData): Promise<{
  success: boolean;
  qrUrl?: string;
  error?: string;
}> {
  try {
    await requireMasterAdmin();
    const file = formData.get('file') as File | null;
    const cuentaId = ((formData.get('cuentaId') as string) || 'cta').replace(/[^a-zA-Z0-9_-]/g, '');

    if (!file || file.size === 0) {
      return { success: false, error: 'Selecciona una imagen de código QR válida.' };
    }
    if (file.size > 4 * 1024 * 1024) {
      return { success: false, error: 'La imagen QR no debe superar 4 MB.' };
    }

    const arrayBuf = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);
    const mimeType = file.type || 'image/png';
    const rawExt = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '');
    const ext = rawExt || 'png';
    const filePath = `qrs/qr-${cuentaId}-${Date.now()}.${ext}`;

    const admin = await createSupabaseAdminClient();

    try {
      const { data: buckets } = await admin.storage.listBuckets();
      const hasBucket = buckets?.some((b) => b.name === 'sara-assets');
      if (!hasBucket) {
        await admin.storage.createBucket('sara-assets', { public: true });
      }

      const { error: uploadErr } = await admin.storage.from('sara-assets').upload(filePath, buffer, {
        contentType: mimeType,
        upsert: true,
      });

      if (!uploadErr) {
        const { data: pub } = admin.storage.from('sara-assets').getPublicUrl(filePath);
        if (pub?.publicUrl) {
          return { success: true, qrUrl: pub.publicUrl };
        }
      }
    } catch (storageErr) {
      console.warn('[uploadAdminBankQrAction] Fallback DataURL para QR:', storageErr);
    }

    // Respaldo infalible Data URL si el bucket no estuvo disponible
    const dataUrl = `data:${mimeType};base64,${buffer.toString('base64')}`;
    return { success: true, qrUrl: dataUrl };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'No se pudo cargar la imagen del QR',
    };
  }
}
