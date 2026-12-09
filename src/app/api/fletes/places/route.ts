import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

interface CategoryMapping {
  keywords: string[];
  osmTags: Array<{ key: string; value: string }>;
  icono: string;
  label: string;
}

const COMMERCIAL_CATEGORIES: CategoryMapping[] = [
  {
    keywords: ['floristeria', 'flores', 'flor'],
    osmTags: [{ key: 'shop', value: 'florist' }],
    icono: '💐',
    label: 'Floristería',
  },
  {
    keywords: ['farmacia', 'botica', 'drogueria', 'fybeca', 'sana sana', 'cruz azul', 'medicity', 'economica'],
    osmTags: [{ key: 'amenity', value: 'pharmacy' }],
    icono: '💊',
    label: 'Farmacia',
  },
  {
    keywords: ['ferreteria', 'materiales', 'construccion', 'kywi', 'ferremundo', 'disensa'],
    osmTags: [
      { key: 'shop', value: 'hardware' },
      { key: 'shop', value: 'doityourself' },
      { key: 'shop', value: 'trade' },
    ],
    icono: '🛠️',
    label: 'Ferretería',
  },
  {
    keywords: ['panaderia', 'pasteleria', 'pan', 'reposteria'],
    osmTags: [
      { key: 'shop', value: 'bakery' },
      { key: 'shop', value: 'pastry' },
    ],
    icono: '🥐',
    label: 'Panadería',
  },
  {
    keywords: ['clinica', 'hospital', 'centro de salud', 'iess', 'emergencia', 'medico'],
    osmTags: [
      { key: 'amenity', value: 'clinic' },
      { key: 'amenity', value: 'hospital' },
      { key: 'amenity', value: 'doctors' },
    ],
    icono: '🏥',
    label: 'Salud / Clínica',
  },
  {
    keywords: ['supermercado', 'tienda', 'minimarket', 'comisariato', 'supermaxi', 'megamaxi', 'aki', 'tia', 'coral', 'santa maria', 'despensa', 'viveres'],
    osmTags: [
      { key: 'shop', value: 'supermarket' },
      { key: 'shop', value: 'convenience' },
    ],
    icono: '🛒',
    label: 'Supermercado / Tienda',
  },
  {
    keywords: ['gasolinera', 'estacion de servicio', 'combustible', 'petroecuador', 'primax', 'ps', 'terpel', 'masgas'],
    osmTags: [{ key: 'amenity', value: 'fuel' }],
    icono: '⛽',
    label: 'Gasolinera',
  },
  {
    keywords: ['banco', 'cajero', 'cooperativa', 'pichincha', 'guayaquil', 'produbanco', 'pacifico', 'austro', 'bolivariano', 'jep', 'mushuc runa', 'banecuador'],
    osmTags: [
      { key: 'amenity', value: 'bank' },
      { key: 'amenity', value: 'atm' },
    ],
    icono: '🏦',
    label: 'Banco / Cooperativa',
  },
  {
    keywords: ['restaurante', 'comida', 'asadero', 'pizzeria', 'cafeteria', 'cafe', 'pollo', 'mariscos', 'cevicheria', 'encebollado', 'almuerzo'],
    osmTags: [
      { key: 'amenity', value: 'restaurant' },
      { key: 'amenity', value: 'fast_food' },
      { key: 'amenity', value: 'cafe' },
    ],
    icono: '🍽️',
    label: 'Restaurante / Café',
  },
  {
    keywords: ['hotel', 'hostal', 'hospedaje', 'motel', 'posada'],
    osmTags: [
      { key: 'tourism', value: 'hotel' },
      { key: 'tourism', value: 'hostel' },
      { key: 'tourism', value: 'guest_house' },
    ],
    icono: '🏨',
    label: 'Hotel / Hospedaje',
  },
  {
    keywords: ['mecanica', 'taller', 'vulcanizadora', 'lubricadora', 'lavadora'],
    osmTags: [
      { key: 'shop', value: 'car_repair' },
      { key: 'craft', value: 'car_repair' },
    ],
    icono: '🔧',
    label: 'Mecánica / Taller',
  },
  {
    keywords: ['escuela', 'colegio', 'universidad', 'instituto', 'unidad educativa', 'facultad', 'campus'],
    osmTags: [
      { key: 'amenity', value: 'school' },
      { key: 'amenity', value: 'college' },
      { key: 'amenity', value: 'university' },
    ],
    icono: '🎓',
    label: 'Educación',
  },
  {
    keywords: ['iglesia', 'catedral', 'templo', 'capilla', 'parroquia'],
    osmTags: [{ key: 'amenity', value: 'place_of_worship' }],
    icono: '⛪',
    label: 'Iglesia',
  },
  {
    keywords: ['parque', 'plaza', 'estadio', 'cancha', 'coliseo'],
    osmTags: [{ key: 'leisure', value: 'park' }],
    icono: '🌳',
    label: 'Parque / Plaza',
  },
  {
    keywords: ['terminal', 'bus', 'aeropuerto', 'parada'],
    osmTags: [{ key: 'amenity', value: 'bus_station' }],
    icono: '🚌',
    label: 'Terminal / Transporte',
  },
  {
    keywords: ['mercado', 'feria', 'centro comercial', 'mall', 'galeria'],
    osmTags: [
      { key: 'amenity', value: 'marketplace' },
      { key: 'shop', value: 'mall' },
    ],
    icono: '🛍️',
    label: 'Mercado / Centro Comercial',
  },
  {
    keywords: ['peluqueria', 'barberia', 'salon', 'estetica', 'spa'],
    osmTags: [
      { key: 'shop', value: 'hairdresser' },
      { key: 'shop', value: 'beauty' },
    ],
    icono: '💈',
    label: 'Peluquería / Salón',
  },
  {
    keywords: ['veterinaria', 'mascotas', 'pet'],
    osmTags: [{ key: 'amenity', value: 'veterinary' }],
    icono: '🐾',
    label: 'Veterinaria',
  },
  {
    keywords: ['libreria', 'papeleria', 'copiadora', 'imprenta'],
    osmTags: [
      { key: 'shop', value: 'stationery' },
      { key: 'shop', value: 'books' },
    ],
    icono: '📚',
    label: 'Papelería / Librería',
  },
  {
    keywords: ['odontologia', 'dentista', 'dental'],
    osmTags: [{ key: 'amenity', value: 'dentist' }],
    icono: '🦷',
    label: 'Odontología',
  },
  {
    keywords: ['gimnasio', 'gym', 'crossfit'],
    osmTags: [{ key: 'leisure', value: 'fitness_centre' }],
    icono: '🏋️',
    label: 'Gimnasio',
  },
];

