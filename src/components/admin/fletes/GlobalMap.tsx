'use client';
import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import {
  AlertTriangle,
  Download,
  Filter,
  Layers,
  Map,
  MapPin,
  Navigation,
  PhoneCall,
  RotateCcw,
  Search,
  ShieldAlert,
  Star,
  Truck,
  Volume2,
  VolumeX,
  CheckCircle,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import { SaraFletesRealtimeService } from '@/lib/services/saraFletesRealtimeService';
import { createClient } from '@/lib/supabase/client';
import type { MapActiveTrip, MapSosMarker } from './MapLeaflet';

interface SosAlertRecord {
  id: string;
  user_id?: string | null;
  role: string;
  lat: number | null;
  lng: number | null;
  status: string;
  reason?: string | null;
  trail?: [number, number][];
  created_at: string;
}

interface SosEvidenceItem {
  name: string;
  path: string;
  signedUrl: string;
  createdAt: string | null;
  size: number | null;
  isVideo: boolean;
}

function playSosSirenTone() {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(780, now);
    osc1.frequency.setValueAtTime(980, now + 0.18);
    osc1.frequency.setValueAtTime(780, now + 0.36);
    gain1.gain.setValueAtTime(0.14, now);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.65);

    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.68);
  } catch {
    // Browser autoplay policy may block until first interaction
  }
}

const MapLeaflet = dynamic(() => import('./MapLeaflet'), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full flex items-center justify-center bg-slate-100 dark:bg-slate-800 text-slate-500 font-medium">
      Cargando mapa satelital y flota en tiempo real...
    </div>
  )
});

export interface DriverMapItem {
  id: string | number;
  name: string;
  plan: 'VIP' | 'Estándar' | 'Basico';
  status: 'Disponible' | 'En Viaje';
  vehicle: string;
  plate: string;
  tipoVehiculo: string;
  latitud: number;
  longitud: number;
  pais: string;
  provincia: string;
  canton: string;
  ciudad: string;
  origen: string;
  destino: string;
  cliente: string;
}

// Flota nacional de transportistas calibrada con SARA Fletes
const INITIAL_DRIVERS: DriverMapItem[] = [
  { 
    id: 'FLT-06', 
    name: 'David Sarango', 
    plan: 'VIP', 
    status: 'Disponible', 
    vehicle: 'Camioneta Pickup 1.2T · SARA', 
    plate: 'LFA-9012', 
    tipoVehiculo: 'PICKUP_1T', 
    latitud: -4.3297, 
    longitud: -79.5586, 
    pais: 'Ecuador', 
    provincia: 'Loja', 
    canton: 'Calvas', 
    ciudad: 'Cariamanga', 
    origen: 'Cariamanga Centro', 
    destino: 'Zona Sur Calvas', 
    cliente: 'GRUPO SARA' 
  },
  { 
    id: 'FLT-01', 
    name: 'Manuel Cárdenas', 
    plan: 'VIP', 
    status: 'Disponible', 
    vehicle: 'Camioneta 1T', 
    plate: 'LBA-3421', 
    tipoVehiculo: 'PICKUP_1T', 
    latitud: -4.3267, 
    longitud: -79.5576, 
    pais: 'Ecuador', 
    provincia: 'Loja', 
    canton: 'Calvas', 
    ciudad: 'Cariamanga', 
    origen: 'Cariamanga', 
    destino: 'Lucero', 
    cliente: 'Ferretería Central' 
  },
  { 
    id: 'FLT-07', 
    name: 'Pedro Jimbo', 
    plan: 'Estándar', 
    status: 'Disponible', 
    vehicle: 'Furgón 3T Urbano', 
    plate: 'LGA-6543', 
    tipoVehiculo: 'FURGON_3T', 
    latitud: -4.3305, 
    longitud: -79.5588, 
    pais: 'Ecuador', 
    provincia: 'Loja', 
    canton: 'Calvas', 
    ciudad: 'Cariamanga', 
    origen: 'N/A', 
    destino: 'N/A', 
    cliente: '' 
  },
  { 
    id: 'FLT-03', 
    name: 'Luis Toapanta', 
    plan: 'Basico', 
    status: 'Disponible', 
    vehicle: 'Furgoneta 3.5T Urbano', 
    plate: 'GCA-9876', 
    tipoVehiculo: 'FURGON_3T', 
    latitud: -2.1962, 
    longitud: -79.8862, 
    pais: 'Ecuador', 
    provincia: 'Guayas', 
    canton: 'Guayaquil', 
    ciudad: 'Guayaquil', 
    origen: 'N/A', 
    destino: 'N/A', 
    cliente: '' 
  },
  { 
    id: 'FLT-08', 
    name: 'Juan Pérez', 
    plan: 'VIP', 
    status: 'En Viaje', 
    vehicle: 'Camión Hino 5T', 
    plate: 'PCX-2041', 
    tipoVehiculo: 'CAMION_5T', 
    latitud: -0.2200, 
    longitud: -78.5100, 
    pais: 'Ecuador', 
    provincia: 'Pichincha', 
    canton: 'Quito', 
    ciudad: 'Quito', 
    origen: 'Av. Galo Plaza Lasso', 
    destino: 'Calderón', 
    cliente: 'Hormigonera Andina' 
  },
  { 
    id: 'FLT-04', 
    name: 'Mario López', 
    plan: 'VIP', 
    status: 'Disponible', 
    vehicle: 'Tráiler 20T', 
    plate: 'MAB-5544', 
    tipoVehiculo: 'TRACTO_3S3', 
    latitud: -1.0546, 
    longitud: -80.4545, 
    pais: 'Ecuador', 
    provincia: 'Manabí', 
    canton: 'Portoviejo', 
    ciudad: 'Portoviejo', 
    origen: 'N/A', 
    destino: 'N/A', 
    cliente: '' 
  },
  { 
    id: 'FLT-09', 
    name: 'Ana Gómez', 
    plan: 'Estándar', 
    status: 'Disponible', 
    vehicle: 'Furgoneta 1.5T', 
    plate: 'GBC-9876', 
    tipoVehiculo: 'FURGON_3T', 
    latitud: -2.1500, 
    longitud: -79.9200, 
    pais: 'Ecuador', 
    provincia: 'Guayas', 
    canton: 'Guayaquil', 
    ciudad: 'Guayaquil', 
    origen: 'N/A', 
    destino: 'N/A', 
    cliente: '' 
  },
  { 
    id: 'FLT-10', 
    name: 'Sofía Vélez', 
    plan: 'Estándar', 
    status: 'En Viaje', 
    vehicle: 'Camión 10T', 
    plate: 'XCA-9988', 
    tipoVehiculo: 'CAMION_10T', 
    latitud: -0.2507, 
    longitud: -78.5278, 
    pais: 'Ecuador', 
    provincia: 'Pichincha', 
    canton: 'Quito', 
    ciudad: 'Quito', 
    origen: 'Sur de Quito', 
    destino: 'Machachi', 
    cliente: 'Supermercados La Favorita' 
  },
  { 
    id: 'FLT-11', 
    name: 'Carlos Ruiz', 
    plan: 'Basico', 
    status: 'En Viaje', 
    vehicle: 'Camioneta 4x4', 
    plate: 'PBB-1122', 
    tipoVehiculo: 'PICKUP_1T', 
    latitud: -2.9001, 
    longitud: -79.0059, 
    pais: 'Ecuador', 
    provincia: 'Azuay', 
    canton: 'Cuenca', 
    ciudad: 'Cuenca', 
    origen: 'Cuenca', 
    destino: 'Azogues', 
    cliente: 'Ferretería El Hierro' 
  },
  { 
    id: 'FLT-05', 
    name: 'Jorge Encalada', 
    plan: 'VIP', 
    status: 'Disponible', 
    vehicle: 'Volqueta V3A 14m³', 
    plate: 'ODA-5512', 
    tipoVehiculo: 'VOLQUETA_V3A', 
    latitud: -3.2600, 
    longitud: -79.9600, 
    pais: 'Ecuador', 
    provincia: 'El Oro', 
    canton: 'Machala', 
    ciudad: 'Machala', 
    origen: 'N/A', 
    destino: 'N/A', 
    cliente: '' 
  },
  { 
    id: 'FLT-12', 
    name: 'Marco Vinicio Guamán', 
    plan: 'VIP', 
    status: 'Disponible', 
    vehicle: 'Tractocamión 3S3 30T', 
    plate: 'LEA-4321', 
    tipoVehiculo: 'TRACTO_3S3', 
    latitud: -3.9931, 
    longitud: -79.2042, 
    pais: 'Ecuador', 
    provincia: 'Loja', 
    canton: 'Loja', 
    ciudad: 'Loja', 
    origen: 'N/A', 
    destino: 'N/A', 
    cliente: '' 
  }
];

