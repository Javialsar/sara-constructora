'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Ban,
  Bell,
  Bot,
  Check,
  CheckCircle,
  CreditCard,
  Download,
  Edit,
  Eye,
  FileCheck,
  FileText,
  Gift,
  Landmark,
  Loader2,
  MapPin,
  Phone,
  QrCode,
  Receipt,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Truck,
  Wallet,
  X,
} from 'lucide-react';

import AnalyticsDashboard from '@/components/admin/fletes/AnalyticsDashboard';
import GlobalMap from '@/components/admin/fletes/GlobalMap';
import PlanManager from '@/components/admin/fletes/PlanManager';
import AdminGobeeTreasuryPanel from '@/components/admin/fletes/AdminGobeeTreasuryPanel';
import AdminGobeeNotificationsPanel from '@/components/admin/fletes/AdminGobeeNotificationsPanel';
import AdminGobeePromotionsPanel from '@/components/admin/fletes/AdminGobeePromotionsPanel';
import AdminGobeeDispatchPanel from '@/components/admin/fletes/AdminGobeeDispatchPanel';
import AdminGobeeRentaPanel from '@/components/admin/fletes/AdminGobeeRentaPanel';
import AdminGobeeSecuritySosPanel from '@/components/admin/fletes/AdminGobeeSecuritySosPanel';
import AdminGobeeCrmAndAiPanel from '@/components/admin/fletes/AdminGobeeCrmAndAiPanel';
import {
  getFletesConductores,
} from '@/lib/fletes-data';
import {
  deleteConductorAdminAction,
  rechargeConductorWalletAdminAction,
  updateConductorStatusAdminAction,
  verifyConductorDocumentAdminAction,
} from '@/app/actions/gobeeAdminOperationsActions';
import {
  listAutonomousRechargesAdminAction,
  type GobeeAutonomousRechargeAudit,
} from '@/app/actions/gobeeEcosystemWalletActions';

interface Document {
  type: string;
  status: 'Subido' | 'Verificado';
}

interface RechargeRequest {
  id: string;
  driverId: string;
  driverName: string;
  vehicle: string;
  plate: string;
  amount: number;
  date: string;
  status: 'pending' | 'approved' | 'rejected';
  receiptUrl: string;
}

interface Driver {
  id: string;
  name: string;
  phone: string;
  vehicle: string;
  plate: string;
  plan: 'VIP' | 'Estandar' | 'Basico';
  status: 'pending' | 'approved' | 'blocked';
  walletBalance: number;
  province: string;
  city: string;
  address: string;
  documents: Document[];
}

type AdminFletesTab =
  | 'dashboard'
  | 'mapa'
  | 'despacho'
  | 'vehiculos'
  | 'renta'
  | 'planes'
  | 'sos'
  | 'crm_ia'
  | 'recargas'
  | 'retiros'
  | 'notificaciones'
  | 'promociones';

