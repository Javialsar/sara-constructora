"use client"
import { useState, useEffect } from "react"
import Link from "next/link"
import { Sparkles, ArrowRight, ShieldCheck, Gift } from "lucide-react"
import { motion, AnimatePresence } from "framer-motion"
import { getLogosEmpresa, DEFAULT_LOGOS_EMPRESA, LogosEmpresa } from "@/lib/services/logosService"
import { createClient } from "@/lib/supabase/client"
import { GobeeHexLogo } from "@/components/gobee/GobeeHexLogo"

interface HeroProps {
  onOpenCheckout?: (item: { title: string; amount: number; badgeText: string; isSubscription?: boolean }) => void
  onOpenQuoteModal?: (moduleData: { id: string; title: string; logoUrl?: string }) => void
  initialLogos?: LogosEmpresa
}

export default function Hero({ onOpenCheckout, onOpenQuoteModal, initialLogos }: HeroProps) {
  const [logos, setLogos] = useState<LogosEmpresa>(initialLogos || DEFAULT_LOGOS_EMPRESA)
  const [currentIndex, setCurrentIndex] = useState(0)

  useEffect(() => {
    // 1. Obtener logos via servicio oficial conectado a BD
    getLogosEmpresa().then((fetched) => {
      if (fetched) setLogos(fetched)
    })

    // 2. Consulta directa en tiempo real a Supabase respetando todas las URLs grabadas en BD
    const fetchDirectDb = async () => {
      try {
        const supabase = createClient()
        const [{ data: configData }, { data: paramData }] = await Promise.all([
          supabase.from("configuracion_empresa").select("logo_url, nombre_empresa").limit(1).maybeSingle(),
          supabase.from("parametros_globales").select("indirectos_default").eq("id", 1).maybeSingle()
        ])

        const dbLogos = paramData?.indirectos_default?.logos_servicios || {}
        const corporateLogo = dbLogos.grupo_sara || configData?.logo_url || "/logo-hero.png"

        setLogos(prev => ({
          ...prev,
          grupo_sara: corporateLogo,
          constructora: dbLogos.constructora || prev.constructora,
          inmobiliaria: dbLogos.inmobiliaria || prev.inmobiliaria,
          stays: dbLogos.stays || prev.stays,
          apu: dbLogos.apu || prev.apu,
          compras: dbLogos.compras || prev.compras,
          fletes: dbLogos.fletes || prev.fletes,
          talento: dbLogos.talento || prev.talento,
          fintech: dbLogos.fintech || prev.fintech,
          facturacion: dbLogos.facturacion || prev.facturacion,
          firma: dbLogos.firma || prev.firma,
        }))
      } catch (err) {
        console.warn("Hero DB fetch fallback:", err)
      }
    }
    fetchDirectDb()
  }, [])

  // Secuencia de slides: Primero GRUPO SARA y luego cada una de las 8 unidades
  const servicesSlides = [
    {
      id: "grupo-sara",
      indexNum: "01",
      tag: "Matriz Corporativa · Holding Oficial",
      title: "GRUPO SARA",
      description: "Ingeniería y arquitectura a la vanguardia con tecnología integral. Holding multisectorial que lidera el ecosistema de planificación de obras, software APU, catálogo inmobiliario, suites tipo Airbnb, fletes pesados satelitales, talento técnico colegiado y finanzas blindadas en todo el Ecuador.",
      logo: logos.grupo_sara || "/logo-hero.png",
      accentColor: "text-amber-400",
      glowColor: "from-amber-500/30 via-amber-500/10 to-transparent",
      badgeColor: "bg-amber-500/10 text-amber-300 border-amber-500/30",
      label: "GRUPO SARA · HOLDING",
      href: "#ecosistema"
    },
    {
      id: "constructora",
      indexNum: "02",
      tag: "Infraestructura & Obra Civil",
      title: "SARA-CONSTRUCTORA",
      description: "Planificación arquitectónica, diseño estructural y dirección técnica de obras civiles, residenciales y comerciales en Ecuador con los más altos estándares de calidad e ingeniería de precisión bajo norma NEC.",
      logo: logos.constructora || "/images/sara-constructora.png",
      accentColor: "text-brand-sage",
      glowColor: "from-emerald-500/30 via-brand-sage/10 to-transparent",
      badgeColor: "bg-emerald-500/10 text-brand-sage border-brand-sage/30",
      label: "SARA CONSTRUCTORA · OBRAS",
      href: "/constructora"
    },
    {
      id: "inmobiliaria",
      indexNum: "03",
      tag: "Propiedades & Terrenos",
      title: "SARA-INMOBILIARIA",
      description: "Catálogo selecto de bienes raíces, casas campestres, departamentos urbanos y lotes de alta plusvalía con seguridad jurídica, asesoría hipotecaria y tasación técnica especializada.",
      logo: logos.inmobiliaria || "/images/sara-inmobiliaria.png",
      accentColor: "text-rose-400",
      glowColor: "from-rose-500/30 via-rose-500/10 to-transparent",
      badgeColor: "bg-rose-500/10 text-rose-300 border-rose-500/30",
      label: "SARA INMOBILIARIA · BIENES RAÍCES",
      href: "/inmobiliaria"
    },
    {
      id: "alojamiento",
      indexNum: "04",
      tag: "Suites & Villas Tipo Airbnb",
      title: "SARA-ALOJAMIENTO",
      description: "Alojamientos temporales de alta gama en Cuenca, Quito, Galápagos y Baños con cerradura inteligente, atención 24/7 y acabados de lujo diseñados por el equipo arquitectónico de Grupo SARA.",
      logo: logos.stays || "/images/sara-stays.png",
      accentColor: "text-indigo-400",
      glowColor: "from-indigo-500/30 via-indigo-500/10 to-transparent",
      badgeColor: "bg-indigo-500/10 text-indigo-300 border-indigo-500/30",
      label: "SARA ALOJAMIENTO · STAYS",
      href: "/stays"
    },
    {
      id: "apu",
      indexNum: "05",
      tag: "Presupuestos & Gemelo Digital",
      title: "SARA-APU",
      description: "Software de análisis de precios unitarios con lectura automática de rubros, bases de insumos actualizadas y reportes de obra en tiempo real para optimizar la rentabilidad de contratistas.",
      logo: logos.apu || "/images/sara-apu.png",
      accentColor: "text-emerald-400",
      glowColor: "from-emerald-500/30 via-emerald-500/10 to-transparent",
      badgeColor: "bg-emerald-500/10 text-emerald-300 border-emerald-500/30",
      label: "SARA APU · SOFTWARE",
      href: "/apu"
    },
    {
      id: "marketplace",
      indexNum: "06",
      tag: "Suministros Directos de Fábrica",
      title: "SARA-MARKETPLACE",
      description: "Suministro directo de acero, cemento, agregados y materiales certificados sin intermediarios. Cotización inmediata por volumen y despacho garantizado a pie de obra.",
      logo: logos.compras || "/images/sara-grupo.png",
      accentColor: "text-amber-400",
      glowColor: "from-amber-500/30 via-amber-500/10 to-transparent",
      badgeColor: "bg-amber-500/10 text-amber-300 border-amber-500/30",
      label: "SARA MARKETPLACE · COMPRAS",
      href: "/modulos/compras"
    },
    {
      id: "fletes",
      indexNum: "07",
      tag: "Movilidad, Envíos & Carga · Grupo Sara",
      title: "GoBee",
      description: "GoBee · Un servicio de Grupo Sara. Pide GoBee Go (urbano), GoBee XL (SUV/doble cabina), GoBee Express (moto/envíos) o GoBee Cargo (fletes y materiales de obra) con despacho en tiempo real y rastreo GPS 24/7.",
      logo: logos.fletes || "/images/sara-fletes.png",
      accentColor: "text-[#FDBE3B]",
      glowColor: "from-[#FDBE3B]/35 via-amber-500/15 to-transparent",
      badgeColor: "bg-[#FDBE3B]/15 text-[#FDBE3B] border-[#FDBE3B]/40",
      label: "GOBEE · UN SERVICIO DE GRUPO SARA",
      href: "/gobee"
    },
    {
      id: "talento",
      indexNum: "08",
      tag: "Especialistas Colegiados",
      title: "SARA-TALENTO",
      description: "Red certificada de ingenieros civiles, arquitectos colegiados, topógrafos y maestros mayores calificados para consultoría, diseño o ejecución directa de obras.",
      logo: logos.talento || "/images/sara-talento.png",
      accentColor: "text-amber-300",
      glowColor: "from-amber-400/30 via-amber-400/10 to-transparent",
      badgeColor: "bg-amber-400/10 text-amber-300 border-amber-400/30",
      label: "SARA TALENTO · RED TÉCNICA",
      href: "/modulos/talento"
    },
    {
      id: "pagos",
      indexNum: "09",
      tag: "Pasarela & Finanzas de Obra",
      title: "SARA-PAGOS",
      description: "Retenciones, anticipos garantizados y pago contra avance de obra con pasarela estándar, QR empresarial DeUna y cuentas bancarias directas para proteger los fondos de clientes y constructores.",
      logo: logos.fintech || "/logo-hero.png",
      accentColor: "text-emerald-400",
      glowColor: "from-emerald-500/30 via-emerald-500/10 to-transparent",
      badgeColor: "bg-emerald-500/10 text-emerald-300 border-emerald-500/30",
      label: "SARA PAGOS · FINANZAS BLINDADAS",
      href: "/modulos/financiero"
    },
    {
      id: "facturacion",
      indexNum: "10",
      tag: "SRI & Firma Digital Express",
      title: "SARA-FACTURACIÓN & FIRMA",
      description: "Emisión de facturas y retenciones electrónicas autorizadas por el SRI en segundos (tarifas 5% y 15%). Pases diarios ($1.50), bolsas prepago sin caducidad ($3.99) y obtención de Firma Electrónica .p12 certificada ARCOTEL en 15 minutos para profesionales, contratistas y empresas.",
      logo: logos.facturacion || "/images/sara-facturacion.png",
      accentColor: "text-amber-300",
      glowColor: "from-amber-500/30 via-emerald-500/10 to-transparent",
      badgeColor: "bg-amber-500/10 text-amber-300 border-amber-500/30",
      label: "SARA FACTURACIÓN · FIRMA DIGITAL",
      href: "/facturacion-electronica"
    }
  ]

  // Rotación progresiva automática cada 4 segundos
  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % servicesSlides.length)
    }, 4000)
    return () => clearInterval(interval)
  }, [servicesSlides.length])

  const currentSlide = servicesSlides[currentIndex] || servicesSlides[0]

  useEffect(() => {
    if (typeof window !== "undefined" && currentSlide) {
      window.dispatchEvent(
        new CustomEvent("sara_hero_slide_change", {
          detail: {
            id: currentSlide.id,
            title: currentSlide.title,
            tag: currentSlide.tag,
            logo: currentSlide.logo,
            href: currentSlide.href,
            accentColor: currentSlide.accentColor,
          },
        })
      )
    }
  }, [currentIndex, currentSlide.id, currentSlide.logo, currentSlide.title, currentSlide.tag, currentSlide.href, currentSlide.accentColor])

  return (
    <section className="relative min-h-[85vh] lg:min-h-[92vh] flex items-center pt-28 pb-16 overflow-hidden bg-slate-950">
      {/* Luces y texturas ambientales coherentes */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-slate-900/50 via-slate-950 to-black pointer-events-none" />
      <div className="absolute -top-40 -left-40 w-[30rem] h-[30rem] bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-40 right-10 w-[30rem] h-[30rem] bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />

      <div className="container relative z-20 mx-auto px-6 md:px-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center min-h-[62vh]">
          
          {/* Columna Izquierda: Mensaje Institucional de Alto Posicionamiento y Datos del Servicio */}
          <div className="lg:col-span-6 space-y-6">
            
            {/* Header de Posicionamiento */}
            <div className="space-y-3">
              <div className="inline-flex items-center gap-2.5 px-4 py-1.5 rounded-full bg-slate-900/90 border border-brand-sage/40 text-xs font-bold text-brand-sage shadow-lg backdrop-blur-md">
                <Sparkles className="w-3.5 h-3.5 text-brand-sage animate-pulse" />
                <span className="tracking-wider uppercase font-extrabold text-[11px]">GRUPO SARA</span>
                <span className="text-slate-600">|</span>
                <span className="text-slate-200 font-semibold">Ingeniería & Tecnología Integral</span>
              </div>

              <div className="text-xs sm:text-sm font-black tracking-[0.25em] text-transparent bg-clip-text bg-gradient-to-r from-brand-sage via-amber-300 to-white uppercase pt-1 drop-shadow-md leading-relaxed">
                GRUPO SARA — Ingeniería y Arquitectura a la Vanguardia · Tecnología Integral
              </div>
            </div>

            {/* Transición de Servicio cada 4 segundos */}
            {/* Transición de Servicio cada 4 segundos */}
            <AnimatePresence mode="wait">
              <motion.div
                key={`service-${currentSlide.id}`}
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                transition={{ duration: 0.35, ease: "easeOut" }}
                className="space-y-6"
              >
                {/* Tag de Categoría e Indicador de Progreso */}
                <div className="flex items-center gap-3">
                  <span className={`px-3 py-1 rounded-lg text-xs font-mono font-bold tabular-nums border ${currentSlide.badgeColor}`}>
                    {currentSlide.indexNum} / {String(servicesSlides.length).padStart(2, '0')}
                  </span>
                  <div className="w-8 h-px bg-brand-sage/60" />
                  <span className={`${currentSlide.accentColor} font-mono font-bold tracking-[0.2em] uppercase text-xs sm:text-sm drop-shadow-md`}>
                    {currentSlide.tag}
                  </span>
                </div>

                {/* Título Oficial del Servicio con font-display */}
                <h1 className="font-display text-4xl sm:text-5xl md:text-6xl font-extrabold text-white tracking-tight leading-[1.05] drop-shadow-2xl">
                  {currentSlide.title}
                </h1>

                {/* Descripción Exacta del Ecosistema */}
                <p className="text-base sm:text-lg md:text-xl text-slate-300 max-w-2xl leading-relaxed font-normal border-l-2 border-brand-sage/80 pl-6 drop-shadow-lg">
                  {currentSlide.description}
                </p>

                {/* Botón de Exploración Rápida con ergonomía móvil */}
                <div className="pt-2 flex flex-wrap items-center gap-4">
                  <a
                    href={currentSlide.href}
                    className="min-h-[48px] inline-flex items-center gap-2.5 px-6 py-3 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-black text-xs uppercase tracking-wider shadow-sm ring-1 ring-amber-400/40 hover:shadow-md hover:shadow-amber-500/20 active:scale-[0.98] transition-all duration-200 ease-out cursor-pointer"
                  >
                    <span>Explorar {currentSlide.title}</span>
                    <ArrowRight className="w-4 h-4" />
                  </a>

                  {(onOpenQuoteModal || onOpenCheckout) && (
                    <button
                      type="button"
                      onClick={() => {
                        if (onOpenQuoteModal) {
                          onOpenQuoteModal({
                            id: currentSlide.id,
                            title: currentSlide.title,
                            logoUrl: currentSlide.logo
                          });
                        } else if (onOpenCheckout) {
                          onOpenCheckout({
                            title: `Consulta Técnica - ${currentSlide.title}`,
                            amount: 49.99,
                            badgeText: "Grupo SARA Oficial",
                            isSubscription: false
                          });
                        }
                      }}
                      className="min-h-[48px] px-5 py-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-white font-bold text-xs uppercase tracking-wider flex items-center gap-2.5 transition-all duration-200 ease-out hover:border-brand-sage active:scale-[0.98] ring-1 ring-black/[0.05]"
                      title={`Ver planes y cotización de ${currentSlide.title}`}
                    >
                      <ShieldCheck className="w-4 h-4 text-emerald-400" />
                      <span>Cotizar Servicio</span>
                    </button>
                  )}
                </div>
              </motion.div>
            </AnimatePresence>

          </div>

          {/* Columna Derecha: Logotipo Oficial Flotante Libre SIN CUADRO */}
          <div className="lg:col-span-6 flex items-center justify-center p-4">
            <AnimatePresence mode="wait">
              <motion.div
                key={`logo-${currentSlide.id}`}
                initial={{ opacity: 0, scale: 0.9, y: 15 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.92, y: -15 }}
                transition={{ duration: 0.4, ease: "easeOut" }}
                className="relative flex items-center justify-center w-full max-w-lg"
              >
                {/* Resplandor ambiental suave difuso detrás del logotipo */}
                <div className={`absolute w-72 h-72 sm:w-96 sm:h-96 rounded-full bg-gradient-to-tr ${currentSlide.glowColor} blur-3xl opacity-70 pointer-events-none`} />

                {/* Logotipo oficial 3D transparente flotando libremente o Emblema Panal GoBee */}
                {currentSlide.id === "fletes" ? (
                  <div className="relative z-10 flex flex-col items-center justify-center text-center p-8 rounded-[36px] bg-gradient-to-b from-[#0D1322]/98 via-[#0B111E]/98 to-[#070B14]/98 border-2 border-[#FDBE3B]/65 shadow-[0_28px_75px_rgba(253,190,59,0.26)] w-full max-w-md hover:scale-[1.02] transition-transform duration-500 overflow-hidden">
                    {/* Malla sutil de Panal de Abejas en bajo relieve */}
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 400 320"
                      className="pointer-events-none absolute inset-0 w-full h-full opacity-[0.14]"
                    >
                      <defs>
                        <pattern id="heroHoneycomb" width="46" height="80" patternUnits="userSpaceOnUse" patternTransform="scale(0.85)">
                          <path
                            d="M23 0L46 13.3V39.9L23 53.2L0 39.9V13.3L23 0ZM23 53.2V80M0 39.9L-23 53.2M46 39.9L69 53.2"
                            fill="none"
                            stroke="#FDBE3B"
                            strokeWidth="1.5"
                          />
                        </pattern>
                      </defs>
                      <rect width="400" height="320" fill="url(#heroHoneycomb)" />
                    </svg>
                    <div className="pointer-events-none absolute -top-16 left-1/2 -translate-x-1/2 w-56 h-56 rounded-full bg-[#FDBE3B]/20 blur-3xl" />

                    {/* Isotipo Hexagonal Panal 3D */}
                    <div className="relative z-10 mb-4">
                      <GobeeHexLogo size="hero" />
                    </div>

                    <span className="relative z-10 font-display text-6xl sm:text-7xl font-black tracking-tight text-white drop-shadow-[0_6px_18px_rgba(0,0,0,0.65)]">
                      Go<span className="text-[#FDBE3B]">Bee</span>
                    </span>
                    <span className="relative z-10 mt-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.22em] text-slate-300">
                      Un servicio de Grupo Sara
                    </span>

                    {/* Pill motivacional: 1er Viaje Gratis + Billetera */}
                    <div className="relative z-10 mt-4 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#FDBE3B] text-[#111827] text-[11px] font-black uppercase tracking-wider shadow-lg shadow-amber-500/25">
                      <Gift className="w-3.5 h-3.5 stroke-[2.5]" />
                      <span>Regístrate · 1er Viaje Gratis</span>
                    </div>

                    <div className="relative z-10 mt-5 grid grid-cols-2 gap-2 w-full">
                      {["GoBee Go", "GoBee XL", "GoBee Express", "GoBee Cargo"].map((cat) => (
                        <span
                          key={cat}
                          className="px-3 py-2 rounded-xl bg-slate-950/70 backdrop-blur-xs border border-[#FDBE3B]/30 text-xs font-extrabold text-[#FDBE3B] hover:bg-[#FDBE3B]/15 transition-colors"
                        >
                          {cat}
                        </span>
                      ))}
                    </div>
                  </div>
                ) : (
                  <img
                    src={currentSlide.logo}
                    alt={currentSlide.title}
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src = "/logo-hero.png"
                    }}
                    className="relative z-10 max-h-[300px] sm:max-h-[380px] md:max-h-[440px] w-auto h-auto object-contain filter drop-shadow-[0_20px_45px_rgba(0,0,0,0.95)] hover:scale-105 transition-transform duration-500 ease-out"
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </div>

        </div>

        {/* Indicador de progreso sutil y selector de servicios */}
        <div className="mt-10 pt-6 flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.08]">
          <div className="flex items-center gap-2 overflow-x-auto py-1">
            {servicesSlides.map((s, idx) => {
              const isSelected = idx === currentIndex
              return (
                <button
                  key={s.id}
                  onClick={() => setCurrentIndex(idx)}
                  className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-mono font-bold tabular-nums transition-all duration-200 ease-out cursor-pointer active:scale-[0.98] ${
                    isSelected 
                      ? "bg-amber-500 text-slate-950 shadow-sm font-black ring-1 ring-amber-400" 
                      : "text-slate-400 hover:text-white bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.06]"
                  }`}
                >
                  {s.indexNum} {s.title.replace('SARA-', '')}
                </button>
              )
            })}
          </div>

          <div className="text-xs font-mono tabular-nums text-slate-400 uppercase tracking-widest hidden sm:block">
            {currentIndex + 1} de {servicesSlides.length} Módulos Activos
          </div>
        </div>

      </div>
    </section>
  )
}
