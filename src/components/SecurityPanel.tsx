"use client"

import { useState, useEffect } from "react"
import { createClient } from "@/lib/supabase/client"
import { Shield, Smartphone, Laptop, Globe, LogOut, Download, Trash2, CheckCircle, AlertTriangle } from "lucide-react"

export default function SecurityPanel() {
  const supabase = createClient()
  const [sesiones, setSesiones] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [closing, setClosing] = useState(false)
  const [userId, setUserId] = useState<string>("")
  const [statusNotice, setStatusNotice] = useState<string | null>(null)
  const [confirmLopdp, setConfirmLopdp] = useState(false)
  const [lopdpLoading, setLopdpLoading] = useState(false)

  useEffect(() => {
    cargarSesiones()
  }, [])

  const cargarSesiones = async () => {
    setLoading(true)
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return

    setUserId(user.id)
    
    // Solo traemos las sesiones de las últimas 24 horas del usuario actual
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
    const { data } = await supabase
      .from('registro_sesiones')
      .select('*')
      .eq('user_id', user.id)
      .gte('ultima_actividad', yesterday)
      .order('ultima_actividad', { ascending: false })
      .limit(10)

    if (data) setSesiones(data)
    setLoading(false)
  }

  const handleCerrarOtrasSesiones = async () => {
    setClosing(true)
    const { error } = await supabase.auth.signOut({ scope: 'others' })
    
    if (error) {
      setStatusNotice("Error al cerrar otras sesiones: " + error.message)
    } else {
      setStatusNotice("¡Sesiones remotas cerradas con éxito! Tu cuenta está segura.")
    }
    setClosing(false)
  }

  const handleAnonymizeLopdp = async () => {
    setLopdpLoading(true)
    try {
      const res = await fetch('/api/gobee/lopdp', { method: 'POST' })
      const data = await res.json()
      setStatusNotice(data.message || data.error || 'Solicitud LOPDP procesada.')
      setConfirmLopdp(false)
    } finally {
      setLopdpLoading(false)
    }
  }

  return (
    <div className="p-4 sm:p-8 max-w-5xl mx-auto space-y-8 animate-in fade-in zoom-in-95 duration-300">
      <div className="bg-gradient-to-r from-slate-900 to-slate-800 rounded-3xl p-6 sm:p-8 text-white shadow-xl flex flex-col sm:flex-row items-center justify-between gap-6 text-center sm:text-left">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold flex items-center justify-center sm:justify-start gap-3">
            <Shield className="text-brand-sage" size={32} />
            Seguridad y Dispositivos
          </h1>
          <p className="text-slate-300 mt-2 max-w-xl text-sm sm:text-base">
            Monitorea desde dónde se ha accedido a tu cuenta recientemente. Si no reconoces un dispositivo, puedes cerrar la sesión de forma remota inmediatamente.
          </p>
        </div>
        <button 
          onClick={handleCerrarOtrasSesiones}
          disabled={closing}
          className="bg-red-500 hover:bg-red-600 text-white px-6 py-3 rounded-xl font-bold shadow-lg transition-all flex items-center gap-2 disabled:opacity-50 whitespace-nowrap"
        >
          <LogOut size={18} />
          {closing ? "Cerrando..." : "Cerrar Otras Sesiones"}
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-3xl shadow-sm overflow-hidden">
        <div className="p-6 border-b border-gray-100 flex items-center justify-between bg-slate-50">
          <h3 className="font-bold text-slate-800 flex items-center gap-2">
            <Globe className="text-brand-sage" size={20} />
            Actividad Reciente (Últimas 24h)
          </h3>
        </div>
        <div className="p-0">
          {statusNotice && (
            <div className="m-4 p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm font-semibold flex items-center gap-2">
              <CheckCircle size={18} />
              <span>{statusNotice}</span>
            </div>
          )}
          {loading ? (
            <div className="p-12 text-center text-slate-400">Cargando dispositivos...</div>
          ) : sesiones.length === 0 ? (
            <div className="p-12 text-center text-slate-500">No hay otras sesiones recientes registradas.</div>
          ) : (
            <div className="divide-y divide-gray-100">
              {sesiones.map((s, idx) => (
                <div key={s.id} className="p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between hover:bg-slate-50 transition-colors gap-4">
                  <div className="flex items-center gap-4">
                    <div className={`shrink-0 h-12 w-12 rounded-full flex items-center justify-center ${idx === 0 ? 'bg-emerald-100 text-emerald-600' : 'bg-slate-100 text-slate-500'}`}>
                      {s.dispositivo === 'Móvil' ? <Smartphone size={24} /> : <Laptop size={24} />}
                    </div>
                    <div>
                      <div className="font-bold text-slate-800 flex flex-wrap items-center gap-2">
                        {s.dispositivo} - {s.navegador}
                        {idx === 0 && <span className="bg-emerald-500 text-white text-[10px] px-2 py-0.5 rounded-full uppercase tracking-wider font-bold">Este dispositivo</span>}
                      </div>
                      <div className="text-xs sm:text-sm text-slate-500 flex flex-wrap items-center gap-1.5 mt-0.5">
                        <Globe size={14} className="text-slate-400" />
                        {s.ciudad}, {s.pais} <span className="text-slate-300">|</span> IP: {s.ip_address}
                      </div>
                    </div>
                  </div>
                  <div className="sm:text-right border-t sm:border-0 pt-3 sm:pt-0 border-gray-100">
                    <div className="text-sm font-bold text-slate-700">
                      {new Date(s.ultima_actividad).toLocaleString('es-ES', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                    </div>
                    <div className="text-xs text-slate-400">Última conexión</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      {/* Derechos LOPDP Ecuador */}
      <div className="bg-white border border-slate-200 rounded-3xl shadow-sm p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="font-bold text-slate-900 flex items-center gap-2">
            <AlertTriangle className="text-amber-600" size={20} />
            Derechos LOPDP Ecuador (Privacidad y Datos Personales)
          </h3>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Descarga tus datos personales en formato JSON o solicita la anonimización de PII sin eliminar los comprobantes tributarios exigidos por el SRI.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5 shrink-0">
          <a
            href="/api/gobee/lopdp"
            className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-900 font-bold text-xs inline-flex items-center gap-2"
          >
            <Download size={16} />
            Descargar mis datos
          </a>
          {!confirmLopdp ? (
            <button
              type="button"
              onClick={() => setConfirmLopdp(true)}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 font-bold text-xs inline-flex items-center gap-2 cursor-pointer"
            >
              <Trash2 size={16} />
              Eliminar cuenta
            </button>
          ) : (
            <button
              type="button"
              disabled={lopdpLoading}
              onClick={handleAnonymizeLopdp}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {lopdpLoading ? 'Anonimizando...' : 'Confirmar Anonimización LOPDP'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
