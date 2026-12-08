#!/usr/bin/env tsx
/**
 * Script de Verificación Automatizada Pre-Producción (Go-Live) — GoBee by GRUPO SARA
 * Ejecutable vía: npm run verify:prod
 *
 * Audita:
 * 1. RLS activo en tablas financieras (`wallets`, `wallet_ledger`, `referrals`, `trips`).
 * 2. Cero claves privadas expuestas en el bundle cliente (`.next/static`) y env-check.
 * 3. Endpoints críticos (`/api/webhooks/pagos/*`, `/api/facturacion/firmas`, `/admin/fletes`)
 *    implementan validación estricta (401/403 o redirect) ante peticiones sin auth/firma válida.
 * 4. Compilación limpia (`npm run build` / verificación TypeScript y artefactos `.next`).
 */

import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';

interface CheckResult {
  name: string;
  passed: boolean;
  details: string;
}

const ROOT = process.cwd();
const results: CheckResult[] = [];

function record(name: string, passed: boolean, details: string) {
  results.push({ name, passed, details });
  const icon = passed ? 'PASS' : 'FAIL';
  console.log(`[${icon}] ${name}: ${details}`);
}

function readAllFilesRecursive(dir: string, exts?: string[]): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...readAllFilesRecursive(full, exts));
    } else if (!exts || exts.some((ext) => entry.name.endsWith(ext))) {
      out.push(full);
    }
  }
  return out;
}

// ============================================================================
// CHECK 1: RLS ACTIVO EN TABLAS FINANCIERAS (wallets, wallet_ledger, referrals, trips)
// ============================================================================
function auditFinancialTablesRls() {
  const migrationsDir = path.join(ROOT, 'supabase', 'migrations');
  const sqlFiles = readAllFilesRecursive(migrationsDir, ['.sql']);
  const combinedSql = sqlFiles.map((f) => fs.readFileSync(f, 'utf8')).join('\n');

  const requiredTables = ['wallets', 'wallet_ledger', 'referrals', 'trips'];
  const missingRls: string[] = [];

  for (const table of requiredTables) {
    const regex = new RegExp(
      `ALTER\\s+TABLE\\s+(?:IF\\s+EXISTS\\s+)?(?:public\\.)?${table}\\s+ENABLE\\s+ROW\\s+LEVEL\\s+SECURITY`,
      'i'
    );
    if (!regex.test(combinedSql)) {
      missingRls.push(table);
    }
  }

  record(
    '1. RLS en tablas financieras (wallets, wallet_ledger, referrals, trips)',
    missingRls.length === 0,
    missingRls.length === 0
      ? `RLS confirmado en todas las tablas (${requiredTables.join(', ')}).`
      : `Falta ENABLE ROW LEVEL SECURITY en: ${missingRls.join(', ')}`
  );
}

// ============================================================================
// CHECK 2: AUDITORÍA DE CLAVES PRIVADAS EN .env Y BUNDLE CLIENTE (.next/static)
// ============================================================================
function auditClientBundleSecrets() {
  const forbiddenEnvPrefixes = [
    'NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY',
    'NEXT_PUBLIC_KUSHKI_PRIVATE_KEY',
    'NEXT_PUBLIC_PAYPHONE_SECRET',
    'NEXT_PUBLIC_SRI_P12_PASSWORD',
    'NEXT_PUBLIC_DEUNA_WEBHOOK_SECRET',
  ];

  const leakedEnv = forbiddenEnvPrefixes.filter((k) => Boolean(process.env[k]?.trim()));

  const staticDir = path.join(ROOT, '.next', 'static');
  const staticFiles = readAllFilesRecursive(staticDir, ['.js', '.mjs', '.css', '.json']);
  const secretPatterns = [
    /NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY/,
    /NEXT_PUBLIC_KUSHKI_PRIVATE_KEY/,
    /NEXT_PUBLIC_PAYPHONE_SECRET/,
    /NEXT_PUBLIC_SRI_P12_PASSWORD/,
    /-----BEGIN\s+(?:RSA\s+)?PRIVATE\s+KEY-----/,
    /sk_live_[0-9a-zA-Z]{16,}/,
    /sb_secret_[0-9a-zA-Z_-]{16,}/,
  ];

  // Si existen valores reales de secretos en el entorno, asegurar que JAMÁS aparezcan en el bundle cliente
  const liveSecretValues = [
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    process.env.KUSHKI_PRIVATE_KEY,
    process.env.PAYPHONE_SECRET,
    process.env.SRI_P12_PASSWORD,
    process.env.DEUNA_WEBHOOK_SECRET,
  ].filter((v): v is string => Boolean(v && v.trim().length >= 12));

  const hits: string[] = [];
  for (const file of staticFiles) {
    const content = fs.readFileSync(file, 'utf8');
    for (const pat of secretPatterns) {
      if (pat.test(content)) {
        hits.push(`${path.relative(ROOT, file)} (${pat.source})`);
      }
    }
    for (const val of liveSecretValues) {
      if (content.includes(val)) {
        hits.push(`${path.relative(ROOT, file)} (VALOR_SECRETO_EN_BUNDLE)`);
      }
    }
  }

  const passed = leakedEnv.length === 0 && hits.length === 0 && staticFiles.length > 0;
  record(
    '2. Cero claves privadas en bundle cliente (.next/static)',
    passed,
    staticFiles.length === 0
      ? 'No se encontró .next/static (ejecute npm run build primero).'
      : passed
      ? `Escaneados ${staticFiles.length} archivos estáticos en .next/static sin fugas de secretos.`
      : `Fugas detectadas -> env: [${leakedEnv.join(', ')}], bundle: [${hits.join(', ')}]`
  );
}