// Nomenclátor Cantonal por Provincia del Ecuador
const CANTONES_POR_PROVINCIA: Record<string, string[]> = {
  'Loja': ['Todos los Cantones', 'Calvas', 'Loja', 'Catamayo', 'Macará', 'Paltas', 'Gonzanamá', 'Celica', 'Saraguro', 'Espíndola', 'Puyango', 'Zapotillo', 'Pindal', 'Chaguarpamba', 'Quilanga', 'Sozoranga', 'Olmedo'],
  'Pichincha': ['Todos los Cantones', 'Quito', 'Rumiñahui', 'Mejía', 'Cayambe', 'Pedro Moncayo', 'San Miguel de los Bancos', 'Pedro Vicente Maldonado', 'Puerto Quito'],
  'Guayas': ['Todos los Cantones', 'Guayaquil', 'Samborondón', 'Daule', 'Durán', 'Milagro', 'Salitre', 'Playas', 'Balao', 'Balzar', 'Colimes', 'El Empalme', 'El Triunfo', 'Naranjal', 'Naranjito', 'Palestina', 'Pedro Carbo', 'Santa Lucía', 'Yaguachi'],
  'Azuay': ['Todos los Cantones', 'Cuenca', 'Gualaceo', 'Paute', 'Santa Isabel', 'Chordeleg', 'Girón', 'Nabón', 'Sigsig', 'Pucará', 'San Fernando'],
  'Manabí': ['Todos los Cantones', 'Portoviejo', 'Manta', 'Chone', 'Montecristi', 'Jipijapa', 'Sucre', 'Pedernales', 'El Carmen', 'Bolívar', 'Rocafuerte', 'Tosagua', 'Flavio Alfaro', 'Paján', 'Puerto López', 'Santa Ana'],
  'Tungurahua': ['Todos los Cantones', 'Ambato', 'Baños de Agua Santa', 'Pelileo', 'Píllaro', 'Cevallos', 'Mocha', 'Quero', 'Tisaleo'],
  'El Oro': ['Todos los Cantones', 'Machala', 'Pasaje', 'Santa Rosa', 'Arenillas', 'Piñas', 'Zaruma', 'Huaquillas', 'Balsas', 'Chilla', 'El Guabo', 'Marcabelí', 'Portovelo'],
  'Santo Domingo': ['Todos los Cantones', 'Santo Domingo', 'La Concordia'],
  'Chimborazo': ['Todos los Cantones', 'Riobamba', 'Guano', 'Alausí', 'Colta', 'Chambo', 'Cumandá', 'Pallatanga'],
  'Imbabura': ['Todos los Cantones', 'Ibarra', 'Otavalo', 'Cotacachi', 'Antonio Ante', 'Pimampiro', 'Urcuquí'],
  'Cotopaxi': ['Todos los Cantones', 'Latacunga', 'La Maná', 'Pujilí', 'Salcedo', 'Saquisilí', 'Sigchos'],
  'Esmeraldas': ['Todos los Cantones', 'Esmeraldas', 'Atacames', 'Quinindé', 'San Lorenzo', 'Muisne'],
  'Los Ríos': ['Todos los Cantones', 'Babahoyo', 'Quevedo', 'Ventanas', 'Vinces', 'Buena Fe', 'Montalvo'],
  'Santa Elena': ['Todos los Cantones', 'Santa Elena', 'Salinas', 'La Libertad'],
  'Carchi': ['Todos los Cantones', 'Tulcán', 'Montúfar', 'Espejo', 'Mira', 'Bolívar', 'San Pedro de Huaca'],
  'Cañar': ['Todos los Cantones', 'Azogues', 'Cañar', 'La Troncal', 'Biblián'],
  'Pastaza': ['Todos los Cantones', 'Pastaza (Puyo)', 'Mera', 'Santa Clara', 'Arajuno'],
  'Morona Santiago': ['Todos los Cantones', 'Morona (Macas)', 'Gualaquiza', 'Sucúa', 'Limón Indanza'],
  'Napo': ['Todos los Cantones', 'Tena', 'Archidona', 'El Chaco', 'Quijos'],
  'Zamora Chinchipe': ['Todos los Cantones', 'Zamora', 'Yantzaza', 'Centinela del Cóndor', 'El Pangui'],
  'Sucumbíos': ['Todos los Cantones', 'Lago Agrio (Nueva Loja)', 'Shushufindi', 'Cuyabeno', 'Putumayo'],
  'Bolívar': ['Todos los Cantones', 'Guaranda', 'Caluma', 'Chimbo', 'Echeandía', 'San Miguel'],
  'Galápagos': ['Todos los Cantones', 'San Cristóbal', 'Santa Cruz', 'Isabela']
};