export default function AdminFletes() {
  const [activeTab, setActiveTab] = useState<AdminFletesTab>('dashboard');

  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [recharges, setRecharges] = useState<RechargeRequest[]>([]);
  const [autonomousRecharges, setAutonomousRecharges] = useState<GobeeAutonomousRechargeAudit[]>(
    []
  );
  const [loadingAutoRecharges, setLoadingAutoRecharges] = useState<boolean>(false);

  const [selectedDriver, setSelectedDriver] = useState<Driver | null>(null);
  const [confirmDeleteDriverId, setConfirmDeleteDriverId] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{
    type: string;
    url: string;
    rechargeReq?: RechargeRequest;
  } | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [rechargeAmount, setRechargeAmount] = useState<string>('20');

  // Filters
  const [searchPlaca, setSearchPlaca] = useState('');
  const [filterProvincia, setFilterProvincia] = useState('');
  const [filterCiudad, setFilterCiudad] = useState('');
  const [filterDireccion, setFilterDireccion] = useState('');

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  }, []);

  const loadAutonomousRecharges = useCallback(async () => {
    setLoadingAutoRecharges(true);
    try {
      const res = await listAutonomousRechargesAdminAction();
      if (res.success) {
        setAutonomousRecharges(res.recharges);
      }
    } finally {
      setLoadingAutoRecharges(false);
    }
  }, []);

  useEffect(() => {
    getFletesConductores().then((data) => {
      if (data && data.length > 0) {
        setDrivers(data as unknown as Driver[]);
      }
    });
    loadAutonomousRecharges();
  }, [loadAutonomousRecharges]);

  useEffect(() => {
    if (activeTab === 'recargas') {
      loadAutonomousRecharges();
    }
  }, [activeTab, loadAutonomousRecharges]);

  const handleAction = async (id: string, newStatus: 'pending' | 'approved' | 'blocked') => {
    setDrivers((prev) => prev.map((d) => (d.id === id ? { ...d, status: newStatus } : d)));
    setSelectedDriver(null);
    const res = await updateConductorStatusAdminAction(id, newStatus);
    showToast(res.success ? 'Estado actualizado correctamente' : res.error || 'Error actualizando estado');
  };

  const handleDelete = async (id: string) => {
    const res = await deleteConductorAdminAction(id);
    if (res.success) {
      setDrivers((prev) => prev.filter((d) => d.id !== id));
      showToast('Registro eliminado/desactivado en BD');
    } else {
      showToast(res.error || 'Error eliminando registro');
    }
    setConfirmDeleteDriverId(null);
  };

  const handleEdit = () => {
    showToast('Edición rápida disponible en el expediente del conductor');
  };

  const handleVerifyDocument = async (driverId: string, docType: string) => {
    const updatedDrivers = drivers.map((d): Driver => {
      if (d.id === driverId) {
        return {
          ...d,
          documents: d.documents.map((doc) =>
            doc.type === docType ? { ...doc, status: 'Verificado' as const } : doc
          ),
        };
      }
      return d;
    });
    setDrivers(updatedDrivers);
    if (selectedDriver && selectedDriver.id === driverId) {
      setSelectedDriver(updatedDrivers.find((d) => d.id === driverId) || null);
    }
    const res = await verifyConductorDocumentAdminAction(driverId, docType, 'Verificado');
    showToast(res.success ? `Documento "${docType}" verificado` : res.error || 'Error verificando documento');
  };

  const handleValidateRecharge = async (id: string, amount: string) => {
    const numericAmount = parseFloat(amount);
    if (Number.isNaN(numericAmount) || numericAmount <= 0) {
      showToast('Ingrese un monto válido');
      return;
    }
    const res = await rechargeConductorWalletAdminAction(id, numericAmount);
    if (!res.success) {
      showToast(res.error || 'Error acreditando recarga');
      return;
    }
    const updatedDrivers = drivers.map((d): Driver => {
      if (d.id === id) {
        return { ...d, walletBalance: res.newBalance ?? d.walletBalance + numericAmount };
      }
      return d;
    });
    setDrivers(updatedDrivers);
    if (selectedDriver && selectedDriver.id === id) {
      setSelectedDriver(updatedDrivers.find((d) => d.id === id) || null);
    }
    setRechargeAmount('20');
    showToast(`Recarga de $${numericAmount.toFixed(2)} validada y auditada`);
  };

  const handleApproveRechargeRequest = async (reqId: string, driverId: string, amount: number) => {
    const res = await rechargeConductorWalletAdminAction(driverId, amount);
    if (!res.success) {
      showToast(res.error || 'Error aprobando recarga');
      return;
    }
    setRecharges(recharges.map((r) => (r.id === reqId ? { ...r, status: 'approved' } : r)));
    setDrivers(
      drivers.map((d) =>
        d.id === driverId ? { ...d, walletBalance: res.newBalance ?? d.walletBalance + amount } : d
      )
    );
    showToast(`Recarga de $${amount.toFixed(2)} aprobada. Saldo actualizado.`);
    setPreviewDoc(null);
  };

  const handleRejectRechargeRequest = (reqId: string) => {
    setRecharges(recharges.map((r) => (r.id === reqId ? { ...r, status: 'rejected' } : r)));
    showToast('Recarga rechazada');
    setPreviewDoc(null);
  };

  const filteredDrivers = drivers.filter((d) => {
    const matchPlaca =
      d.plate.toLowerCase().includes(searchPlaca.toLowerCase()) ||
      d.name.toLowerCase().includes(searchPlaca.toLowerCase());
    const matchProv = d.province.toLowerCase().includes(filterProvincia.toLowerCase());
    const matchCity = d.city.toLowerCase().includes(filterCiudad.toLowerCase());
    const matchDir = d.address.toLowerCase().includes(filterDireccion.toLowerCase());
    return matchPlaca && matchProv && matchCity && matchDir;
  });

  const handleDownloadExcel = async () => {
    if (activeTab === 'notificaciones') {
      window.dispatchEvent(new Event('gobee-export-notifications-excel'));
      return;
    }
    if (activeTab === 'promociones') {
      window.dispatchEvent(new Event('gobee-export-promotions-excel'));
      return;
    }
    const XLSX = await import('xlsx');
    if (activeTab === 'vehiculos') {
      const data = filteredDrivers.map((d) => ({
        ID: d.id,
        Nombre: d.name,
        Teléfono: d.phone,
        Vehículo: d.vehicle,
        Placa: d.plate,
        Plan: d.plan,
        Billetera: d.walletBalance,
        Provincia: d.province,
        Ciudad: d.city,
        Dirección: d.address,
        Estado: d.status,
      }));
      const ws = XLSX.utils.json_to_sheet(data);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Vehiculos');
      XLSX.writeFile(wb, 'vehiculos.xlsx');
    } else {
      const autoRows = autonomousRecharges.map((a) => ({
        ID: a.id,
        Tipo: 'Pasajero (Auto-Validada IA)',
        Usuario: a.passengerName,
        Correo: a.passengerEmail,
        Método: `${a.methodType.toUpperCase()} (${a.methodName})`,
        'Banco Receptor': `${a.targetBankName} · ${a.targetAccountNumber}`,
        Comprobante: a.reference,
        'Monto ($USD)': a.amountUSD,
        'Bono ($USD)': a.bonusGrantedUSD,
        'Sello IA': a.agentAuditSeal,
        Fecha: new Date(a.createdAt).toLocaleString('es-EC'),
        Estado: 'Aprobado Automático IA',
      }));
      const manualRows = recharges.map((r) => ({
        ID: r.id,
        Tipo: 'Conductor (Manual)',
        Usuario: r.driverName,
        Correo: r.plate,
        Método: r.vehicle,
        'Banco Receptor': 'Custodia SARA',
        Comprobante: r.receiptUrl,
        'Monto ($USD)': r.amount,
        'Bono ($USD)': 0,
        'Sello IA': 'MANUAL',
        Fecha: r.date,
        Estado: r.status,
      }));
      const ws = XLSX.utils.json_to_sheet([...autoRows, ...manualRows]);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Recargas');
      XLSX.writeFile(wb, 'recargas_gobee.xlsx');
    }
  };

  const handleDownloadPDF = async () => {
    if (activeTab === 'notificaciones') {
      window.dispatchEvent(new Event('gobee-export-notifications-pdf'));
      return;
    }
    if (activeTab === 'promociones') {
      window.dispatchEvent(new Event('gobee-export-promotions-pdf'));
      return;
    }
    const { default: jsPDF } = await import('jspdf');
    const { default: autoTable } = await import('jspdf-autotable');
    const doc = new jsPDF({ orientation: 'landscape' });
    if (activeTab === 'vehiculos') {
      doc.text('Reporte de Vehículos Sara-Viajes (GoBee)', 14, 15);
      const tableColumn = ['Nombre', 'Vehículo', 'Placa', 'Plan', 'Billetera', 'Ciudad', 'Estado'];
      const tableRows = filteredDrivers.map((d) => [
        d.name,
        d.vehicle,
        d.plate,
        d.plan,
        `$${d.walletBalance.toFixed(2)}`,
        d.city,
        d.status,
      ]);
      autoTable(doc, { head: [tableColumn], body: tableRows, startY: 20 });
      doc.save('vehiculos.pdf');
    } else {
      doc.text('Reporte de Recargas Auto-Validadas IA y Conductores GoBee', 14, 15);
      const tableColumn = [
        'ID',
        'Usuario',
        'Método',
        'Banco Receptor',
        'Monto',
        'Bono',
        'Sello / Estado',
      ];
      const autoRows = autonomousRecharges.map((a) => [
        a.id,
        a.passengerName,
        a.methodType.toUpperCase(),
        `${a.targetBankName} (${a.targetAccountNumber})`,
        `$${a.amountUSD.toFixed(2)}`,
        `+$${a.bonusGrantedUSD.toFixed(2)}`,
        `Aprobado IA (${a.agentAuditSeal})`,
      ]);
      const manualRows = recharges.map((r) => [
        r.id,
        `${r.driverName} (${r.plate})`,
        'Conductor',
        'Custodia SARA',
        `$${r.amount.toFixed(2)}`,
        '$0.00',
        r.status,
      ]);
      autoTable(doc, { head: [tableColumn], body: [...autoRows, ...manualRows], startY: 20 });
      doc.save('recargas_gobee.pdf');
    }
  };

  const activeDomain =
    activeTab === 'dashboard' || activeTab === 'mapa' || activeTab === 'despacho'
      ? 'operacion'
      : activeTab === 'vehiculos' || activeTab === 'renta' || activeTab === 'planes'
        ? 'flota'
        : activeTab === 'sos' || activeTab === 'crm_ia'
          ? 'seguridad'
          : 'tesoreria';

  const pendingRechargesCount = recharges.filter((r) => r.status === 'pending').length;

  return (
    <div className="space-y-6 pb-24 md:pb-8 max-w-7xl mx-auto relative font-sans text-zinc-900 dark:text-zinc-100">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-zinc-900 p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-sm">
        <div>
          <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full bg-amber-500/10 text-amber-700 dark:text-amber-400 text-xs font-bold mb-2">
            <span className="w-2 h-2 rounded-full bg-amber-500" />
            Command Center · GoBee
          </div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold text-zinc-900 dark:text-zinc-50">
            Administración: Sara-Viajes (GoBee)
          </h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">
            Gestión integral de socios conductores, tesorería custodiada, promociones dinámicas y notificaciones zonificadas.
          </p>
        </div>
        <div className="flex gap-2 shrink-0">
          <button
            type="button"
            onClick={handleDownloadExcel}
            className="min-h-[44px] bg-zinc-900 dark:bg-zinc-800 text-white px-4 py-2 rounded-xl text-sm font-bold flex items-center hover:bg-zinc-800 dark:hover:bg-zinc-700 cursor-pointer transition-colors"
          >
            <Download className="w-4 h-4 mr-2" /> Excel
          </button>
          <button
            type="button"
            onClick={handleDownloadPDF}
            className="min-h-[44px] bg-red-600 text-white px-4 py-2 rounded-xl text-sm font-bold flex items-center hover:bg-red-700 cursor-pointer transition-colors"
          >
            <Download className="w-4 h-4 mr-2" /> PDF
          </button>
        </div>
      </header>

      {/* COMMAND BAR DESKTOP (4 Dominios) + SUB-PILLS CONTEXTUALES */}
      <div className="sticky top-0 z-30 space-y-2.5 bg-zinc-50/90 dark:bg-zinc-950/90 backdrop-blur py-2">
        <div className="hidden md:grid grid-cols-4 gap-2 p-1.5 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-sm">
          <button
            type="button"
            onClick={() => setActiveTab('dashboard')}
            className={`min-h-[44px] rounded-xl px-4 py-2 text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
              activeDomain === 'operacion'
                ? 'bg-amber-500 text-zinc-950 shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            <FileText className="w-4 h-4" /> Operación en Vivo
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('vehiculos')}
            className={`min-h-[44px] rounded-xl px-4 py-2 text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
              activeDomain === 'flota'
                ? 'bg-amber-500 text-zinc-950 shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            <Truck className="w-4 h-4" /> Flota & Planes
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('sos')}
            className={`min-h-[44px] rounded-xl px-4 py-2 text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
              activeDomain === 'seguridad'
                ? 'bg-amber-500 text-zinc-950 shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            <ShieldCheck className="w-4 h-4" /> Seguridad & IA
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('recargas')}
            className={`min-h-[44px] rounded-xl px-4 py-2 text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
              activeDomain === 'tesoreria'
                ? 'bg-amber-500 text-zinc-950 shadow-sm'
                : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
          >
            <Wallet className="w-4 h-4" /> Finanzas & Growth
            {(autonomousRecharges.length > 0 || pendingRechargesCount > 0) && (
              <span className="font-mono tabular-nums text-[11px] px-2 py-0.5 rounded-full bg-zinc-900/10 dark:bg-white/10">
                {autonomousRecharges.length + pendingRechargesCount}
              </span>
            )}
          </button>
        </div>

        {/* Sub-pills contextuales (Web y Mobile) */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          {activeDomain === 'operacion' && (
            <>
              <button
                type="button"
                onClick={() => setActiveTab('dashboard')}
                className={`min-h-[44px] px-4 rounded-xl text-xs font-bold flex items-center gap-2 whitespace-nowrap border transition-colors cursor-pointer ${
                  activeTab === 'dashboard'
                    ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100'
                    : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
                }`}
              >
                <FileText className="w-4 h-4" /> Resumen KPI
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('mapa')}
                className={`min-h-[44px] px-4 rounded-xl text-xs font-bold flex items-center gap-2 whitespace-nowrap border transition-colors cursor-pointer ${
                  activeTab === 'mapa'
                    ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100'
                    : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
                }`}
              >
                <MapPin className="w-4 h-4" /> Radar en Vivo
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('despacho')}
                className={`min-h-[44px] px-4 rounded-xl text-xs font-bold flex items-center gap-2 whitespace-nowrap border transition-colors cursor-pointer ${
                  activeTab === 'despacho'
                    ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100'
                    : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
                }`}
              >
                <Truck className="w-4 h-4" /> Despacho & Backhaul
              </button>
            </>
          )}
          {activeDomain === 'flota' && (
            <>
              <button
                type="button"
                onClick={() => setActiveTab('vehiculos')}
                className={`min-h-[44px] px-4 rounded-xl text-xs font-bold flex items-center gap-2 whitespace-nowrap border transition-colors cursor-pointer ${
                  activeTab === 'vehiculos'
                    ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100'
                    : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
                }`}
              >
                <Truck className="w-4 h-4" /> Vehículos y Documentos
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('renta')}
                className={`min-h-[44px] px-4 rounded-xl text-xs font-bold flex items-center gap-2 whitespace-nowrap border transition-colors cursor-pointer ${
                  activeTab === 'renta'
                    ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100'
                    : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
                }`}
              >
                <ShieldCheck className="w-4 h-4" /> Renta (Turo) & Escrow
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('planes')}
                className={`min-h-[44px] px-4 rounded-xl text-xs font-bold flex items-center gap-2 whitespace-nowrap border transition-colors cursor-pointer ${
                  activeTab === 'planes'
                    ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100'
                    : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
                }`}
              >
                <ShieldCheck className="w-4 h-4" /> Planes y Tarifas
              </button>
            </>
          )}
          {activeDomain === 'seguridad' && (
            <>
              <button
                type="button"
                onClick={() => setActiveTab('sos')}
                className={`min-h-[44px] px-4 rounded-xl text-xs font-bold flex items-center gap-2 whitespace-nowrap border transition-colors cursor-pointer ${
                  activeTab === 'sos'
                    ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100'
                    : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
                }`}
              >
                <ShieldCheck className="w-4 h-4" /> Centro SOS & UAFE
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('crm_ia')}
                className={`min-h-[44px] px-4 rounded-xl text-xs font-bold flex items-center gap-2 whitespace-nowrap border transition-colors cursor-pointer ${
                  activeTab === 'crm_ia'
                    ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100'
                    : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
                }`}
              >
                <Bot className="w-4 h-4" /> Copiloto IA, CRM & Flags
              </button>
            </>
          )}
          {activeDomain === 'tesoreria' && (
            <>
              <button
                type="button"
                onClick={() => setActiveTab('recargas')}
                className={`min-h-[44px] px-4 rounded-xl text-xs font-bold flex items-center gap-2 whitespace-nowrap border transition-colors cursor-pointer ${
                  activeTab === 'recargas'
                    ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100'
                    : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
                }`}
              >
                <Wallet className="w-4 h-4" /> Validación de Recargas
                {autonomousRecharges.length > 0 && (
                  <span className="bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-mono tabular-nums text-[10px] px-1.5 py-0.5 rounded-full">
                    {autonomousRecharges.length} IA
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('retiros')}
                className={`min-h-[44px] px-4 rounded-xl text-xs font-bold flex items-center gap-2 whitespace-nowrap border transition-colors cursor-pointer ${
                  activeTab === 'retiros'
                    ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100'
                    : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
                }`}
              >
                <Receipt className="w-4 h-4" /> Retiros & Tesorería
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('promociones')}
                className={`min-h-[44px] px-4 rounded-xl text-xs font-bold flex items-center gap-2 whitespace-nowrap border transition-colors cursor-pointer ${
                  activeTab === 'promociones'
                    ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100'
                    : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
                }`}
              >
                <Gift className="w-4 h-4" /> Promociones
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('notificaciones')}
                className={`min-h-[44px] px-4 rounded-xl text-xs font-bold flex items-center gap-2 whitespace-nowrap border transition-colors cursor-pointer ${
                  activeTab === 'notificaciones'
                    ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100'
                    : 'bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
                }`}
              >
                <Bell className="w-4 h-4" /> Notificaciones
              </button>
            </>
          )}
        </div>
      </div>

      {/* MOBILE BOTTOM NAV FIXED */}
      <nav
        aria-label="Navegación móvil GoBee Admin"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 h-16 bg-white/95 dark:bg-zinc-900/95 backdrop-blur border-t border-zinc-200 dark:border-zinc-800 grid grid-cols-4 px-1"
      >
        <button
          type="button"
          onClick={() => setActiveTab('dashboard')}
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[48px] text-[11px] font-bold cursor-pointer ${
            activeDomain === 'operacion' ? 'text-amber-600 dark:text-amber-400' : 'text-zinc-500 dark:text-zinc-400'
          }`}
        >
          <FileText className="w-5 h-5" />
          <span>Operación</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('vehiculos')}
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[48px] text-[11px] font-bold cursor-pointer ${
            activeDomain === 'flota' ? 'text-amber-600 dark:text-amber-400' : 'text-zinc-500 dark:text-zinc-400'
          }`}
        >
          <Truck className="w-5 h-5" />
          <span>Flota</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('sos')}
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[48px] text-[11px] font-bold cursor-pointer ${
            activeDomain === 'seguridad' ? 'text-amber-600 dark:text-amber-400' : 'text-zinc-500 dark:text-zinc-400'
          }`}
        >
          <ShieldCheck className="w-5 h-5" />
          <span>SOS & IA</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('recargas')}
          className={`flex flex-col items-center justify-center gap-0.5 min-h-[48px] text-[11px] font-bold cursor-pointer ${
            activeDomain === 'tesoreria' ? 'text-amber-600 dark:text-amber-400' : 'text-zinc-500 dark:text-zinc-400'
          }`}
        >
          <Wallet className="w-5 h-5" />
          <span>Finanzas</span>
        </button>
      </nav>

      {activeTab === 'dashboard' && <AnalyticsDashboard />}
      {activeTab === 'mapa' && <GlobalMap />}
      {activeTab === 'despacho' && <AdminGobeeDispatchPanel drivers={drivers} onToast={showToast} />}
      {activeTab === 'renta' && <AdminGobeeRentaPanel onToast={showToast} />}
      {activeTab === 'planes' && <PlanManager onToast={showToast} />}
      {activeTab === 'sos' && <AdminGobeeSecuritySosPanel onToast={showToast} />}
      {activeTab === 'crm_ia' && <AdminGobeeCrmAndAiPanel onToast={showToast} />}
      {activeTab === 'retiros' && <AdminGobeeTreasuryPanel onToast={showToast} />}
      {activeTab === 'notificaciones' && <AdminGobeeNotificationsPanel onToast={showToast} />}
      {activeTab === 'promociones' && <AdminGobeePromotionsPanel onToast={showToast} />}

      {activeTab === 'vehiculos' && (
        <>
          {/* FILTROS AVANZADOS */}
          <div className="bg-white p-4 rounded-xl shadow-sm border border-slate-200 mb-6 grid grid-cols-1 md:grid-cols-4 gap-4">
            <div>
              <label className="text-xs font-bold text-slate-500 uppercase">
                Buscar Placa / Nombre
              </label>
              <div className="relative mt-1">
                <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
                <input
                  type="text"
                  value={searchPlaca}
                  onChange={(e) => setSearchPlaca(e.target.value)}
                  placeholder="Buscar placa o nombre"
                  className="w-full min-h-[44px] pl-9 pr-4 py-2 border border-slate-300 rounded-lg text-sm outline-none focus:border-amber-500"
                />
              </div>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-500 uppercase">Provincia</label>
              <input
                type="text"
                value={filterProvincia}
                onChange={(e) => setFilterProvincia(e.target.value)}
                placeholder="Ej. Pichincha"
                className="w-full min-h-[44px] mt-1 px-4 py-2 border border-slate-300 rounded-lg text-sm outline-none focus:border-amber-500"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-500 uppercase">Ciudad</label>
              <input
                type="text"
                value={filterCiudad}
                onChange={(e) => setFilterCiudad(e.target.value)}
                placeholder="Ej. Quito"
                className="w-full min-h-[44px] mt-1 px-4 py-2 border border-slate-300 rounded-lg text-sm outline-none focus:border-amber-500"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-slate-500 uppercase">Dirección</label>
              <input
                type="text"
                value={filterDireccion}
                onChange={(e) => setFilterDireccion(e.target.value)}
                placeholder="Ej. Av. Simón Bolívar"
                className="w-full min-h-[44px] mt-1 px-4 py-2 border border-slate-300 rounded-lg text-sm outline-none focus:border-amber-500"
              />
            </div>
          </div>

          <div className="bg-white dark:bg-zinc-900 rounded-2xl shadow-sm border border-zinc-200 dark:border-zinc-800 overflow-hidden">
            <div className="p-4 border-b border-zinc-100 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 flex items-center justify-between">
              <h2 className="font-bold flex items-center text-zinc-900 dark:text-zinc-100">
                <ShieldCheck className="w-5 h-5 mr-2 text-amber-500" /> Red de Transportistas Activos y Pendientes
              </h2>
              <span className="text-xs font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                {filteredDrivers.length} registros
              </span>
            </div>

            {filteredDrivers.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <p className="text-sm font-medium text-zinc-500 dark:text-zinc-400">
                  No se encontraron conductores con los filtros aplicados.
                </p>
                {(searchPlaca || filterProvincia || filterCiudad || filterDireccion) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchPlaca('');
                      setFilterProvincia('');
                      setFilterCiudad('');
                      setFilterDireccion('');
                    }}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-amber-500 text-zinc-950 text-xs font-bold cursor-pointer"
                  >
                    Limpiar filtros
                  </button>
                )}
              </div>
            ) : (
              <>
                {/* Mobile Card Stack */}
                <div className="md:hidden divide-y divide-zinc-100 dark:divide-zinc-800">
                  {filteredDrivers.map((driver) => (
                    <div key={driver.id} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-bold text-zinc-900 dark:text-zinc-100">{driver.name}</p>
                          <p className="text-xs text-zinc-500 dark:text-zinc-400 flex items-center mt-0.5">
                            <Phone className="w-3 h-3 mr-1" /> {driver.phone || 'Sin teléfono'}
                          </p>
                        </div>
                        <span
                          className={
                            'px-2.5 py-1 text-xs font-bold rounded-full ' +
                            (driver.status === 'approved'
                              ? 'text-emerald-700 bg-emerald-100 dark:bg-emerald-950/50 dark:text-emerald-300'
                              : driver.status === 'blocked'
                                ? 'text-red-700 bg-red-100 dark:bg-red-950/50 dark:text-red-300'
                                : 'text-amber-700 bg-amber-100 dark:bg-amber-950/50 dark:text-amber-300')
                          }
                        >
                          {driver.status === 'approved'
                            ? 'Operando'
                            : driver.status === 'blocked'
                              ? 'Bloqueado'
                              : 'Revisión'}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-sm bg-zinc-50 dark:bg-zinc-800/50 p-3 rounded-xl">
                        <div>
                          <p className="text-xs text-zinc-500 dark:text-zinc-400">{driver.vehicle}</p>
                          <span className="font-mono font-bold text-xs px-1.5 py-0.5 rounded bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 inline-block mt-1">
                            {driver.plate}
                          </span>
                        </div>
                        <div className="text-right">
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Billetera</p>
                          <p
                            className={
                              'font-mono tabular-nums font-bold text-lg ' +
                              (driver.walletBalance < 10 ? 'text-red-500' : 'text-emerald-600 dark:text-emerald-400')
                            }
                          >
                            ${driver.walletBalance.toFixed(2)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedDriver(driver)}
                          className="min-h-[44px] flex-1 bg-amber-500 hover:bg-amber-600 text-zinc-950 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Eye className="w-4 h-4" /> Expediente
                        </button>
                        {driver.status === 'blocked' ? (
                          <button
                            type="button"
                            onClick={() => handleAction(driver.id, 'approved')}
                            className="min-h-[44px] px-4 bg-emerald-600 text-white rounded-xl text-xs font-bold inline-flex items-center justify-center cursor-pointer"
                          >
                            Activar
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleAction(driver.id, 'blocked')}
                            className="min-h-[44px] px-4 bg-zinc-100 dark:bg-zinc-800 text-orange-600 dark:text-orange-400 rounded-xl text-xs font-bold inline-flex items-center justify-center cursor-pointer"
                          >
                            Bloquear
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left whitespace-nowrap">
                <thead>
                  <tr className="bg-slate-50 text-slate-500 text-xs border-b border-slate-200 uppercase tracking-wider">
                    <th className="p-4 font-bold">Conductor / Detalles</th>
                    <th className="p-4 font-bold">Vehículo / Placa</th>
                    <th className="p-4 font-bold">Ubicación</th>
                    <th className="p-4 font-bold">Comisión</th>
                    <th className="p-4 font-bold">Billetera</th>
                    <th className="p-4 font-bold">Estado</th>
                    <th className="p-4 font-bold text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredDrivers.map((driver) => (
                    <tr
                      key={driver.id}
                      className="border-b border-slate-100 hover:bg-slate-50 transition-colors"
                    >
                      <td className="p-4">
                        <p className="font-bold text-slate-800">{driver.name}</p>
                        <p className="text-xs text-slate-500 flex items-center mt-1">
                          <Phone className="w-3 h-3 mr-1" /> {driver.phone}
                        </p>
                      </td>
                      <td className="p-4">
                        <p className="text-slate-600 font-medium text-sm">{driver.vehicle}</p>
                        <p className="font-mono bg-white inline-block px-1.5 py-0.5 rounded border border-slate-200 text-xs mt-1 shadow-sm font-bold text-slate-700">
                          {driver.plate}
                        </p>
                      </td>
                      <td className="p-4">
                        <p className="text-xs font-bold text-slate-700">
                          <MapPin className="w-3 h-3 inline mr-1 text-slate-400" />
                          {driver.city}, {driver.province}
                        </p>
                        <p
                          className="text-xs text-slate-500 mt-1 max-w-[150px] truncate"
                          title={driver.address}
                        >
                          {driver.address}
                        </p>
                      </td>
                      <td className="p-4">
                        <span
                          className={
                            'px-3 py-1 rounded-full text-xs font-bold ' +
                            (driver.plan === 'VIP'
                              ? 'bg-amber-100 text-amber-800 border border-amber-200'
                              : driver.plan === 'Estandar'
                                ? 'bg-blue-100 text-blue-800'
                                : 'bg-slate-100 text-slate-600')
                          }
                        >
                          {driver.plan}
                        </span>
                      </td>
                      <td className="p-4">
                        <span
                          className={
                            'font-mono tabular-nums font-bold text-lg ' +
                            (driver.walletBalance < 10 ? 'text-red-500' : 'text-emerald-600')
                          }
                        >
                          {'$' + driver.walletBalance.toFixed(2)}
                        </span>
                      </td>
                      <td className="p-4">
                        <span
                          className={
                            'px-2 py-1 text-xs font-bold rounded ' +
                            (driver.status === 'approved'
                              ? 'text-emerald-700 bg-emerald-100'
                              : driver.status === 'blocked'
                                ? 'text-red-700 bg-red-100'
                                : 'text-amber-700 bg-amber-100')
                          }
                        >
                          {driver.status === 'approved'
                            ? 'Operando'
                            : driver.status === 'blocked'
                              ? 'Bloqueado'
                              : 'Revisión'}
                        </span>
                      </td>
                      <td className="p-4 text-right space-x-1">
                        {confirmDeleteDriverId === driver.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleDelete(driver.id)}
                              className="min-h-[44px] px-3 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
                            >
                              ¿Confirmar eliminar?
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteDriverId(null)}
                              className="min-h-[44px] px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                            >
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setSelectedDriver(driver)}
                              className="min-h-[44px] text-amber-600 hover:bg-amber-50 px-3 py-1.5 rounded-lg border border-amber-200 text-xs font-bold transition-colors inline-flex items-center cursor-pointer"
                              title="Validar Expediente"
                            >
                              <Eye className="w-4 h-4 mr-1" />{' '}
                              {driver.status === 'pending' ? 'Validar' : 'Expediente'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleEdit()}
                              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-blue-600 hover:bg-blue-50 rounded-lg border border-blue-200 transition-colors cursor-pointer"
                              title="Editar"
                            >
                              <Edit className="w-4 h-4" />
                            </button>
                            {driver.status === 'blocked' ? (
                              <button
                                type="button"
                                onClick={() => handleAction(driver.id, 'approved')}
                                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-emerald-600 hover:bg-emerald-50 rounded-lg border border-emerald-200 transition-colors cursor-pointer"
                                title="Activar"
                              >
                                <CheckCircle className="w-4 h-4" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleAction(driver.id, 'blocked')}
                                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-orange-600 hover:bg-orange-50 rounded-lg border border-orange-200 transition-colors cursor-pointer"
                                title="Bloquear"
                              >
                                <Ban className="w-4 h-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteDriverId(driver.id)}
                              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-red-600 hover:bg-red-50 rounded-lg border border-red-200 transition-colors cursor-pointer"
                              title="Eliminar"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
              </>
            )}
          </div>
        </>
      )}

      {activeTab === 'recargas' && (
        <div className="space-y-8 pb-10">
          {/* BLOQUE SUPERIOR: RECARGAS DE PASAJEROS AUTO-VALIDADAS POR CUADRILLA IA */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="bg-slate-950 text-white px-6 py-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center">
                  <Bot className="w-5 h-5 text-emerald-400" />
                </div>
                <div>
                  <h2 className="font-bold text-base">
                    Recargas de Pasajeros Auto-Validadas por Cuadrilla IA (Cero Intervención Humana)
                  </h2>
                  <p className="text-xs text-slate-400">
                    SARA-PAGOS + SARA-PROMOS + SARA-BRAIN verifican QR, Transferencia y Tarjeta contra las cuentas de /admin/configuracion y acreditan el bono al instante.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={loadAutonomousRecharges}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${loadingAutoRecharges ? 'animate-spin' : ''}`}
                />
                <span>Actualizar Auditoría IA</span>
              </button>
            </div>

            {loadingAutoRecharges ? (
              <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-500">
                <Loader2 className="w-5 h-5 animate-spin text-emerald-600" />
                <span>Sincronizando recargas auto-validadas por la cuadrilla IA...</span>
              </div>
            ) : autonomousRecharges.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">
                Aún no se han registrado recargas automáticas de pasajeros. En cuanto un pasajero recargue por QR, Transferencia o Tarjeta aparecerá aquí con su sello IA.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase text-slate-500 font-bold">
                    <tr>
                      <th className="px-5 py-3">Pasajero</th>
                      <th className="px-5 py-3">Método</th>
                      <th className="px-5 py-3">Banco Receptor</th>
                      <th className="px-5 py-3">Comprobante / Sello</th>
                      <th className="px-5 py-3">Monto & Bono Acreditado</th>
                      <th className="px-5 py-3">Estado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {autonomousRecharges.map((rec) => (
                      <tr key={rec.id} className="hover:bg-slate-50/80">
                        <td className="px-5 py-3.5">
                          <div className="font-bold text-slate-900">{rec.passengerName}</div>
                          <div className="text-xs text-slate-500">{rec.passengerEmail}</div>
                          <div className="text-[11px] font-mono tabular-nums text-slate-400 mt-0.5">
                            {new Date(rec.createdAt).toLocaleString('es-EC')}
                          </div>
                        </td>

                        <td className="px-5 py-3.5">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 text-slate-800 text-xs font-bold">
                            {rec.methodType === 'qr' ? (
                              <QrCode className="w-3.5 h-3.5 text-purple-600" />
                            ) : rec.methodType === 'tarjeta' ? (
                              <CreditCard className="w-3.5 h-3.5 text-blue-600" />
                            ) : (
                              <Landmark className="w-3.5 h-3.5 text-amber-600" />
                            )}
                            {rec.methodType === 'qr'
                              ? 'QR'
                              : rec.methodType === 'tarjeta'
                                ? 'Tarjeta'
                                : 'Transferencia'}
                          </span>
                          <div className="text-[11px] text-slate-500 mt-1">{rec.methodName}</div>
                        </td>

                        <td className="px-5 py-3.5">
                          <div className="font-bold text-slate-800">{rec.targetBankName}</div>
                          <div className="text-xs font-mono tabular-nums text-slate-500">
                            Cta. {rec.targetAccountNumber}
                          </div>
                        </td>

                        <td className="px-5 py-3.5">
                          <div className="font-mono tabular-nums text-xs font-bold text-slate-800">
                            Ref: {rec.reference}
                          </div>
                          <div className="font-mono text-[11px] text-emerald-700 font-bold mt-0.5">
                            {rec.agentAuditSeal}
                          </div>
                          {rec.voucherUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewDoc({
                                  type: `Comprobante #${rec.reference}`,
                                  url: rec.voucherUrl!,
                                })
                              }
                              className="mt-1 text-xs font-bold text-blue-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Receipt className="w-3 h-3" />
                              <span>Ver Comprobante</span>
                            </button>
                          )}
                        </td>

                        <td className="px-5 py-3.5">
                          <div className="font-mono tabular-nums font-black text-slate-900">
                            ${rec.amountUSD.toFixed(2)} USD
                          </div>
                          {rec.bonusGrantedUSD > 0 ? (
                            <div className="font-mono tabular-nums text-xs font-extrabold text-emerald-700 mt-0.5">
                              +${rec.bonusGrantedUSD.toFixed(2)} Bono ({rec.appliedPromoTitle || 'Promo'})
                            </div>
                          ) : (
                            <div className="text-[11px] text-slate-400 mt-0.5">Sin bono adicional</div>
                          )}
                        </td>

                        <td className="px-5 py-3.5">
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-black whitespace-nowrap">
                            <CheckCircle className="w-3.5 h-3.5 text-emerald-600" />
                            <span>Aprobado Automático IA</span>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* BLOQUE INFERIOR: SOLICITUDES MANUALES DE CONDUCTORES (SI EXISTIERAN) */}
          <div className="space-y-3">
            <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2">
              <Wallet className="w-4 h-4 text-amber-600" />
              <span>Solicitudes Manuales de Recarga de Conductores ({recharges.length})</span>
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {recharges.map((recharge) => (
                <div
                  key={recharge.id}
                  className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden flex flex-col"
                >
                  <div className="p-4 border-b border-slate-100 bg-slate-50 flex justify-between items-center">
                    <div>
                      <h3 className="font-bold text-slate-800">{recharge.driverName}</h3>
                      <p className="text-xs text-slate-500">{recharge.date}</p>
                    </div>
                    <span
                      className={
                        'px-2 py-1 text-[10px] uppercase font-bold rounded-full ' +
                        (recharge.status === 'approved'
                          ? 'bg-emerald-100 text-emerald-700'
                          : recharge.status === 'rejected'
                            ? 'bg-red-100 text-red-700'
                            : 'bg-amber-100 text-amber-700')
                      }
                    >
                      {recharge.status === 'approved'
                        ? 'Aprobado'
                        : recharge.status === 'rejected'
                          ? 'Rechazado'
                          : 'Pendiente'}
                    </span>
                  </div>
                  <div className="p-4 flex-1">
                    <p className="text-slate-600 font-medium text-sm">{recharge.vehicle}</p>
                    <p className="font-mono bg-slate-100 inline-block px-1.5 py-0.5 rounded border border-slate-200 text-xs mt-1 font-bold text-slate-700 mb-4">
                      {recharge.plate}
                    </p>

                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-center mb-4">
                      <p className="text-xs text-slate-500 uppercase font-bold mb-1">
                        Monto Solicitado
                      </p>
                      <p className="text-3xl font-mono tabular-nums font-black text-emerald-600">
                        ${recharge.amount.toFixed(2)}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setPreviewDoc({
                          type: 'Comprobante de Pago',
                          url: recharge.receiptUrl,
                          rechargeReq: recharge,
                        })
                      }
                      className="w-full min-h-[44px] border border-blue-200 text-blue-700 bg-blue-50 hover:bg-blue-100 py-2 rounded-lg text-sm font-bold transition-colors flex items-center justify-center cursor-pointer"
                    >
                      <Receipt className="w-4 h-4 mr-2" /> Ver Comprobante
                    </button>
                  </div>
                </div>
              ))}
              {recharges.length === 0 && (
                <div className="col-span-full py-8 rounded-xl bg-slate-50 border border-slate-200 text-center text-sm text-slate-500">
                  No hay solicitudes manuales pendientes de conductores.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE REVISIÓN Y ALTA DE VEHICULOS */}
      {selectedDriver && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto">
            <div className="p-6 border-b border-slate-100 flex justify-between items-center sticky top-0 bg-white/95 backdrop-blur z-10">
              <h2 className="text-xl font-bold flex items-center">
                <Truck className="w-6 h-6 text-amber-500 mr-2" />
                Auditoría y Validación Documental
              </h2>
              <button
                type="button"
                onClick={() => setSelectedDriver(null)}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-slate-400 hover:text-slate-600 bg-slate-100 rounded-full p-2 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-6">
              <div className="flex bg-slate-50 p-4 rounded-xl border border-slate-100 items-center justify-between">
                <div className="flex items-center">
                  <div className="w-16 h-16 rounded-full bg-slate-200 flex items-center justify-center text-xl font-bold text-slate-500 mr-4 overflow-hidden shadow-sm">
                    <img
                      src="https://images.unsplash.com/photo-1544717302-de2939b7ef71?ixlib=rb-4.0.3&auto=format&fit=crop&w=150&q=80"
                      alt="Driver"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div>
                    <h3 className="text-xl font-black text-slate-800">{selectedDriver.name}</h3>
                    <p className="text-slate-600 font-medium">
                      {selectedDriver.vehicle} - Placa:{' '}
                      <span className="font-mono bg-white px-2 py-0.5 rounded border border-slate-200 shadow-sm">
                        {selectedDriver.plate}
                      </span>
                    </p>
                    <p className="text-xs text-slate-500 mt-1 flex items-center">
                      <Phone className="w-3 h-3 mr-1" /> {selectedDriver.phone}
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-xs text-slate-500 uppercase font-bold mb-1">
                    Estado de la cuenta
                  </p>
                  <span
                    className={
                      'px-3 py-1 text-sm font-bold rounded-full ' +
                      (selectedDriver.status === 'approved'
                        ? 'text-emerald-700 bg-emerald-100'
                        : selectedDriver.status === 'blocked'
                          ? 'text-red-700 bg-red-100'
                          : 'text-amber-700 bg-amber-100')
                    }
                  >
                    {selectedDriver.status === 'approved'
                      ? 'Aprobado y Activo'
                      : selectedDriver.status === 'blocked'
                        ? 'Bloqueado'
                        : 'Pendiente de Validación'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <h4 className="font-bold text-slate-800 mb-4 flex items-center border-b border-slate-100 pb-2">
                    <FileText className="w-5 h-5 text-amber-500 mr-2" />
                    Documentos SARA Fletes
                  </h4>
                  <ul className="space-y-3">
                    {selectedDriver.documents.map((doc, idx) => (
                      <li
                        key={idx}
                        className="flex flex-col text-sm border border-slate-200 p-3 rounded-xl bg-white shadow-sm gap-2"
                      >
                        <div className="flex justify-between items-center">
                          <span className="font-bold text-slate-700">{doc.type}</span>
                          <span
                            className={
                              'text-xs font-bold px-2 py-1 rounded ' +
                              (doc.status === 'Verificado'
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-amber-100 text-amber-700')
                            }
                          >
                            {doc.status}
                          </span>
                        </div>
                        <div className="flex gap-2 justify-end mt-1">
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewDoc({
                                type: doc.type,
                                url: 'https://images.unsplash.com/photo-1620857329598-6e5458ce04eb?ixlib=rb-4.0.3&auto=format&fit=crop&w=600&q=80',
                              })
                            }
                            className="text-blue-600 hover:underline text-xs font-bold flex items-center cursor-pointer"
                          >
                            <Eye className="w-3 h-3 mr-1" /> Ver Imagen
                          </button>
                          {doc.status === 'Subido' && (
                            <button
                              type="button"
                              onClick={() => handleVerifyDocument(selectedDriver.id, doc.type)}
                              className="text-emerald-600 hover:underline text-xs font-bold flex items-center ml-2 cursor-pointer"
                            >
                              <FileCheck className="w-3 h-3 mr-1" /> Validar Correcto
                            </button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                  {selectedDriver.documents.every((d) => d.status === 'Verificado') &&
                    selectedDriver.status === 'pending' && (
                      <div className="mt-4 p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 text-sm font-bold flex items-center">
                        <CheckCircle className="w-4 h-4 mr-2" /> Todos los documentos verificados. Listo para aprobar.
                      </div>
                    )}
                </div>

                <div>
                  <h4 className="font-bold text-slate-800 mb-4 flex items-center border-b border-slate-100 pb-2">
                    <Wallet className="w-5 h-5 text-emerald-500 mr-2" />
                    Billetera y Plan (Recargas)
                  </h4>
                  <div className="bg-slate-50 border border-slate-200 p-5 rounded-xl shadow-inner">
                    <p className="text-xs text-slate-500 uppercase font-bold mb-1">
                      Modelo de Comisión SARA
                    </p>
                    <p className="text-xl font-black text-slate-800 mb-4">{selectedDriver.plan}</p>

                    <p className="text-xs text-slate-500 uppercase font-bold mb-1">
                      Saldo Disponible (Prepago)
                    </p>
                    <p
                      className={
                        'text-3xl font-mono tabular-nums font-black ' +
                        (selectedDriver.walletBalance < 10 ? 'text-red-500' : 'text-emerald-600')
                      }
                    >
                      {'$' + selectedDriver.walletBalance.toFixed(2)}
                    </p>
                    <p className="text-xs text-slate-500 mt-2 leading-tight">
                      SARA descontará su comisión de esta billetera virtual en cada viaje concretado de forma automática.
                    </p>

                    <div className="mt-5 pt-4 border-t border-slate-200">
                      <p className="text-xs text-slate-500 uppercase font-bold mb-2">
                        Validar Transferencia / Pago Manual
                      </p>
                      <div className="flex gap-2">
                        <div className="relative">
                          <span className="absolute left-2.5 top-2.5 text-slate-400 font-bold">
                            $
                          </span>
                          <input
                            type="number"
                            value={rechargeAmount}
                            onChange={(e) => setRechargeAmount(e.target.value)}
                            className="w-28 min-h-[44px] pl-6 pr-2 py-1.5 border border-slate-300 rounded-lg text-sm font-mono tabular-nums outline-none focus:border-emerald-500 font-bold bg-white shadow-sm"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            handleValidateRecharge(selectedDriver.id, rechargeAmount)
                          }
                          className="min-h-[44px] bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-1.5 rounded-lg text-sm font-bold flex items-center shadow-md shadow-emerald-500/20 transition-colors cursor-pointer"
                        >
                          <CheckCircle className="w-4 h-4 mr-1" /> Validar Recarga
                        </button>
                      </div>
                      <p className="text-[10px] text-slate-400 mt-2 leading-tight">
                        Confirme el pago en las cuentas de SARA antes de validar. Esto habilitará al vehículo en el radar de fletes.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="p-6 border-t border-slate-100 bg-slate-50 flex justify-end gap-3 rounded-b-2xl">
              <button
                type="button"
                onClick={() => setSelectedDriver(null)}
                className="min-h-[44px] px-6 py-2 rounded-lg border border-slate-300 text-slate-600 font-bold hover:bg-slate-200 transition-colors cursor-pointer"
              >
                Cerrar Expediente
              </button>

              {selectedDriver.status === 'pending' ? (
                <button
                  type="button"
                  onClick={() => handleAction(selectedDriver.id, 'approved')}
                  disabled={!selectedDriver.documents.every((d) => d.status === 'Verificado')}
                  className={
                    'min-h-[44px] px-6 py-2 rounded-lg font-bold flex items-center shadow-md transition-colors ' +
                    (selectedDriver.documents.every((d) => d.status === 'Verificado')
                      ? 'bg-amber-500 text-slate-900 hover:bg-amber-600 shadow-amber-500/20 cursor-pointer'
                      : 'bg-slate-200 text-slate-400 cursor-not-allowed')
                  }
                >
                  <CheckCircle className="w-5 h-5 mr-2" />
                  Aprobar y Dar Alta
                </button>
              ) : selectedDriver.status === 'approved' ? (
                <button
                  type="button"
                  onClick={() => handleAction(selectedDriver.id, 'blocked')}
                  className="min-h-[44px] px-6 py-2 rounded-lg bg-orange-600 text-white font-bold hover:bg-orange-700 flex items-center shadow-md shadow-orange-500/20 cursor-pointer"
                >
                  <Ban className="w-5 h-5 mr-2" />
                  Bloquear Vehículo
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleAction(selectedDriver.id, 'approved')}
                  className="min-h-[44px] px-6 py-2 rounded-lg bg-emerald-600 text-white font-bold hover:bg-emerald-700 flex items-center shadow-md shadow-emerald-500/20 cursor-pointer"
                >
                  <CheckCircle className="w-5 h-5 mr-2" />
                  Reactivar Vehículo
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE PREVISUALIZACIÓN DE IMAGEN */}
      {previewDoc && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/90 p-4 animate-in fade-in">
          <button
            type="button"
            onClick={() => setPreviewDoc(null)}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center absolute top-4 right-4 text-white hover:text-slate-300 bg-slate-800 rounded-full p-2 cursor-pointer"
          >
            <X className="w-6 h-6" />
          </button>
          <div className="max-w-4xl w-full">
            <h3 className="text-white text-xl font-bold mb-4 text-center">{previewDoc.type}</h3>
            <img
              src={previewDoc.url}
              alt="Documento"
              className="w-full h-auto max-h-[80vh] object-contain rounded-lg border border-slate-700 shadow-2xl"
            />
            <div className="mt-4 flex justify-center gap-4">
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="min-h-[44px] px-6 py-2 bg-slate-800 text-white font-bold rounded-lg hover:bg-slate-700 cursor-pointer"
              >
                Cerrar Visor
              </button>
              {previewDoc.rechargeReq && previewDoc.rechargeReq.status === 'pending' && (
                <>
                  <button
                    type="button"
                    onClick={() => handleRejectRechargeRequest(previewDoc.rechargeReq!.id)}
                    className="min-h-[44px] px-6 py-2 bg-red-600 text-white font-bold rounded-lg hover:bg-red-700 flex items-center cursor-pointer"
                  >
                    <X className="w-4 h-4 mr-2" /> Rechazar
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleApproveRechargeRequest(
                        previewDoc.rechargeReq!.id,
                        previewDoc.rechargeReq!.driverId,
                        previewDoc.rechargeReq!.amount
                      )
                    }
                    className="min-h-[44px] px-6 py-2 bg-emerald-600 text-white font-bold rounded-lg hover:bg-emerald-700 flex items-center cursor-pointer"
                  >
                    <Check className="w-4 h-4 mr-2" /> Aprobar Recarga
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TOAST NOTIFICATION */}
      {toastMessage && (
        <div className="fixed bottom-4 right-4 bg-slate-900 text-white px-6 py-3 rounded-lg shadow-2xl flex items-center gap-3 animate-in fade-in slide-in-from-bottom-4 z-[100]">
          <CheckCircle className="w-5 h-5 text-emerald-400" />
          <p className="font-bold">{toastMessage}</p>
        </div>
      )}
    </div>
  );
}
