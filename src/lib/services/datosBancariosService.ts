import { createClient } from "@/lib/supabase/client"
import {
  getPublicEcosystemBankAccountsAction,
  saveAdminEcosystemBankAccountsAction,
} from "@/app/actions/ecosystemBankAccountsActions"

export interface CuentaBancariaEmpresa {
  id: string
  banco: string
  tipoCuenta: "Corriente" | "Ahorros"
  numeroCuenta: string
  cedulaRuc: string
  beneficiario: string
  correoComprobantes?: string
  activa?: boolean
  qrUrl?: string
}

export const DEFAULT_CUENTAS_BANCARIAS: CuentaBancariaEmpresa[] = [
  {
    id: "cta-1",
    banco: "Banco Pichincha",
    tipoCuenta: "Corriente",
    numeroCuenta: "2100239485",
    cedulaRuc: "0190458923001",
    beneficiario: "SARA CONSTRUCTORA CIA. LTDA.",
    correoComprobantes: "pagos@saraconstructora.com",
    activa: true
  },
  {
    id: "cta-2",
    banco: "Banco de Guayaquil",
    tipoCuenta: "Corriente",
    numeroCuenta: "0014892301",
    cedulaRuc: "0190458923001",
    beneficiario: "SARA CONSTRUCTORA CIA. LTDA.",
    correoComprobantes: "pagos@saraconstructora.com",
    activa: true
  }
]

export async function getCuentasBancarias(): Promise<CuentaBancariaEmpresa[]> {
  try {
    const cuentasServer = await getPublicEcosystemBankAccountsAction()
    if (Array.isArray(cuentasServer) && cuentasServer.length > 0) {
      return cuentasServer
    }
  } catch (serverErr) {
    console.warn("[datosBancariosService] Fallback lectura cliente:", serverErr)
  }

  try {
    const supabase = createClient()
    const { data } = await supabase
      .from("parametros_globales")
      .select("indirectos_default")
      .eq("id", 1)
      .maybeSingle()

    const raw = (data?.indirectos_default as Record<string, unknown>) || {}
    if (Array.isArray(raw.cuentas_bancarias) && raw.cuentas_bancarias.length > 0) {
      return raw.cuentas_bancarias as CuentaBancariaEmpresa[]
    }
  } catch (err) {
    console.error("Error al obtener cuentas bancarias:", err)
  }

  return DEFAULT_CUENTAS_BANCARIAS
}

export async function saveCuentasBancarias(cuentas: CuentaBancariaEmpresa[]): Promise<boolean> {
  try {
    const res = await saveAdminEcosystemBankAccountsAction(cuentas)
    if (res.success) {
      return true
    }
    console.warn("[datosBancariosService] saveAdminEcosystemBankAccountsAction aviso:", res.error)
  } catch (serverErr) {
    console.warn("[datosBancariosService] Fallback guardado cliente:", serverErr)
  }

  try {
    const supabase = createClient()
    const { data: current } = await supabase
      .from("parametros_globales")
      .select("indirectos_default")
      .eq("id", 1)
      .maybeSingle()

    const currentIndirectos = (current?.indirectos_default as Record<string, unknown>) || {}
    const updated = {
      ...currentIndirectos,
      cuentas_bancarias: cuentas
    }

    const { error } = await supabase
      .from("parametros_globales")
      .update({ indirectos_default: updated })
      .eq("id", 1)

    return !error
  } catch (err) {
    console.error("Error al guardar cuentas bancarias:", err)
    return false
  }
}
