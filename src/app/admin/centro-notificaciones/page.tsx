"use client"
import React, { useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Bell, Send, CheckCircle, Building2, Home, Compass, Info, Truck, Gift, AlertTriangle } from 'lucide-react'
import { createGobeeRechargePromoAction } from '@/app/actions/gobeeEcosystemWalletActions'

export default function CentroNotificacionesAdmin() {
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  
  const [formData, setFormData] = useState({
    destinatario_tipo: 'cliente_gobee',
    modulo_origen: 'gobee',
    titulo: '',
    mensaje: '',
    link: '',
    crearBonoRecarga: false,
    minRechargeUSD: 10,
    bonusUSD: 3,
  })

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setSuccess(false)
    setErrorMsg(null)
    
    try {
      const supabase = createClient()

      if (formData.destinatario_tipo === 'cliente_gobee' && formData.crearBonoRecarga) {
        await createGobeeRechargePromoAction({
          title: formData.titulo,
          description: formData.mensaje,
          minRechargeUSD: formData.minRechargeUSD,
          bonusUSD: formData.bonusUSD,
        })
      }
      
      const { error } = await supabase.from('notificaciones_globales').insert([{
        destinatario_tipo: formData.destinatario_tipo,
        destinatario_id: null,
        modulo_origen: formData.modulo_origen,
        titulo: formData.titulo,
        mensaje: formData.mensaje,
        link: formData.link || null
      }])

      if (error) throw error
      
      setSuccess(true)
      setFormData(prev => ({ ...prev, titulo: '', mensaje: '', link: '', crearBonoRecarga: false }))
      
      setTimeout(() => setSuccess(false), 5000)
    } catch (err: unknown) {
      console.error(err)
      setErrorMsg(err instanceof Error ? err.message : "Hubo un error al enviar la notificación.")
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-gray-900 flex items-center gap-3">
          <Bell className="text-amber-500" /> Centro de Difusión & Promociones
        </h1>
        <p className="text-gray-500 mt-2">Envía promociones de recarga (ej. Navidad GoBee), alertas y avisos en tiempo real a la campanita de tus clientes y conductores.</p>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
        <div className="bg-slate-50 border-b border-gray-200 p-6 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-bold text-gray-800 text-lg">Nueva Campaña de Notificación</h2>
          <button
            type="button"
            onClick={() =>
              setFormData({
                destinatario_tipo: 'cliente_gobee',
                modulo_origen: 'gobee',
                titulo: '🎄 Promo Navidad GoBee: +$3.00 Gratis en tu Billetera',
                mensaje: 'Si recargas $10.00 USD o más hoy en tu Billetera GoBee, te regalamos un viaje de hasta $3.00 USD al instante.',
                link: '/modulos/fletes',
                crearBonoRecarga: true,
                minRechargeUSD: 10,
                bonusUSD: 3,
              })
            }
            className="text-xs font-extrabold px-3 py-1.5 rounded-lg bg-amber-100 text-amber-900 hover:bg-amber-200 transition-colors cursor-pointer"
          >
            ✨ Cargar plantilla Promo Navidad ($10 + $3)
          </button>
        </div>
        
        <form onSubmit={handleSend} className="p-6 space-y-6">
          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-center gap-2">
              <AlertTriangle size={18} />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <label className="text-sm font-bold text-gray-700">Audiencia Objetivo</label>
              <div className="grid grid-cols-1 gap-2.5">
                <label className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${formData.destinatario_tipo === 'cliente_gobee' ? 'border-amber-500 bg-amber-50' : 'border-gray-200 hover:bg-gray-50'}`}>
                  <input type="radio" name="destinatario_tipo" value="cliente_gobee" checked={formData.destinatario_tipo === 'cliente_gobee'} onChange={e => setFormData({...formData, destinatario_tipo: e.target.value, modulo_origen: 'gobee'})} className="hidden" />
                  <Gift size={20} className={formData.destinatario_tipo === 'cliente_gobee' ? 'text-amber-600' : 'text-gray-400'} />
                  <div>
                    <div className="font-bold text-gray-900">Clientes GoBee (Viajes & Promos)</div>
                    <div className="text-xs text-gray-500">Campanita de pasajeros, envíos y billetera</div>
                  </div>
                </label>

                <label className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${formData.destinatario_tipo === 'conductor_gobee' ? 'border-amber-500 bg-amber-50' : 'border-gray-200 hover:bg-gray-50'}`}>
                  <input type="radio" name="destinatario_tipo" value="conductor_gobee" checked={formData.destinatario_tipo === 'conductor_gobee'} onChange={e => setFormData({...formData, destinatario_tipo: e.target.value, modulo_origen: 'gobee'})} className="hidden" />
                  <Truck size={20} className={formData.destinatario_tipo === 'conductor_gobee' ? 'text-amber-600' : 'text-gray-400'} />
                  <div>
                    <div className="font-bold text-gray-900">Conductores GoBee</div>
                    <div className="text-xs text-gray-500">Socios conductores y transportistas</div>
                  </div>
                </label>

                <label className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${formData.destinatario_tipo === 'cliente_apu' ? 'border-blue-500 bg-blue-50' : 'border-gray-200 hover:bg-gray-50'}`}>
                  <input type="radio" name="destinatario_tipo" value="cliente_apu" checked={formData.destinatario_tipo === 'cliente_apu'} onChange={e => setFormData({...formData, destinatario_tipo: e.target.value, modulo_origen: 'sistema'})} className="hidden" />
                  <Building2 size={20} className={formData.destinatario_tipo === 'cliente_apu' ? 'text-blue-600' : 'text-gray-400'} />
                  <div>
                    <div className="font-bold text-gray-900">Clientes de SARA APU</div>
                    <div className="text-xs text-gray-500">Usuarios del SaaS Constructora</div>
                  </div>
                </label>
                
                <label className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${formData.destinatario_tipo === 'cliente_inmo' ? 'border-emerald-500 bg-emerald-50' : 'border-gray-200 hover:bg-gray-50'}`}>
                  <input type="radio" name="destinatario_tipo" value="cliente_inmo" checked={formData.destinatario_tipo === 'cliente_inmo'} onChange={e => setFormData({...formData, destinatario_tipo: e.target.value, modulo_origen: 'sistema'})} className="hidden" />
                  <Home size={20} className={formData.destinatario_tipo === 'cliente_inmo' ? 'text-emerald-600' : 'text-gray-400'} />
                  <div>
                    <div className="font-bold text-gray-900">Portal Inmobiliario</div>
                    <div className="text-xs text-gray-500">Compradores y Propietarios</div>
                  </div>
                </label>
                
                <label className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${formData.destinatario_tipo === 'cliente_stays' ? 'border-amber-500 bg-amber-50' : 'border-gray-200 hover:bg-gray-50'}`}>
                  <input type="radio" name="destinatario_tipo" value="cliente_stays" checked={formData.destinatario_tipo === 'cliente_stays'} onChange={e => setFormData({...formData, destinatario_tipo: e.target.value, modulo_origen: 'sistema'})} className="hidden" />
                  <Compass size={20} className={formData.destinatario_tipo === 'cliente_stays' ? 'text-amber-600' : 'text-gray-400'} />
                  <div>
                    <div className="font-bold text-gray-900">Portal SARA Stays</div>
                    <div className="text-xs text-gray-500">Huéspedes y Anfitriones</div>
                  </div>
                </label>
              </div>
            </div>

            <div className="space-y-4">
              <div className="space-y-2">
                <label className="text-sm font-bold text-gray-700">Título de la Notificación</label>
                <input 
                  type="text" 
                  required
                  maxLength={100}
                  placeholder="Ej: 🎄 Promo Navidad: Recarga $10 y gana $3"
                  className="w-full p-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-brand-sage focus:border-brand-sage"
                  value={formData.titulo}
                  onChange={e => setFormData({...formData, titulo: e.target.value})}
                />
              </div>

              <div className="space-y-2">
                <label className="text-sm font-bold text-gray-700">Mensaje</label>
                <textarea 
                  required
                  rows={3}
                  maxLength={500}
                  placeholder="Escribe el beneficio que recibirán en su campanita..."
                  className="w-full p-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-brand-sage focus:border-brand-sage resize-none"
                  value={formData.mensaje}
                  onChange={e => setFormData({...formData, mensaje: e.target.value})}
                />
              </div>

              {formData.destinatario_tipo === 'cliente_gobee' && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-3">
                  <label className="flex items-center gap-2 text-xs font-extrabold text-amber-950 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.crearBonoRecarga}
                      onChange={e => setFormData({...formData, crearBonoRecarga: e.target.checked})}
                      className="rounded accent-amber-600"
                    />
                    <span>Activar regla automática de Bono al Recargar Billetera GoBee</span>
                  </label>

                  {formData.crearBonoRecarga && (
                    <div className="grid grid-cols-2 gap-3 pt-1">
                      <div>
                        <label className="block text-[11px] font-bold text-amber-900 mb-1">
                          Si recarga mínimo ($ USD)
                        </label>
                        <input
                          type="number"
                          min={2}
                          step="1"
                          value={formData.minRechargeUSD}
                          onChange={e => setFormData({...formData, minRechargeUSD: Number(e.target.value)})}
                          className="w-full p-2 bg-white border border-amber-300 rounded-lg font-mono text-sm font-bold text-gray-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-amber-900 mb-1">
                          Regalar Bono Viaje ($ USD)
                        </label>
                        <input
                          type="number"
                          min={0.5}
                          step="0.5"
                          value={formData.bonusUSD}
                          onChange={e => setFormData({...formData, bonusUSD: Number(e.target.value)})}
                          className="w-full p-2 bg-white border border-amber-300 rounded-lg font-mono text-sm font-bold text-gray-900"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-2">
                <label className="text-sm font-bold text-gray-700">Enlace (Opcional)</label>
                <input 
                  type="text" 
                  placeholder="/modulos/fletes"
                  className="w-full p-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-brand-sage focus:border-brand-sage"
                  value={formData.link}
                  onChange={e => setFormData({...formData, link: e.target.value})}
                />
              </div>
            </div>
          </div>

          <div className="pt-6 border-t border-gray-100 flex items-center justify-between gap-4">
            {success ? (
              <div className="flex items-center gap-2 text-emerald-600 font-bold bg-emerald-50 px-4 py-2 rounded-lg text-sm">
                <CheckCircle size={20} />
                ¡Promoción difundida en tiempo real a la campanita!
              </div>
            ) : (
              <div className="flex items-center gap-2 text-blue-600 font-medium text-xs sm:text-sm bg-blue-50 px-4 py-2 rounded-lg">
                <Info size={16} className="shrink-0" />
                <span>Aparecerá al instante en la campanita de los usuarios con botón de recarga directa.</span>
              </div>
            )}

            <button 
              type="submit"
              disabled={loading}
              className="bg-brand-dark text-white px-7 py-3 rounded-xl font-bold flex items-center gap-2 hover:bg-brand-sage transition-colors disabled:opacity-50 shrink-0 cursor-pointer"
            >
              {loading ? (
                <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
              ) : (
                <Send size={18} />
              )}
              Difundir Campaña
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