function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function detectCategory(normalizedQuery: string): CategoryMapping | null {
  for (const cat of COMMERCIAL_CATEGORIES) {
    if (cat.keywords.some((kw) => normalizedQuery.includes(kw) || kw.startsWith(normalizedQuery))) {
      return cat;
    }
  }
  return null;
}

const ECUADOR_EXPLICIT_CITIES = [
  'quito', 'guayaquil', 'cuenca', 'loja', 'ambato', 'manta', 'machala',
  'portoviejo', 'riobamba', 'ibarra', 'esmeraldas', 'milagro', 'santo domingo',
  'latacunga', 'tulcan', 'babahoyo', 'quevedo', 'duran', 'salinas', 'santa elena',
  'zamora', 'macas', 'tena', 'puyo', 'coca', 'nueva loja', 'galapagos',
  'catamayo', 'cariamanga', 'macara', 'alamor', 'gonzanama', 'quilanga',
  'calvas', 'azogues', 'guaranda', 'machachi', 'cayambe', 'otavalo', 'playas',
  'chone', 'jipijapa', 'montecristi', 'dauLE', 'samborondon', 'pasaje', 'santa rosa',
];

function mentionsExplicitCity(normalizedQuery: string): boolean {
  return ECUADOR_EXPLICIT_CITIES.some((city) => {
    const rx = new RegExp(`\\b${city.toLowerCase()}\\b`, 'i');
    return rx.test(normalizedQuery);
  });
}

