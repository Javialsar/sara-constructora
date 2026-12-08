import { NextRequest, NextResponse } from 'next/server';
import { requireMasterAdmin } from '@/lib/auth/serverAuthGuard';
import { createAdminClient } from '@/lib/supabase/admin';
import type { GobeeAutonomousRechargeAudit } from '@/app/actions/gobeeEcosystemWalletActions';

export const dynamic = 'force-dynamic';

/**
 * GET /api/admin/gobee/recharges
 * Devuelve en vivo TODAS las recargas auto-validadas (Pasajeros + Conductores)
 * unificando parametros_globales.indirectos_default.gobee_fintech_ledger.autonomousRecharges
 * y la tabla bank_transfer_recharges (sin duplicados).
 */
export async function GET(req: NextRequest) {
  try {
    await requireMasterAdmin(req);
    const admin = createAdminClient();

    const [globalRes, bankRes] = await Promise.all([
      admin
        .from('parametros_globales')
        .select('indirectos_default')
        .eq('id', 1)
        .maybeSingle(),
      admin
        .from('bank_transfer_recharges')
        .select('id, user_id, amount_usd, bank_name, reference_number, status, review_notes, created_at')
        .order('created_at', { ascending: false })
        .limit(100),
    ]);

    const rawIndirectos =
      globalRes.data?.indirectos_default && typeof globalRes.data.indirectos_default === 'object'
        ? (globalRes.data.indirectos_default as Record<string, unknown>)
        : {};
    const ledger =
      rawIndirectos.gobee_fintech_ledger && typeof rawIndirectos.gobee_fintech_ledger === 'object'
        ? (rawIndirectos.gobee_fintech_ledger as Record<string, unknown>)
        : {};

    const fromLedger = Array.isArray(ledger.autonomousRecharges)
      ? (ledger.autonomousRecharges as GobeeAutonomousRechargeAudit[])
      : [];

    const merged: GobeeAutonomousRechargeAudit[] = [...fromLedger];
    const seenRefs = new Set(
      fromLedger
        .map((r) => String(r.reference || '').trim().toUpperCase())
        .filter(Boolean)
    );

    if (Array.isArray(bankRes.data)) {
      for (const row of bankRes.data as Array<Record<string, unknown>>) {
        const ref = String(row.reference_number || '').trim();
        const refKey = ref.toUpperCase();
        if (refKey && seenRefs.has(refKey)) continue;
        if (refKey) seenRefs.add(refKey);

        const st = String(row.status || 'approved').toLowerCase();
        if (st !== 'approved') continue;

        merged.push({
          id: `bank-${String(row.id)}`,
          userId: String(row.user_id || 'user'),
          passengerName: '[PASAJERO / USUARIO] Recarga Bancaria',
          passengerEmail: '',
          methodType: 'transferencia',
          methodName: 'Transferencia / QR',
          reference: ref || String(row.id).slice(0, 8),
          targetBankId: 'cta-1',
          targetBankName: String(row.bank_name || 'Cuenta Oficial'),
          targetAccountNumber: '',
          amountUSD: Number(row.amount_usd || 0),
          bonusGrantedUSD: 0,
          appliedPromoTitle: String(row.review_notes || 'Acreditación Instantánea · IA'),
          agentAuditSeal: `IA-${String(row.id).replace(/-/g, '').slice(0, 12).toUpperCase()}`,
          validatedByAgents: ['SARA-PAGOS', 'SARA-BRAIN'],
          status: 'approved',
          createdAt: String(row.created_at || new Date().toISOString()),
        });
      }
    }

    merged.sort(
      (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
    );

    return NextResponse.json({
      success: true,
      recharges: merged.slice(0, 250),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error consultando recargas IA';
    const status = msg.includes('No autenticado') ? 401 : msg.includes('Acceso denegado') ? 403 : 500;
    return NextResponse.json({ success: false, recharges: [], error: msg }, { status });
  }
}