const PROVINCIAS_ECUADOR = [
  'Todas', 'Azuay', 'Bolívar', 'Cañar', 'Carchi', 'Chimborazo', 'Cotopaxi', 'El Oro', 'Esmeraldas', 'Galápagos', 'Guayas', 'Imbabura', 'Loja', 'Los Ríos', 'Manabí', 'Morona Santiago', 'Napo', 'Pastaza', 'Pichincha', 'Santa Elena', 'Santo Domingo', 'Sucumbíos', 'Tungurahua', 'Zamora Chinchipe'
];

const TIPOS_VEHICULOS = [
  { value: 'TODOS', label: 'Todos los Tipos de Vehículo' },
  { value: 'PICKUP_1T', label: 'Camioneta Pickup (1T - 1.2T)' },
  { value: 'FURGON_3T', label: 'Furgoneta / Furgón (1.5T - 3.5T)' },
  { value: 'CAMION_5T', label: 'Camión Mediano (5T)' },
  { value: 'CAMION_10T', label: 'Camión Pesado (10T)' },
  { value: 'VOLQUETA_V3A', label: 'Volqueta (14m³ / 27T)' },
  { value: 'TRACTO_3S3', label: 'Tráiler / Mula (20T - 30T)' }
];

const PROVINCE_CENTERS: Record<string, { lat: number; lng: number; zoom: number }> = {
  Azuay: { lat: -2.9001, lng: -79.0059, zoom: 10 },
  Bolívar: { lat: -1.5926, lng: -79.001, zoom: 10 },
  Cañar: { lat: -2.5597, lng: -78.9394, zoom: 10 },
  Carchi: { lat: 0.8119, lng: -77.7173, zoom: 10 },
  Chimborazo: { lat: -1.6635, lng: -78.6546, zoom: 10 },
  Cotopaxi: { lat: -0.9346, lng: -78.6155, zoom: 10 },
  'El Oro': { lat: -3.2581, lng: -79.9554, zoom: 10 },
  Esmeraldas: { lat: 0.9682, lng: -79.6517, zoom: 10 },
  Galápagos: { lat: -0.7436, lng: -90.3054, zoom: 9 },
  Guayas: { lat: -2.1894, lng: -79.8891, zoom: 10 },
  Imbabura: { lat: 0.3517, lng: -78.1223, zoom: 10 },
  Loja: { lat: -3.9931, lng: -79.2042, zoom: 10 },
  'Los Ríos': { lat: -1.8019, lng: -79.5344, zoom: 10 },
  Manabí: { lat: -1.0546, lng: -80.4544, zoom: 9 },
  'Morona Santiago': { lat: -2.3087, lng: -78.1114, zoom: 9 },
  Napo: { lat: -0.9938, lng: -77.8129, zoom: 10 },
  Orellana: { lat: -0.4665, lng: -76.9872, zoom: 10 },
  Pastaza: { lat: -1.4837, lng: -78.0026, zoom: 9 },
  Pichincha: { lat: -0.1807, lng: -78.4678, zoom: 10 },
  'Santa Elena': { lat: -2.2262, lng: -80.8587, zoom: 11 },
  'Santo Domingo': { lat: -0.253, lng: -79.1754, zoom: 11 },
  Sucumbíos: { lat: 0.0847, lng: -76.8828, zoom: 9 },
  Tungurahua: { lat: -1.2491, lng: -78.6167, zoom: 10 },
  'Zamora Chinchipe': { lat: -4.0692, lng: -78.9567, zoom: 10 },
};

const CANTON_CENTERS: Record<string, { lat: number; lng: number }> = {
  // Loja
  loja: { lat: -3.9931, lng: -79.2042 },
  calvas: { lat: -4.3275, lng: -79.5553 },
  catamayo: { lat: -3.9866, lng: -79.3592 },
  macará: { lat: -4.3818, lng: -79.9437 },
  paltas: { lat: -4.0486, lng: -79.6494 },
  saraguro: { lat: -3.6217, lng: -79.2392 },
  celica: { lat: -4.1022, lng: -79.9567 },
  gonzanamá: { lat: -4.2294, lng: -79.4353 },
  espíndola: { lat: -4.5789, lng: -79.4239 },
  puyango: { lat: -4.0208, lng: -80.0225 },
  zapotillo: { lat: -4.3872, lng: -80.2444 },
  // Pichincha
  quito: { lat: -0.1807, lng: -78.4678 },
  rumiñahui: { lat: -0.3341, lng: -78.4481 },
  mejía: { lat: -0.5117, lng: -78.5672 },
  cayambe: { lat: 0.0408, lng: -78.1453 },
  // Guayas
  guayaquil: { lat: -2.1894, lng: -79.8891 },
  samborondón: { lat: -1.9617, lng: -79.7267 },
  daule: { lat: -1.8639, lng: -79.9778 },
  durán: { lat: -2.1733, lng: -79.8317 },
  milagro: { lat: -2.134, lng: -79.5872 },
  playas: { lat: -2.6317, lng: -80.3881 },
  // Azuay
  cuenca: { lat: -2.9001, lng: -79.0059 },
  gualaceo: { lat: -2.8926, lng: -78.7781 },
  paute: { lat: -2.7794, lng: -78.7611 },
  // Manabí
  portoviejo: { lat: -1.0546, lng: -80.4544 },
  manta: { lat: -0.9677, lng: -80.7089 },
  chone: { lat: -0.6982, lng: -80.0936 },
  montecristi: { lat: -1.0458, lng: -80.6589 },
  jipijapa: { lat: -1.3487, lng: -80.5788 },
  pedernales: { lat: 0.0717, lng: -80.0525 },
  // Otras provincias
  ambato: { lat: -1.2491, lng: -78.6167 },
  'baños de agua santa': { lat: -1.3928, lng: -78.4269 },
  pelileo: { lat: -1.3311, lng: -78.5433 },
  machala: { lat: -3.2581, lng: -79.9554 },
  pasaje: { lat: -3.3256, lng: -79.8069 },
  'santa rosa': { lat: -3.4489, lng: -79.9594 },
  huaquillas: { lat: -3.4752, lng: -80.2308 },
  'santo domingo': { lat: -0.253, lng: -79.1754 },
  riobamba: { lat: -1.6635, lng: -78.6546 },
  ibarra: { lat: 0.3517, lng: -78.1223 },
  otavalo: { lat: 0.2346, lng: -78.2625 },
  cotacachi: { lat: 0.3011, lng: -78.2642 },
  latacunga: { lat: -0.9346, lng: -78.6155 },
  esmeraldas: { lat: 0.9682, lng: -79.6517 },
  atacames: { lat: 0.8697, lng: -79.8453 },
  quinindé: { lat: 0.3333, lng: -79.4667 },
  babahoyo: { lat: -1.8019, lng: -79.5344 },
  quevedo: { lat: -1.0286, lng: -79.4635 },
  'santa elena': { lat: -2.2262, lng: -80.8587 },
  salinas: { lat: -2.2145, lng: -80.9515 },
  'la libertad': { lat: -2.233, lng: -80.9104 },
  tulcán: { lat: 0.8119, lng: -77.7173 },
  azogues: { lat: -2.7397, lng: -78.8486 },
  'la troncal': { lat: -2.4236, lng: -79.3397 },
  pastaza: { lat: -1.4837, lng: -78.0026 },
  morona: { lat: -2.3087, lng: -78.1114 },
  tena: { lat: -0.9938, lng: -77.8129 },
  zamora: { lat: -4.0692, lng: -78.9567 },
  'lago agrio': { lat: 0.0847, lng: -76.8828 },
  guaranda: { lat: -1.5926, lng: -79.001 },
  'santa cruz': { lat: -0.7436, lng: -90.3054 },
  'san cristóbal': { lat: -0.9022, lng: -89.6103 },
};

