// ============================================================================
// CATÁLOGO GEOGRÁFICO DEL ECUADOR Y MOTOR PURO DE ZONIFICACIÓN / VIGENCIA
// (Archivo libre de 'use server' para compatibilidad estricta con Next.js 16 Turbopack)
// ============================================================================

export type GobeeAudienceTarget = 'pasajero' | 'conductor' | 'ambos';
export type GobeeZoneScope = 'todos' | 'pais' | 'provincia' | 'ciudad';
export type GobeeExecutionStatus = 'en_ejecucion' | 'programada' | 'finalizada' | 'pausada';

export interface GobeeScheduledNotification {
  id: string;
  titulo: string;
  mensaje: string;
  audiencia: GobeeAudienceTarget;
  fechaInicio: string; // ISO string o YYYY-MM-DDTHH:mm
  fechaFin: string;    // ISO string o YYYY-MM-DDTHH:mm
  alcanceZona: GobeeZoneScope;
  pais: string;
  provincia: string;
  ciudad: string;
  bonoRecargaMinUSD?: number;
  bonoRegaloUSD?: number;
  pausada?: boolean;
  createdAt: string;
}

export const ECUADOR_PROVINCIAS_CIUDADES: Record<string, string[]> = {
  Azuay: ['Cuenca', 'Gualaceo', 'Paute', 'Santa Isabel', 'Camilo Ponce Enríquez'],
  Bolívar: ['Guaranda', 'San Miguel', 'Caluma', 'Chillanes'],
  Cañar: ['Azogues', 'La Troncal', 'Cañar', 'Biblián'],
  Carchi: ['Tulcán', 'San Gabriel', 'Mira', 'Bolívar'],
  Chimborazo: ['Riobamba', 'Guano', 'Alausí', 'Cumandá'],
  Cotopaxi: ['Latacunga', 'La Maná', 'Salcedo', 'Pujilí', 'Saquisilí'],
  'El Oro': ['Machala', 'Pasaje', 'Santa Rosa', 'Huaquillas', 'El Guabo', 'Piñas', 'Zaruma'],
  Esmeraldas: ['Esmeraldas', 'Quinindé', 'Atacames', 'San Lorenzo', 'Muisne'],
  Galápagos: ['Puerto Ayora', 'Puerto Baquerizo Moreno', 'Puerto Villamil'],
  Guayas: ['Guayaquil', 'Durán', 'Samborondón', 'Daule', 'Milagro', 'Playas', 'Naranjal'],
  Imbabura: ['Ibarra', 'Otavalo', 'Cotacachi', 'Atuntaqui'],
  Loja: [
    'Loja',
    'Cariamanga',
    'Catamayo',
    'Macará',
    'Catacocha',
    'Alamor',
    'Saraguro',
    'Celica',
    'Zapotillo',
    'Gonzanamá',
  ],
  'Los Ríos': ['Babahoyo', 'Quevedo', 'Ventanas', 'Vinces', 'Buena Fe'],
  Manabí: ['Portoviejo', 'Manta', 'Chone', 'Montecristi', 'Jipijapa', 'Bahía de Caráquez', 'El Carmen'],
  'Morona Santiago': ['Macas', 'Gualaquiza', 'Sucúa', 'Méndez'],
  Napo: ['Tena', 'Archidona', 'El Chaco'],
  Orellana: ['Francisco de Orellana (Coca)', 'La Joya de los Sachas', 'Loreto'],
  Pastaza: ['Puyo', 'Mera', 'Santa Clara'],
  Pichincha: ['Quito', 'Sangolquí', 'Cayambe', 'Machachi', 'Tabacundo', 'Pedro Vicente Maldonado'],
  'Santa Elena': ['Santa Elena', 'La Libertad', 'Salinas'],
  'Santo Domingo de los Tsáchilas': ['Santo Domingo', 'La Concordia'],
  Sucumbíos: ['Nueva Loja (Lago Agrio)', 'Shushufindi', 'Cascales'],
  Tungurahua: ['Ambato', 'Baños de Agua Santa', 'Pelileo', 'Píllaro'],
  'Zamora Chinchipe': ['Zamora', 'Yantzaza', 'El Pangui', 'Zumba'],
};

export const LISTA_PROVINCIAS_ECUADOR = Object.keys(ECUADOR_PROVINCIAS_CIUDADES);

// Coordenadas aproximadas de capitales/ciudades clave para inferir zona automática desde el GPS del celular
const CITY_CENTROIDS: Array<{ ciudad: string; provincia: string; lat: number; lng: number }> = [
  { ciudad: 'Loja', provincia: 'Loja', lat: -3.9931, lng: -79.2042 },
  { ciudad: 'Cariamanga', provincia: 'Loja', lat: -4.3281, lng: -79.5556 },
  { ciudad: 'Catamayo', provincia: 'Loja', lat: -3.9866, lng: -79.3592 },
  { ciudad: 'Macará', provincia: 'Loja', lat: -4.3789, lng: -79.9436 },
  { ciudad: 'Quito', provincia: 'Pichincha', lat: -0.1807, lng: -78.4678 },
  { ciudad: 'Guayaquil', provincia: 'Guayas', lat: -2.171, lng: -79.9224 },
  { ciudad: 'Cuenca', provincia: 'Azuay', lat: -2.9001, lng: -79.0059 },
  { ciudad: 'Machala', provincia: 'El Oro', lat: -3.2581, lng: -79.9554 },
  { ciudad: 'Manta', provincia: 'Manabí', lat: -0.9677, lng: -80.7089 },
  { ciudad: 'Portoviejo', provincia: 'Manabí', lat: -1.0546, lng: -80.4545 },
  { ciudad: 'Ambato', provincia: 'Tungurahua', lat: -1.2491, lng: -78.6168 },
  { ciudad: 'Santo Domingo', provincia: 'Santo Domingo de los Tsáchilas', lat: -0.2531, lng: -79.1754 },
  { ciudad: 'Ibarra', provincia: 'Imbabura', lat: 0.3517, lng: -78.1223 },
  { ciudad: 'Riobamba', provincia: 'Chimborazo', lat: -1.6636, lng: -78.6546 },
  { ciudad: 'Zamora', provincia: 'Zamora Chinchipe', lat: -4.0692, lng: -78.9567 },
];