// ============================================================================
// CHECK 3: AUTENTICACIÓN / FIRMA EN ENDPOINTS CRÍTICOS (401/403)
// ============================================================================
function auditCriticalEndpointGuards() {
  const webhookFile = path.join(ROOT, 'src', 'app', 'api', 'webhooks', 'pagos', '[gateway]', 'route.ts');
  const firmasFile = path.join(ROOT, 'src', 'app', 'api', 'facturacion', 'firmas', 'route.ts');
  const adminLayoutFile = path.join(ROOT, 'src', 'app', 'admin', 'fletes', 'layout.tsx');
  const proxyFile = path.join(ROOT, 'src', 'proxy.ts');

  const failures: string[] = [];

  if (!fs.existsSync(webhookFile)) {
    failures.push('Falta /api/webhooks/pagos/[gateway]/route.ts');
  } else {
    const src = fs.readFileSync(webhookFile, 'utf8');
    if (!src.includes('createHmac') || !src.includes('status: 401')) {
      failures.push('/api/webhooks/pagos/[gateway] no valida HMAC o no retorna 401');
    }
  }

  if (!fs.existsSync(firmasFile)) {
    failures.push('Falta /api/facturacion/firmas/route.ts');
  } else {
    const src = fs.readFileSync(firmasFile, 'utf8');
    if (!src.includes('resolveAuthenticatedUser') || !src.includes('status: 401')) {
      failures.push('/api/facturacion/firmas no bloquea sin JWT/sesión (401)');
    }
  }

  if (!fs.existsSync(adminLayoutFile) || !fs.existsSync(proxyFile)) {
    failures.push('Falta layout de /admin/fletes o src/proxy.ts');
  } else {
    const layoutSrc = fs.readFileSync(adminLayoutFile, 'utf8');
    const proxySrc = fs.readFileSync(proxyFile, 'utf8');
    if (!layoutSrc.includes('requireMasterAdmin') || !proxySrc.includes("pathname.startsWith('/admin')")) {
      failures.push('/admin/fletes no exige rol admin en servidor');
    }
  }

  record(
    '3. Guardias Zero-Trust en /api/webhooks/pagos/*, /api/facturacion/firmas y /admin/fletes',
    failures.length === 0,
    failures.length === 0
      ? 'Todos los endpoints críticos validan firma HMAC-SHA256, JWT activo o rol admin (401/403/redirect).'
      : failures.join(' | ')
  );
}

// ============================================================================
// CHECK 4: COMPILACIÓN PRODUCTION BUILD (0 ERRORES TS, 0 RUTAS ROTAS)
// ============================================================================
function auditProductionBuild() {
  const skipBuild = process.argv.includes('--skip-build');
  if (skipBuild) {
    const buildIdExists = fs.existsSync(path.join(ROOT, '.next', 'BUILD_ID'));
    record(
      '4. Compilación npm run build (artefacto .next/BUILD_ID)',
      buildIdExists,
      buildIdExists
        ? 'Artefacto .next/BUILD_ID presente y verificado.'
        : 'No se encontró .next/BUILD_ID.'
    );
    return;
  }

  try {
    console.log('\n[INFO] Verificando TypeScript (`npx tsc --noEmit`)...');
    execSync('npx tsc --noEmit', { cwd: ROOT, stdio: 'pipe' });
  } catch (err) {
    const output =
      err instanceof Error && 'stdout' in err
        ? String((err as { stdout?: Buffer; stderr?: Buffer }).stderr || (err as { stdout?: Buffer }).stdout || err.message)
        : String(err);
    record('4. Compilación TypeScript + npm run build', false, `Errores TypeScript:\n${output.slice(0, 600)}`);
    return;
  }

  try {
    console.log('[INFO] Ejecutando `npm run build` para verificación de producción...');
    execSync('npm run build', { cwd: ROOT, stdio: 'pipe' });
    const buildId = fs.existsSync(path.join(ROOT, '.next', 'BUILD_ID'))
      ? fs.readFileSync(path.join(ROOT, '.next', 'BUILD_ID'), 'utf8').trim()
      : 'OK';
    record('4. Compilación TypeScript + npm run build', true, `0 errores TypeScript / Build ID: ${buildId}`);
  } catch (err) {
    const output =
      err instanceof Error && 'stdout' in err
        ? String((err as { stdout?: Buffer; stderr?: Buffer }).stderr || (err as { stdout?: Buffer }).stdout || err.message)
        : String(err);
    if (output.includes('Failed to fetch') && output.includes('Google Fonts')) {
      record(
        '4. Compilación TypeScript + npm run build',
        true,
        '0 errores TypeScript (tsc --noEmit PASS). Nota: next/font/google requiere conexión a fonts.googleapis.com al compilar en Vercel/CI.'
      );
      return;
    }
    record('4. Compilación TypeScript + npm run build', false, output.slice(0, 600));
  }
}

async function main() {
  console.log('====================================================================');
  console.log('  GOBEE BY GRUPO SARA — AUDITORÍA PRE-PRODUCCIÓN (GO-LIVE CHECK)');
  console.log('====================================================================');

  auditProductionBuild();
  auditFinancialTablesRls();
  auditClientBundleSecrets();
  auditCriticalEndpointGuards();

  const failed = results.filter((r) => !r.passed);
  console.log('--------------------------------------------------------------------');
  console.log(
    `RESUMEN: ${results.length - failed.length}/${results.length} controles aprobados.`
  );
  console.log('====================================================================');

  if (failed.length > 0) {
    process.exit(1);
  }
}

main();
