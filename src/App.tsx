import { TriangleAlert, WifiOff } from 'lucide-react'
import { Component, useEffect, useMemo, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom'
import { BottomNav } from './components/BottomNav'
import { UpdatePill } from './components/UpdatePill'
import { AuthProvider, useAuth } from './context/AuthContext'
import { DataProvider, useData } from './context/DataContext'
import { AccesoPage } from './pages/AccesoPage'
import { ArmarPage } from './pages/ArmarPage'
import { FechaPage } from './pages/FechaPage'
import { GuiaPage } from './pages/GuiaPage'
import { JuevesPage } from './pages/JuevesPage'
import { JugadoresPage } from './pages/JugadoresPage'
import { JugadorPage } from './pages/JugadorPage'
import { PartidoPage } from './pages/PartidoPage'
import { guiaVista } from './pages/perfil/guia'
import { PerfilPage } from './pages/PerfilPage'
import { PlataPage } from './pages/PlataPage'
import { PrivacidadPage } from './pages/PrivacidadPage'
import { RankingPage } from './pages/RankingPage'
import { ReglasPage } from './pages/ReglasPage'
import { AvatarPhotos, Button, EmptyState, ToastProvider } from './ui'

// Páginas visibles sin estar registrado
const PUBLIC_PATHS = ['/privacidad', '/reglas', '/prioridad', '/puntos']

function LegacyCargarRedirect() {
  const { id } = useParams()
  return <Navigate to={id ? `/partido/${id}` : '/partido/nuevo'} replace />
}

// cada pantalla nueva arranca arriba (salvo links a una sección: #ranking)
function ScrollToTop() {
  const { pathname, hash } = useLocation()
  useEffect(() => {
    if (!hash) window.scrollTo(0, 0)
  }, [pathname, hash])
  return null
}

// Pantalla de carga: el logo sobre fondo claro. Es la misma que trae
// index.html antes del JS (estilos .boot ahí), así no hay salto al arrancar.
function LoadingScreen() {
  return (
    <div className="boot" role="status" aria-label="Cargando Pádel Boedo">
      <img className="boot__logo" src="/logo-mark.svg" alt="" width={136} height={136} />
      <div className="boot__name">Pádel Boedo</div>
      <div className="boot__bar">
        <span />
      </div>
    </div>
  )
}

function Shell() {
  const { ready, hasSession, authError } = useAuth()
  const { group, groupsLoading, loading, needsRegistration, needsPlayerLink, error, players } = useData()
  // fotos de perfil: cada <Avatar id /> las toma de acá
  const photos = useMemo(
    () => Object.fromEntries(players.filter((p) => p.photoUrl).map((p) => [p.id, p.photoUrl as string])),
    [players],
  )
  const location = useLocation()
  const isPublic = PUBLIC_PATHS.includes(location.pathname)

  if (!ready || (hasSession && (groupsLoading || (group && loading)))) return <LoadingScreen />

  // la sesión invisible no se pudo crear (red caída o límite transitorio):
  // pantalla clara con reintento, en vez de un formulario que falla críptico
  // (si los datos nunca cargaron, es un problema de conexión, no de "¿Quién sos?")
  if ((!hasSession || (error && (!group || needsPlayerLink))) && !isPublic) {
    return (
      <main className="page page--bare page--center">
        <EmptyState
          icon={WifiOff}
          title="No pudimos conectar"
          body={authError ?? error ?? 'Revisá la conexión y probá de nuevo.'}
          action={
            <Button variant="primary" onClick={() => window.location.reload()}>
              Reintentar
            </Button>
          }
        />
      </main>
    )
  }

  // sin registrar, o con la sesión desvinculada de su jugador (entró desde
  // otro dispositivo): en ambos casos, "¿Quién sos?"
  if ((needsRegistration || needsPlayerLink) && !isPublic) return <AccesoPage />

  // la guía de la primera vez va sin barra; si se vuelve a ver desde Perfil, con barra
  const showNav = group !== null && !(location.pathname === '/guia' && !guiaVista())

  return (
    <AvatarPhotos photos={photos}>
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<JuevesPage />} />
        <Route path="/fecha/:date" element={<FechaPage />} />
        <Route path="/ranking" element={<RankingPage />} />
        <Route path="/jugador/:id" element={<JugadorPage />} />
        <Route path="/partido/:id" element={<PartidoPage />} />
        <Route path="/armar" element={<ArmarPage />} />
        <Route path="/plata" element={<PlataPage />} />
        <Route path="/perfil" element={<PerfilPage />} />
        <Route path="/perfil/jugadores" element={<JugadoresPage />} />
        <Route path="/reglas" element={<ReglasPage />} />
        <Route path="/guia" element={<GuiaPage />} />
        <Route path="/privacidad" element={<PrivacidadPage />} />
        {/* rutas viejas (links compartidos, PWA instaladas) */}
        <Route path="/partidos" element={<Navigate to="/ranking?vista=partidos" replace />} />
        <Route path="/historial" element={<Navigate to="/ranking?vista=partidos" replace />} />
        <Route path="/cargar" element={<LegacyCargarRedirect />} />
        <Route path="/cargar/:id" element={<LegacyCargarRedirect />} />
        <Route path="/ajustes" element={<Navigate to="/perfil" replace />} />
        <Route path="/jugadores" element={<Navigate to="/perfil/jugadores" replace />} />
        <Route path="/prioridad" element={<Navigate to="/reglas" replace />} />
        <Route path="/puntos" element={<Navigate to="/reglas#ranking" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      {showNav && <BottomNav />}
    </AvatarPhotos>
  )
}

// Si algo falla al dibujar una pantalla: un aviso con "Reintentar" en vez
// de una pantalla en blanco.
class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="page page--bare page--center">
        <EmptyState
          icon={TriangleAlert}
          title="Algo salió mal"
          body="Volvé a abrir la app."
          action={
            <Button variant="primary" onClick={() => window.location.assign('/')}>
              Volver al inicio
            </Button>
          }
        />
      </main>
    )
  }
}

export default function App() {
  return (
    <ErrorBoundary>
    <AuthProvider>
      <DataProvider>
        <ToastProvider>
          <BrowserRouter>
            <Shell />
            <UpdatePill />
          </BrowserRouter>
        </ToastProvider>
      </DataProvider>
    </AuthProvider>
    </ErrorBoundary>
  )
}