export function normalizeText(str: string | undefined | null): string {
  return (str || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Infiere ciudad y provincia aproximadas a partir de latitud/longitud GPS en Ecuador
 */
export function inferEcuadorZoneFromCoords(
  lat: number,
  lng: number
): { pais: string; provincia: string; ciudad: string } {
  let closest = CITY_CENTROIDS[0];
  let bestDistSq = Infinity;

  for (const c of CITY_CENTROIDS) {
    const dLat = lat - c.lat;
    const dLng = lng - c.lng;
    const distSq = dLat * dLat + dLng * dLng;
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      closest = c;
    }
  }

  // Si está dentro de ~85 km de un centroide conocido, asignar ciudad; si es más lejano, mantener provincia más cercana
  const approxKm = Math.sqrt(bestDistSq) * 111;
  return {
    pais: 'Ecuador',
    provincia: closest.provincia,
    ciudad: approxKm <= 45 ? closest.ciudad : '',
  };
}

/**
 * Calcula en tiempo real el estado de ejecución automática de una notificación según su ventana de fechas.
 */
export function computeNotificationExecutionStatus(
  notif: Pick<GobeeScheduledNotification, 'fechaInicio' | 'fechaFin' | 'pausada'>,
  now: Date = new Date()
): GobeeExecutionStatus {
  if (notif.pausada) return 'pausada';

  const startMs = new Date(notif.fechaInicio).getTime();
  const endMs = new Date(notif.fechaFin).getTime();
  const nowMs = now.getTime();

  if (!Number.isNaN(startMs) && nowMs < startMs) {
    return 'programada';
  }
  if (!Number.isNaN(endMs) && nowMs > endMs) {
    return 'finalizada';
  }
  return 'en_ejecucion';
}

/**
 * Evalúa si una notificación zonificada aplica para la ubicación detectada del usuario.
 * Si el usuario aún no comparte ubicación exacta, recibe las globales, nacionales y provinciales/locales abiertas.
 */
export function doesNotificationMatchUserZone(
  notif: Pick<GobeeScheduledNotification, 'alcanceZona' | 'pais' | 'provincia' | 'ciudad'>,
  userZone?: { pais?: string; provincia?: string; ciudad?: string }
): boolean {
  if (notif.alcanceZona === 'todos') return true;

  const uPais = normalizeText(userZone?.pais || 'Ecuador');
  const uProv = normalizeText(userZone?.provincia);
  const uCity = normalizeText(userZone?.ciudad);

  if (notif.alcanceZona === 'pais') {
    return !notif.pais || normalizeText(notif.pais) === uPais;
  }

  if (notif.alcanceZona === 'provincia') {
    if (!uProv) return true; // Si aún no hay GPS del usuario, no ocultarle campañas activas
    return normalizeText(notif.provincia) === uProv;
  }

  if (notif.alcanceZona === 'ciudad') {
    if (!uCity && !uProv) return true;
    if (uCity && normalizeText(notif.ciudad) === uCity) return true;
    if (!uCity && uProv && normalizeText(notif.provincia) === uProv) return true;
    return false;
  }

  return true;
}

export function formatZoneLabel(
  n: Pick<GobeeScheduledNotification, 'alcanceZona' | 'pais' | 'provincia' | 'ciudad'>
): string {
  if (n.alcanceZona === 'todos') return 'Todos (Global)';
  if (n.alcanceZona === 'pais') return `País: ${n.pais || 'Ecuador'}`;
  if (n.alcanceZona === 'provincia') return `Prov. ${n.provincia || 'Ecuador'}`;
  if (n.alcanceZona === 'ciudad') {
    return `${n.ciudad || 'Ciudad'}${n.provincia ? ` (${n.provincia})` : ''}`;
  }
  return 'Todos';
}

export function formatAudienceLabel(aud: GobeeAudienceTarget): string {
  if (aud === 'pasajero') return 'Pasajeros';
  if (aud === 'conductor') return 'Conductores';
  return 'Ambos (Pasajeros y Conductores)';
}

/**
 * Convierte un input datetime-local ('YYYY-MM-DDTHH:mm', hora de Ecuador UTC-05:00)
 * a ISO-8601 con offset explícito para almacenamiento consistente en Postgres timestamptz.
 */
export function ecuadorLocalInputToIso(val: string): string {
  const clean = (val || '').trim();
  if (!clean) return new Date().toISOString();
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(clean)) {
    return `${clean}:00-05:00`;
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(clean)) {
    return `${clean}-05:00`;
  }
  const parsed = new Date(clean);
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
}

/**
 * Convierte un timestamp ISO/timestamptz al formato 'YYYY-MM-DDTHH:mm' en hora de Ecuador (UTC-05:00).
 */
export function isoToEcuadorLocalInput(iso: string): string {
  const clean = (iso || '').trim();
  if (!clean) return '';
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(clean)) {
    return clean;
  }
  const d = new Date(clean);
  if (Number.isNaN(d.getTime())) return clean.slice(0, 16);
  const ecMs = d.getTime() - 5 * 60 * 60 * 1000;
  return new Date(ecMs).toISOString().slice(0, 16);
}
