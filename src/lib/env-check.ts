/**
 * Validador Zero-Trust de Variables de Entorno en Servidor — GoBee / GRUPO SARA
 * Garantiza que ninguna clave secreta tenga el prefijo NEXT_PUBLIC_ que la expondría al bundle cliente.
 */

const FORBIDDEN_PUBLIC_SECRETS = [
  'SUPABASE_SERVICE_ROLE_KEY',
  'KUSHKI_PRIVATE_KEY',
  'KUSHKI_WEBHOOK_SECRET',
  'PAYPHONE_SECRET',
  'PAYPHONE_WEBHOOK_SECRET',
  'DEUNA_WEBHOOK_SECRET',
  'SRI_P12_PASSWORD',
  'PAYMENT_GATEWAY_SECRET',
  'STRIPE_SECRET_KEY',
  'STRIPE_WEBHOOK_SECRET',
  'GOBEE_QUOTE_SIGNING_SECRET',
] as const;

export interface EnvAuditResult {
  ok: boolean;
  leakedPublicKeys: string[];
  missingServerKeys: string[];
  checkedAt: string;
}

let cachedAudit: EnvAuditResult | null = null;

export function auditServerEnvironment(options?: { strict?: boolean }): EnvAuditResult {
  if (typeof window !== 'undefined') {
    throw new Error('[ENV-CHECK] auditServerEnvironment solo puede ejecutarse en el servidor.');
  }

  const leakedPublicKeys: string[] = [];

  for (const secretName of FORBIDDEN_PUBLIC_SECRETS) {
    const publicAlias = `NEXT_PUBLIC_${secretName}`;
    if (process.env[publicAlias] && process.env[publicAlias]!.trim().length > 0) {
      leakedPublicKeys.push(publicAlias);
    }
  }

  // Escanear también cualquier variable NEXT_PUBLIC_* con palabras clave sensibles
  for (const [key, val] of Object.entries(process.env)) {
    if (!key.startsWith('NEXT_PUBLIC_') || !val?.trim()) continue;
    const upper = key.toUpperCase();
    if (
      upper.includes('SERVICE_ROLE') ||
      upper.includes('PRIVATE_KEY') ||
      upper.includes('P12_PASSWORD') ||
      upper.includes('WEBHOOK_SECRET') ||
      upper.endsWith('_SECRET')
    ) {
      if (!leakedPublicKeys.includes(key)) {
        leakedPublicKeys.push(key);
      }
    }
  }

  const requiredServerKeys = ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY'];
  const missingServerKeys = requiredServerKeys.filter((k) => !process.env[k]?.trim());

  const result: EnvAuditResult = {
    ok: leakedPublicKeys.length === 0,
    leakedPublicKeys,
    missingServerKeys,
    checkedAt: new Date().toISOString(),
  };

  cachedAudit = result;

  if (!result.ok && options?.strict) {
    throw new Error(
      `[ENV-CHECK CRITICAL] Claves secretas expuestas con prefijo NEXT_PUBLIC_: ${leakedPublicKeys.join(', ')}`
    );
  }

  return result;
}

export function assertNoPublicSecretLeaks(): void {
  const res = cachedAudit ?? auditServerEnvironment({ strict: false });
  if (!res.ok) {
    throw new Error(
      `[ENV-CHECK CRITICAL] Se detectaron claves privadas con prefijo NEXT_PUBLIC_: ${res.leakedPublicKeys.join(', ')}`
    );
  }
}