function buildFlexibleOsmRegex(input: string): string {
  const escaped = input.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return escaped.replace(/['’`´]/g, "['’`´]?").replace(/\s+/g, '.*');
}

export interface PlaceSuggestion {
  id: string;
  nombre: string;
  direccion: string;
  lat: number;
  lng: number;
  tipo: 'comercio' | 'calle' | 'canton';
  categoria: string;
  icono: string;
  distanceMeters: number | null;
  ciudad?: string;
  provincia?: string;
}

export async function GET(req: NextRequest) {
  try {
    const qRaw = req.nextUrl.searchParams.get('q') || '';
    const q = qRaw.trim();
    if (q.length < 2) {
      return NextResponse.json({ success: true, places: [] });
    }

    const latParam = Number(req.nextUrl.searchParams.get('lat'));
    const lngParam = Number(req.nextUrl.searchParams.get('lng'));
    const hasCoords =
      Number.isFinite(latParam) &&
      Number.isFinite(lngParam) &&
      latParam >= -6 &&
      latParam <= 2 &&
      lngParam >= -92 &&
      lngParam <= -74;

    const norm = normalizeText(q);
    const matchedCat = detectCategory(norm);
    const explicitCity = mentionsExplicitCity(norm);
    const safeRegex = buildFlexibleOsmRegex(q);
    const LOCAL_CITY_RADIUS_METERS = 30000;

    const results: PlaceSuggestion[] = [];

    // 1. Overpass local commercial POI & sector search (20km around user)
    const overpassPromise = (async () => {
      if (!hasCoords) return;
      try {
        const radius = 20000;
        const clauses: string[] = [];
        if (matchedCat) {
          for (const tag of matchedCat.osmTags) {
            clauses.push(`node["${tag.key}"="${tag.value}"](around:${radius},${latParam},${lngParam});`);
            clauses.push(`way["${tag.key}"="${tag.value}"](around:${radius},${latParam},${lngParam});`);
          }
        }
        // Search businesses, amenities, sectors/barrios, and streets around user
        clauses.push(`node["name"~"${safeRegex}",i](around:${radius},${latParam},${lngParam});`);
        clauses.push(`way["name"~"${safeRegex}",i](around:${radius},${latParam},${lngParam});`);
        clauses.push(`node["addr:suburb"~"${safeRegex}",i](around:${radius},${latParam},${lngParam});`);

        const overpassQuery = `[out:json][timeout:4];(${clauses.join('')});out center 18;`;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 4200);
        const res = await fetch('https://overpass-api.de/api/interpreter', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: `data=${encodeURIComponent(overpassQuery)}`,
          signal: controller.signal,
          cache: 'no-store',
        });
        clearTimeout(timer);

        if (!res.ok) return;
        const json = await res.json();
        const elements = Array.isArray(json?.elements) ? json.elements : [];

        for (const el of elements) {
          const elLat = typeof el.lat === 'number' ? el.lat : el.center?.lat;
          const elLng = typeof el.lon === 'number' ? el.lon : el.center?.lon;
          if (!Number.isFinite(elLat) || !Number.isFinite(elLng)) continue;

          const tags = el.tags || {};
          const rawName = tags.name || tags.brand || tags.operator || matchedCat?.label || q;
          const street = [tags['addr:street'], tags['addr:housenumber']].filter(Boolean).join(' ');
          const city = tags['addr:city'] || tags['addr:town'] || tags['addr:village'] || '';
          const dist = haversineMeters(latParam, lngParam, elLat, elLng);

          const isShopOrAmenity = Boolean(
            tags.shop || tags.amenity || tags.tourism || tags.craft || matchedCat
          );

          results.push({
            id: `osm-${el.type}-${el.id}`,
            nombre: String(rawName),
            direccion: [street, city].filter(Boolean).join(', ') || `${matchedCat?.label || 'Comercio'} cercano`,
            lat: elLat,
            lng: elLng,
            tipo: isShopOrAmenity ? 'comercio' : 'calle',
            categoria: matchedCat?.label || tags.shop || tags.amenity || 'Lugar',
            icono: matchedCat?.icono || (tags.shop ? '🏪' : tags.amenity ? '📍' : '🗺️'),
            distanceMeters: Math.round(dist),
            ciudad: city || undefined,
          });
        }
      } catch {
        // Silent fallback to Nominatim
      }
    })();

    // 2. Nominatim all-Ecuador search (biased to user's location with bounded=0)
    const nominatimPromise = (async () => {
      try {
        const params = new URLSearchParams({
          format: 'json',
          countrycodes: 'ec',
          addressdetails: '1',
          limit: '10',
          q,
        });
        if (hasCoords) {
          // ~30km viewbox; bounded=1 restricts to passenger's local city unless another city was explicitly typed
          const delta = 0.27;
          params.set(
            'viewbox',
            `${(lngParam - delta).toFixed(4)},${(latParam + delta).toFixed(4)},${(lngParam + delta).toFixed(4)},${(latParam - delta).toFixed(4)}`
          );
          params.set('bounded', explicitCity ? '0' : '1');
        }

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3800);
        const res = await fetch(`https://nominatim.openstreetmap.org/search?${params.toString()}`, {
          headers: {
            'User-Agent': 'GoBee-SaraConstructora/1.0 (https://sara-constructora.vercel.app)',
            'Accept-Language': 'es',
          },
          signal: controller.signal,
          cache: 'no-store',
        });
        clearTimeout(timer);

        if (!res.ok) return;
        const items = await res.json();
        if (!Array.isArray(items)) return;

        for (const item of items) {
          const lat = Number(item.lat);
          const lng = Number(item.lon);
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

          const addr = item.address || {};
          const city = addr.city || addr.town || addr.village || addr.county || '';
          const state = addr.state || '';
          const shortName =
            item.name ||
            addr.amenity ||
            addr.shop ||
            addr.road ||
            String(item.display_name || '').split(',')[0] ||
            q;
          const roadDetail = [addr.road, addr.suburb || addr.neighbourhood, city, state]
            .filter(Boolean)
            .slice(0, 3)
            .join(', ');

          const dist = hasCoords ? Math.round(haversineMeters(latParam, lngParam, lat, lng)) : null;
          const isPoi = item.class === 'shop' || item.class === 'amenity' || item.class === 'tourism';

          results.push({
            id: `nom-${item.place_id}`,
            nombre: String(shortName),
            direccion: roadDetail || String(item.display_name || ''),
            lat,
            lng,
            tipo: isPoi ? 'comercio' : addr.city || addr.town ? 'calle' : 'canton',
            categoria: isPoi ? matchedCat?.label || item.type || 'Comercio' : 'Dirección Ecuador',
            icono: isPoi ? matchedCat?.icono || '🏪' : '📍',
            distanceMeters: dist,
            ciudad: city || undefined,
            provincia: state || undefined,
          });
        }
      } catch {
        // Silent fallback
      }
    })();

    // 3. Google Places API (New) when GOOGLE_MAPS_API_KEY / GOOGLE_PLACES_API_KEY is configured
    const googlePlacesPromise = (async () => {
      const apiKey = process.env.GOOGLE_MAPS_API_KEY || process.env.GOOGLE_PLACES_API_KEY;
      if (!apiKey) return;
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3500);
        const bodyPayload: Record<string, unknown> = {
          textQuery: q,
          languageCode: 'es',
          regionCode: 'EC',
          maxResultCount: 8,
        };
        if (hasCoords) {
          bodyPayload.locationBias = {
            circle: {
              center: { latitude: latParam, longitude: lngParam },
              radius: explicitCity ? 50000.0 : 25000.0,
            },
          };
        }
        const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': apiKey,
            'X-Goog-FieldMask':
              'places.id,places.displayName,places.formattedAddress,places.location,places.primaryTypeDisplayName',
          },
          body: JSON.stringify(bodyPayload),
          signal: controller.signal,
          cache: 'no-store',
        });
        clearTimeout(timer);
        if (!res.ok) return;
        const json = await res.json();
        const places = Array.isArray(json?.places) ? json.places : [];
        for (const p of places) {
          const lat = Number(p?.location?.latitude);
          const lng = Number(p?.location?.longitude);
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
          const dist = hasCoords ? Math.round(haversineMeters(latParam, lngParam, lat, lng)) : null;
          results.push({
            id: `gplace-${p.id || `${lat}-${lng}`}`,
            nombre: String(p?.displayName?.text || q),
            direccion: String(p?.formattedAddress || 'Ecuador'),
            lat,
            lng,
            tipo: 'comercio',
            categoria: String(p?.primaryTypeDisplayName?.text || matchedCat?.label || 'Comercio'),
            icono: matchedCat?.icono || '🏪',
            distanceMeters: dist,
          });
        }
      } catch {
        // Silent fallback to OSM
      }
    })();

    await Promise.all([googlePlacesPromise, overpassPromise, nominatimPromise]);

    // Deduplicate by normalized name + proximity (<120m)
    const deduped: PlaceSuggestion[] = [];
    for (const r of results) {
      const rNorm = normalizeText(r.nombre);
      const exists = deduped.some((d) => {
        if (normalizeText(d.nombre) === rNorm) {
          return haversineMeters(d.lat, d.lng, r.lat, r.lng) < 120;
        }
        return false;
      });
      if (!exists) deduped.push(r);
    }

    // Strictly restrict to passenger's local city (<= 30km) unless user explicitly typed another city
    const scopedResults =
      hasCoords && !explicitCity
        ? deduped.filter((r) => typeof r.distanceMeters === 'number' && r.distanceMeters <= LOCAL_CITY_RADIUS_METERS)
        : deduped;

    // Sort: local <= 25km first (by distanceMeters), then rest of Ecuador
    scopedResults.sort((a, b) => {
      const aDist = a.distanceMeters ?? Number.MAX_SAFE_INTEGER;
      const bDist = b.distanceMeters ?? Number.MAX_SAFE_INTEGER;
      const aLocal = aDist <= 25000 ? 0 : 1;
      const bLocal = bDist <= 25000 ? 0 : 1;
      if (aLocal !== bLocal) return aLocal - bLocal;
      // Prefer comercio slightly over generic street when distances are very close (<300m)
      if (Math.abs(aDist - bDist) < 300) {
        if (a.tipo === 'comercio' && b.tipo !== 'comercio') return -1;
        if (b.tipo === 'comercio' && a.tipo !== 'comercio') return 1;
      }
      return aDist - bDist;
    });

    const formattedResults = scopedResults.slice(0, 12).map((item) => {
      const distKm =
        typeof item.distanceMeters === 'number'
          ? +(item.distanceMeters / 1000).toFixed(2)
          : undefined;
      const catMapped =
        item.icono === '🏥' || item.icono === '💊'
          ? 'salud'
          : item.icono === '🎓'
          ? 'educacion'
          : item.icono === '🚌' || item.icono === '⛽'
          ? 'transporte'
          : item.tipo === 'calle'
          ? 'calle'
          : 'comercio';
      return {
        id: item.id,
        title: `${item.icono} ${item.nombre}`,
        subtitle: item.direccion,
        fullLabel: `${item.nombre} — ${item.direccion}`,
        lat: item.lat,
        lng: item.lng,
        category: catMapped,
        city: item.ciudad || 'Ecuador',
        distanceKm: distKm,
        source: 'gobee-places-ec',
      };
    });

    return NextResponse.json({
      success: true,
      results: formattedResults,
      places: scopedResults.slice(0, 12),
      matchedCategory: matchedCat?.label || null,
    });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Error buscando comercios' },
      { status: 500 }
    );
  }
}