const GEO_CACHE: Record<string, { lat: number; lng: number; zoom: number }> = {};

export default function GlobalMap() {
  const [drivers, setDrivers] = useState<DriverMapItem[]>([]);
  const [activeTrips, setActiveTrips] = useState<MapActiveTrip[]>([]);
  const [selectedDriver, setSelectedDriver] = useState<DriverMapItem | null>(null);
  const [focusTarget, setFocusTarget] = useState<{ lat: number; lng: number; zoom: number; ts?: number } | null>(null);
  const [sosAlerts, setSosAlerts] = useState<SosAlertRecord[]>([]);
  const [selectedSosId, setSelectedSosId] = useState<string | null>(null);
  const [sosEvidence, setSosEvidence] = useState<SosEvidenceItem[]>([]);
  const [sosMuted, setSosMuted] = useState(false);
  const knownSosIdsRef = useRef<Set<string>>(new Set());

  // Filtros Avanzados
  const [searchConductor, setSearchConductor] = useState('');
  const [searchPlaca, setSearchPlaca] = useState('');
  const [provincia, setProvincia] = useState('Todas');
  const [canton, setCanton] = useState('Todos los Cantones');
  const [ciudad, setCiudad] = useState('');
  const [tipoVehiculo, setTipoVehiculo] = useState('TODOS');
  const [filtroEstado, setFiltroEstado] = useState<'TODOS' | 'Disponible' | 'En Viaje'>('TODOS');

  // Sincronización en tiempo real con SARA Fletes
  useEffect(() => {
    // 1. Verificar si hay un despacho aceptado guardado
    const accepted = SaraFletesRealtimeService.getAcceptedDispatch();
    const activeReq = SaraFletesRealtimeService.getActiveRequest();

    if (accepted) {
      setDrivers(prev => prev.map(d => {
        if (d.name.toLowerCase().includes(accepted.driverName.toLowerCase()) || d.plate === accepted.plate) {
          return {
            ...d,
            status: 'En Viaje',
            origen: activeReq?.origen || d.origen,
            destino: activeReq?.destino || d.destino,
            cliente: activeReq?.clienteNombre || 'Cliente SARA Fletes'
          };
        }
        return d;
      }));
    }

    // 2. Suscribirse a eventos en vivo del bus SARA Fletes
    const unsub = SaraFletesRealtimeService.subscribe((evt) => {
      if (evt.type === 'CLIENTE_ACEPTO_CONDUCTOR') {
        const payload = evt.payload;
        setDrivers(prev => prev.map(d => {
          if (d.name.toLowerCase().includes(payload.driverName.toLowerCase()) || d.plate === payload.plate) {
            return {
              ...d,
              status: 'En Viaje',
              origen: activeReq?.origen || 'Punto de Carga',
              destino: activeReq?.destino || 'Punto de Entrega',
              cliente: 'Cliente SARA Fletes'
            };
          }
          return d;
        }));
      } else if (evt.type === 'CANCELAR_SOLICITUD_FLETE' || evt.type === 'FLETE_COMPLETADO') {
        setDrivers(prev => prev.map(d => ({ ...d, status: 'Disponible' })));
      }
    });

    return () => unsub();
  }, []);

  // Lista de cantones reactiva según la provincia seleccionada
  const cantonesDisponibles = useMemo(() => {
    if (provincia === 'Todas' || !CANTONES_POR_PROVINCIA[provincia]) {
      return ['Todos los Cantones', 'Calvas', 'Loja', 'Quito', 'Guayaquil', 'Cuenca', 'Portoviejo', 'Machala', 'Ambato'];
    }
    return CANTONES_POR_PROVINCIA[provincia];
  }, [provincia]);

  // Manejo de cambio de provincia
  const handleProvinciaChange = (p: string) => {
    setProvincia(p);
    setCanton('Todos los Cantones');
  };

  // Restablecer filtros
  const handleResetFilters = () => {
    setSearchConductor('');
    setSearchPlaca('');
    setProvincia('Todas');
    setCanton('Todos los Cantones');
    setCiudad('');
    setTipoVehiculo('TODOS');
    setFiltroEstado('TODOS');
    setSelectedDriver(null);
    setFocusTarget({ lat: -1.8312, lng: -78.1834, zoom: 7 });
  };

  // Centrar mapa automáticamente al seleccionar Provincia, Cantón o Sector/Parroquia
  useEffect(() => {
    const cleanSector = ciudad.trim();
    const cleanCanton = canton !== 'Todos los Cantones' ? canton.replace(/\s*\(.*?\)\s*/g, '').trim() : '';
    const cleanProv = provincia !== 'Todas' ? provincia.trim() : '';

    if (!cleanSector && !cleanCanton && !cleanProv) {
      setFocusTarget({ lat: -1.8312, lng: -78.1834, zoom: 7, ts: Date.now() });
      return;
    }

    if (!cleanSector && !cleanCanton && cleanProv && PROVINCE_CENTERS[cleanProv]) {
      setFocusTarget({ ...PROVINCE_CENTERS[cleanProv], ts: Date.now() });
      return;
    }

    if (!cleanSector && cleanCanton) {
      const cantonKey = cleanCanton.toLowerCase();
      if (CANTON_CENTERS[cantonKey]) {
        setFocusTarget({ ...CANTON_CENTERS[cantonKey], zoom: 12, ts: Date.now() });
        return;
      }
    }

    const queryParts = [cleanSector, cleanCanton, cleanProv, 'Ecuador'].filter(Boolean);
    const cacheKey = queryParts.join('|').toLowerCase();
    const cached = GEO_CACHE[cacheKey];
    if (cached) {
      setFocusTarget({ ...cached, ts: Date.now() });
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const q = encodeURIComponent(queryParts.join(', '));
        const res = await fetch(`/api/admin/gobee/geocode?q=${q}`, { cache: 'no-store' });
        if (!res.ok) return;
        const result = await res.json();
        if (!cancelled && result?.success && Number.isFinite(result.lat) && Number.isFinite(result.lng)) {
          const zoom = cleanSector ? 14 : cleanCanton ? 12 : 10;
          const target = { lat: Number(result.lat), lng: Number(result.lng), zoom };
          GEO_CACHE[cacheKey] = target;
          setFocusTarget({ ...target, ts: Date.now() });
        } else if (!cancelled && cleanProv && PROVINCE_CENTERS[cleanProv]) {
          setFocusTarget({ ...PROVINCE_CENTERS[cleanProv], ts: Date.now() });
        }
      } catch {
        if (!cancelled && cleanProv && PROVINCE_CENTERS[cleanProv]) {
          setFocusTarget({ ...PROVINCE_CENTERS[cleanProv], ts: Date.now() });
        }
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [provincia, canton, ciudad]);

  // Suscripción Realtime + Polling SOS y Evidencia Forense
  const fetchSosState = useCallback(
    async (explicitAlertId?: string) => {
      try {
        const qs = explicitAlertId ? `?alertId=${encodeURIComponent(explicitAlertId)}` : '';
        const res = await fetch(`/api/admin/gobee/sos${qs}`, { cache: 'no-store' });
        if (!res.ok) return;
        const json = await res.json();
        if (!json?.success) return;

        const alerts: SosAlertRecord[] = Array.isArray(json.alerts) ? json.alerts : [];
        setSosAlerts(alerts);
        if (Array.isArray(json.evidence)) {
          setSosEvidence(json.evidence);
        }

        const active = alerts.filter((a) =>
          ['activa', 'en_atencion', 'ecu911_notificado'].includes(String(a.status || 'activa').toLowerCase())
        );

        for (const a of active) {
          if (!knownSosIdsRef.current.has(a.id)) {
            knownSosIdsRef.current.add(a.id);
            if (!sosMuted) {
              playSosSirenTone();
            }
            setSelectedSosId((prev) => prev || a.id);
            if (typeof a.lat === 'number' && typeof a.lng === 'number') {
              setFocusTarget({ lat: a.lat, lng: a.lng, zoom: 15, ts: Date.now() });
            }
          }
        }
      } catch {
        // Non-blocking
      }
    },
    [sosMuted]
  );

  useEffect(() => {
    void fetchSosState(selectedSosId || undefined);
    const interval = setInterval(() => {
      void fetchSosState(selectedSosId || undefined);
    }, 8000);

    let channelCleanup: (() => void) | undefined;
    try {
      const supabase = createClient();
      const ch = supabase
        .channel('admin-gobee-sos-radar')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'sos_alerts' },
          () => {
            void fetchSosState(selectedSosId || undefined);
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'fletes_sos_alerts' },
          () => {
            void fetchSosState(selectedSosId || undefined);
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'fletes_alertas_sos' },
          () => {
            void fetchSosState(selectedSosId || undefined);
          }
        )
        .subscribe();

      const broadcastCh = supabase
        .channel('sos-emergency-channel')
        .on('broadcast', { event: 'sos_alert' }, () => {
          void fetchSosState(selectedSosId || undefined);
        })
        .subscribe();

      // Canal de prioridad alta para SOS en vivo (Pasajeros y Conductores) + telemetría cada 3s
      const liveSosCh = supabase
        .channel('gobee:sos-live')
        .on('broadcast', { event: 'sos_trigger' }, ({ payload }) => {
          const p = (payload || {}) as Record<string, unknown>;
          const lat = Number(p.lat);
          const lng = Number(p.lng);
          const id = String(p.id || `SOS-LIVE-${Date.now()}`);
          if (Number.isFinite(lat) && Number.isFinite(lng)) {
            if (!sosMuted) playSosSirenTone();
            knownSosIdsRef.current.add(id);
            setSosAlerts((prev) => {
              const filtered = prev.filter((a) => a.id !== id);
              return [
                {
                  id,
                  role: String(p.role || 'pasajero'),
                  lat,
                  lng,
                  status: 'activa',
                  reason: String(p.reason || 'Alerta SOS Prioridad Alta'),
                  trail: [[lat, lng]],
                  created_at: String(p.created_at || new Date().toISOString()),
                },
                ...filtered,
              ];
            });
            setSelectedSosId(id);
            setFocusTarget({ lat, lng, zoom: 17, ts: Date.now() });
          }
          void fetchSosState(id);
        })
        .on('broadcast', { event: 'sos_telemetry' }, ({ payload }) => {
          const p = (payload || {}) as Record<string, unknown>;
          const lat = Number(p.lat);
          const lng = Number(p.lng);
          const id = String(p.id || '');
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

          setSosAlerts((prev) => {
            const idx = prev.findIndex((a) => (id && a.id === id) || a.status !== 'resuelta');
            if (idx === -1) {
              const liveId = id || `SOS-LIVE-${Date.now()}`;
              return [
                {
                  id: liveId,
                  role: String(p.role || 'pasajero'),
                  lat,
                  lng,
                  status: 'activa',
                  reason: String(p.driverName || 'Telemetría SOS en vivo'),
                  trail: [[lat, lng]],
                  created_at: String(p.recorded_at || new Date().toISOString()),
                },
                ...prev,
              ];
            }
            const next = [...prev];
            const current = next[idx];
            const prevTrail = Array.isArray(current.trail) ? current.trail : [];
            next[idx] = {
              ...current,
              lat,
              lng,
              trail: [...prevTrail, [lat, lng] as [number, number]].slice(-120),
            };
            return next;
          });
          setFocusTarget({ lat, lng, zoom: 17, ts: Date.now() });
        })
        .on('broadcast', { event: 'sos_cancel' }, ({ payload }) => {
          const p = (payload || {}) as Record<string, unknown>;
          const id = String(p.id || '');
          if (id) {
            setSosAlerts((prev) =>
              prev.map((a) => (a.id === id ? { ...a, status: 'desactivada_usuario' } : a))
            );
            if (selectedSosId === id) setSelectedSosId(null);
          }
          void fetchSosState();
        })
        .subscribe();

      channelCleanup = () => {
        void supabase.removeChannel(ch);
        void supabase.removeChannel(broadcastCh);
        void supabase.removeChannel(liveSosCh);
      };
    } catch {
      // Realtime optional fallback to 8s polling
    }

    return () => {
      clearInterval(interval);
      channelCleanup?.();
    };
  }, [fetchSosState, selectedSosId]);

  const activeSosAlerts = useMemo(
    () =>
      sosAlerts.filter((a) =>
        ['activa', 'en_atencion', 'ecu911_notificado'].includes(String(a.status || 'activa').toLowerCase())
      ),
    [sosAlerts]
  );

  const selectedSos = useMemo(
    () => activeSosAlerts.find((a) => a.id === selectedSosId) || activeSosAlerts[0] || null,
    [activeSosAlerts, selectedSosId]
  );

  const sosMapMarkers: MapSosMarker[] = useMemo(
    () =>
      activeSosAlerts
        .filter((a) => typeof a.lat === 'number' && typeof a.lng === 'number')
        .map((a) => ({
          id: a.id,
          lat: a.lat as number,
          lng: a.lng as number,
          role: a.role || 'pasajero',
          status: a.status || 'activa',
          reason: a.reason,
          trail: a.trail,
          created_at: a.created_at,
        })),
    [activeSosAlerts]
  );

  const handleSosProtocolUpdate = async (
    alertId: string,
    status: 'en_atencion' | 'ecu911_notificado' | 'resuelta'
  ) => {
    try {
      const res = await fetch('/api/admin/gobee/sos', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ alertId, status }),
      });
      if (res.ok) {
        if (status === 'resuelta' && selectedSosId === alertId) {
          setSelectedSosId(null);
        }
        await fetchSosState();
      }
    } catch {
      // Ignore transient error
    }
  };

  // Filtrado reactivo multidimensional
  const filteredDrivers = useMemo(() => {
    return drivers.filter(d => {
      // 1. Filtro por Conductor
      if (searchConductor && !d.name.toLowerCase().includes(searchConductor.toLowerCase())) {
        return false;
      }

      // 2. Filtro por Placa
      if (searchPlaca && !d.plate.toLowerCase().replace('-', '').includes(searchPlaca.toLowerCase().replace('-', ''))) {
        return false;
      }

      // 3. Filtro por Provincia
      if (provincia !== 'Todas' && d.provincia.toLowerCase() !== provincia.toLowerCase()) {
        return false;
      }

      // 4. Filtro por Cantón
      if (canton !== 'Todos los Cantones') {
        const cleanCanton = canton.split(' ')[0].toLowerCase();
        if (!d.canton.toLowerCase().includes(cleanCanton)) return false;
      }

      // 5. Filtro por Ciudad / Parroquia / Sector
      if (ciudad) {
        const q = ciudad.toLowerCase();
        const extraSector = String((d as unknown as { sector?: string }).sector || '').toLowerCase();
        if (
          !d.ciudad.toLowerCase().includes(q) &&
          !d.canton.toLowerCase().includes(q) &&
          !extraSector.includes(q) &&
          !d.origen.toLowerCase().includes(q) &&
          !d.destino.toLowerCase().includes(q)
        ) {
          return false;
        }
      }

      // 6. Filtro por Tipo de Vehículo
      if (tipoVehiculo !== 'TODOS' && d.tipoVehiculo !== tipoVehiculo) {
        return false;
      }

      // 7. Filtro por Estado
      if (filtroEstado !== 'TODOS' && d.status !== filtroEstado) {
        return false;
      }

      return true;
    }).sort((a, b) => {
      const planOrder: Record<string, number> = { 'VIP': 1, 'Estándar': 2, 'Basico': 3 };
      return (planOrder[a.plan] || 99) - (planOrder[b.plan] || 99);
    });
  }, [drivers, searchConductor, searchPlaca, provincia, canton, ciudad, tipoVehiculo, filtroEstado]);

  useEffect(() => {
    let active = true;
    const fetchLiveMap = async () => {
      try {
        const res = await fetch('/api/admin/gobee/map', { cache: 'no-store' });
        if (!res.ok) return;
        const json = await res.json();
        if (active && json?.success) {
          if (Array.isArray(json.drivers)) {
            setDrivers(json.drivers);
          }
          if (Array.isArray(json.activeTrips)) {
            setActiveTrips(json.activeTrips);
          }
        }
      } catch {
        // Keep current drivers on transient network errors
      }
    };
    fetchLiveMap();
    const interval = setInterval(fetchLiveMap, 5000);

    let channelCleanup: (() => void) | undefined;
    try {
      const supabase = createClient();
      const ch = supabase
        .channel('admin-gobee-live-map-sync')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'fletes_solicitudes' },
          () => {
            void fetchLiveMap();
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'gobee_driver_presence' },
          () => {
            void fetchLiveMap();
          }
        )
        .subscribe();
      channelCleanup = () => {
        void supabase.removeChannel(ch);
      };
    } catch {
      // Realtime optional fallback to 5s polling
    }

    return () => {
      active = false;
      clearInterval(interval);
      channelCleanup?.();
    };
  }, []);

  return (
    <div className="w-full flex flex-col bg-white dark:bg-zinc-900 rounded-2xl shadow-sm overflow-hidden border border-zinc-200 dark:border-zinc-800 relative">
      
      {/* Header & Advanced Filter Bar */}
      <div className="p-4 bg-white dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 z-10 relative space-y-3.5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 bg-indigo-100 dark:bg-indigo-900/60 rounded-xl">
              <Map className="w-6 h-6 text-indigo-600 dark:text-indigo-400" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                Monitoreo Avanzado de Flota
                <span className="text-[10px] bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 font-mono font-bold px-2 py-0.5 rounded-full border border-emerald-300 dark:border-emerald-700">
                  Sincronizado SARA Fletes
                </span>
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Filtros multidimensionales por provincia, cantón, ciudad, conductor, placa y tipo de vehículo.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleResetFilters}
              className="text-xs text-slate-600 dark:text-slate-400 hover:text-indigo-600 font-bold flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-indigo-400 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Limpiar Filtros
            </button>
            <div className="flex items-center space-x-2 text-xs text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-900 px-3.5 py-1.5 rounded-xl font-bold border border-slate-200 dark:border-slate-700">
              <Truck className="w-4 h-4 text-emerald-500" />
              <span>{filteredDrivers.length} de {drivers.length} Vehículos</span>
            </div>
          </div>
        </div>

        {/* Multi-Criteria Filter Grid */}
        <div className="grid grid-cols-2 md:grid-cols-6 gap-2.5 pt-1">
          {/* 1. Conductor */}
          <div className="relative">
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-wider mb-1">
              Conductor
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
              <input 
                type="text" 
                placeholder="Ej. David Sarango" 
                value={searchConductor}
                onChange={(e) => setSearchConductor(e.target.value)}
                className="w-full pl-8 pr-2.5 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {/* 2. Placa */}
          <div className="relative">
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-wider mb-1">
              Nro de Placa
            </label>
            <input 
              type="text" 
              placeholder="Ej. LFA-9012" 
              value={searchPlaca}
              onChange={(e) => setSearchPlaca(e.target.value)}
              className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-mono font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 dark:text-slate-100 uppercase"
            />
          </div>

          {/* 3. Provincia */}
          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-wider mb-1">
              Provincia
            </label>
            <select 
              value={provincia} 
              onChange={(e) => handleProvinciaChange(e.target.value)}
              className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 dark:text-slate-100"
            >
              {PROVINCIAS_ECUADOR.map(p => <option key={p} value={p}>{p}</option>)}
            </select>
          </div>

          {/* 4. Cantón */}
          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-wider mb-1">
              Cantón
            </label>
            <select 
              value={canton} 
              onChange={(e) => setCanton(e.target.value)}
              className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 dark:text-slate-100"
            >
              {cantonesDisponibles.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>

          {/* 5. Ciudad / Parroquia */}
          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-wider mb-1">
              Ciudad / Parroquia
            </label>
            <input 
              type="text" 
              placeholder="Ej. Cariamanga" 
              value={ciudad}
              onChange={(e) => setCiudad(e.target.value)}
              className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 dark:text-slate-100"
            />
          </div>

          {/* 6. Tipo de Vehículo */}
          <div>
            <label className="block text-[10px] font-black text-slate-500 uppercase tracking-wider mb-1">
              Tipo de Vehículo
            </label>
            <select 
              value={tipoVehiculo} 
              onChange={(e) => setTipoVehiculo(e.target.value)}
              className="w-full px-2.5 py-1.5 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500 text-slate-900 dark:text-slate-100"
            >
              {TIPOS_VEHICULOS.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </div>
        </div>
      </div>

      {/* BANNER EMERGENCIA SOS EN VIVO */}
      {activeSosAlerts.length > 0 && (
        <div className="bg-red-600 text-white px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-red-700 animate-in fade-in">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-white/20 animate-pulse shrink-0">
              <ShieldAlert className="w-5 h-5 text-white" />
            </div>
            <div>
              <p className="text-sm font-black uppercase tracking-wide">
                🚨 {activeSosAlerts.length} Alerta(s) SOS Activa(s) en Curso
              </p>
              {selectedSos && (
                <p className="text-xs text-red-100 font-mono">
                  Rol: {selectedSos.role.toUpperCase()} · Estado: {selectedSos.status.toUpperCase()} ·{' '}
                  {selectedSos.lat?.toFixed(5) ?? 'N/D'}, {selectedSos.lng?.toFixed(5) ?? 'N/D'}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {selectedSos && typeof selectedSos.lat === 'number' && typeof selectedSos.lng === 'number' && (
              <button
                type="button"
                onClick={() =>
                  setFocusTarget({
                    lat: selectedSos.lat as number,
                    lng: selectedSos.lng as number,
                    zoom: 16,
                    ts: Date.now(),
                  })
                }
                className="min-h-[38px] px-3 rounded-xl bg-white text-red-700 text-xs font-black cursor-pointer"
              >
                Centrar en SOS
              </button>
            )}
            <button
              type="button"
              onClick={() => setSosMuted((m) => !m)}
              className="min-h-[38px] px-3 rounded-xl bg-red-800/70 hover:bg-red-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {sosMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              {sosMuted ? 'Alarma Silenciada' : 'Silenciar Alarma'}
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area (Map + Live Directory) */}
      <div className="flex flex-col md:flex-row w-full h-[calc(100vh-240px)] min-h-[580px] relative overflow-hidden">
        
        {/* Map Container */}
        <div className="flex-1 relative w-full h-full min-h-[420px] bg-zinc-200 dark:bg-zinc-900 z-0">
          <MapLeaflet
            drivers={filteredDrivers}
            selectedDriver={selectedDriver}
            focusTarget={focusTarget}
            sosMarkers={sosMapMarkers}
            activeTrips={activeTrips}
            onSelectSos={(sosId) => {
              setSelectedSosId(sosId);
              void fetchSosState(sosId);
            }}
          />

          {/* PANEL FLOTANTE DE CONTROL SOS & EVIDENCIA FORENSE */}
          {selectedSos && (
            <div className="absolute bottom-3 left-3 right-3 md:right-auto md:w-[400px] z-[500] bg-white/95 dark:bg-zinc-900/95 backdrop-blur rounded-2xl border-2 border-red-500 shadow-2xl p-4 space-y-3 max-h-[340px] overflow-y-auto">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-black uppercase">
                    <AlertTriangle className="w-3 h-3" /> Protocolo SOS · {selectedSos.role}
                  </span>
                  <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100 mt-1">
                    {selectedSos.reason || 'Emergencia activada desde la app'}
                  </p>
                </div>
                <span className="text-[10px] font-mono text-zinc-500">
                  {new Date(selectedSos.created_at).toLocaleTimeString('es-EC')}
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => handleSosProtocolUpdate(selectedSos.id, 'en_atencion')}
                  className="px-2.5 py-1.5 rounded-lg bg-amber-500 text-zinc-950 text-[11px] font-bold cursor-pointer"
                >
                  Tomar Control
                </button>
                <button
                  type="button"
                  onClick={() => handleSosProtocolUpdate(selectedSos.id, 'ecu911_notificado')}
                  className="px-2.5 py-1.5 rounded-lg bg-blue-600 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <PhoneCall className="w-3 h-3" /> ECU-911
                </button>
                <button
                  type="button"
                  onClick={() => handleSosProtocolUpdate(selectedSos.id, 'resuelta')}
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-bold cursor-pointer"
                >
                  Marcar Resuelta
                </button>
              </div>

              <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-2">
                <p className="text-[11px] font-black uppercase tracking-wider text-zinc-500">
                  Evidencia Legal (Audio / Video · Custodia Inmutable)
                </p>
                {sosEvidence.length === 0 ? (
                  <p className="text-xs text-zinc-500">
                    Esperando fragmentos de audio/video cifrados desde el dispositivo (`sos-evidence`)...
                  </p>
                ) : (
                  <div className="space-y-2">
                    {sosEvidence.map((ev) => (
                      <div
                        key={ev.path}
                        className="p-2 rounded-xl bg-zinc-50 dark:bg-zinc-800/70 border border-zinc-200 dark:border-zinc-700 space-y-1.5"
                      >
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-mono font-bold truncate max-w-[200px]">{ev.name}</span>
                          <a
                            href={ev.signedUrl}
                            download={ev.name}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-bold hover:underline"
                          >
                            <Download className="w-3 h-3" /> Descargar
                          </a>
                        </div>
                        {ev.isVideo ? (
                          <video src={ev.signedUrl} controls className="w-full rounded-lg max-h-32" />
                        ) : (
                          <audio src={ev.signedUrl} controls className="w-full h-8" />
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Sidebar Panel for Drivers Directory */}
        <div className="w-full md:w-[352px] h-full bg-white dark:bg-slate-800 border-l border-slate-200 dark:border-slate-700 flex flex-col z-10 shadow-2xl overflow-hidden md:relative absolute right-0 top-0 max-md:max-h-[45%] max-md:bottom-0 max-md:top-auto">
          <div className="p-3.5 border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-850 flex items-center justify-between">
            <h3 className="font-bold text-slate-800 dark:text-slate-100 flex items-center text-xs uppercase tracking-wide">
              <Filter className="w-3.5 h-3.5 mr-1.5 text-indigo-500" />
              Directorio en Tiempo Real
            </h3>
            <span className="text-[11px] text-slate-500 font-mono font-bold">
              {filteredDrivers.length} unidades
            </span>
          </div>
          
          <div className="flex-1 overflow-y-auto p-3 space-y-2.5 custom-scrollbar">
            {filteredDrivers.map(driver => {
              const isSelected = selectedDriver?.id === driver.id;
              return (
                <div 
                  key={driver.id} 
                  onClick={() => setSelectedDriver(driver)}
                  className={`flex flex-col p-3 rounded-xl border transition-all cursor-pointer ${
                    isSelected 
                      ? 'border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/40 shadow-md ring-2 ring-indigo-500/20' 
                      : driver.plan === 'VIP' 
                        ? 'bg-white dark:bg-slate-900 border-amber-200 dark:border-amber-900/50 hover:border-amber-400' 
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:border-indigo-300'
                  }`}
                >
                  <div className="flex justify-between items-start mb-1.5">
                    <div className="flex items-center gap-2">
                      <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${driver.status === 'En Viaje' ? 'bg-amber-500 animate-pulse' : 'bg-emerald-500'}`}></span>
                      <p className="font-black text-slate-900 dark:text-slate-100 text-xs truncate">{driver.name}</p>
                    </div>
                    <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full flex items-center ${
                      driver.plan === 'VIP' 
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border border-amber-300' 
                        : driver.plan === 'Estándar' 
                          ? 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 border border-blue-300' 
                          : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    }`}>
                      {driver.plan === 'VIP' && <Star className="w-2.5 h-2.5 mr-1 fill-amber-500" />}
                      {driver.plan}
                    </span>
                  </div>
                  
                  <div className="text-[11px] text-slate-600 dark:text-slate-400 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1 text-slate-700 dark:text-slate-300 font-semibold truncate">
                        <Truck className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        {driver.vehicle}
                      </span>
                      <span className="font-mono font-bold text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/60 px-1.5 py-0.5 rounded border border-amber-200 dark:border-amber-800/60">
                        {driver.plate}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
                      <MapPin className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                      <span className="truncate">
                        <strong>{driver.canton}</strong> ({driver.ciudad}), {driver.provincia}
                      </span>
                    </div>

                    {driver.status === 'En Viaje' && (
                      <div className="mt-1 p-1.5 bg-amber-50 dark:bg-amber-950/40 rounded border border-amber-200 dark:border-amber-900/60 text-[10px]">
                        <p className="font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-ping"></span>
                          Viaje en Curso: {driver.origen} → {driver.destino}
                        </p>
                        {driver.cliente && (
                          <p className="text-slate-600 dark:text-slate-400 text-[9px] mt-0.5 truncate">
                            Cliente: {driver.cliente}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            
            {filteredDrivers.length === 0 && (
              <div className="text-center py-10 text-slate-500 text-xs flex flex-col items-center">
                <Search className="w-8 h-8 text-slate-300 dark:text-slate-600 mb-2" />
                <p className="font-bold text-slate-700 dark:text-slate-300">No se encontraron transportistas</p>
                <p className="text-[11px] text-slate-400 mt-1">Prueba cambiando la provincia, cantón o vehículo.</p>
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="mt-3 bg-slate-900 dark:bg-slate-700 text-white font-bold px-3 py-1 rounded-lg text-xs hover:bg-indigo-600 transition-colors"
                >
                  Restablecer Filtros
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
