import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom'
import { AppHeader } from './components/AppHeader'
import { BottomNav } from './components/BottomNav'
import { AuthProvider, useAuth } from './context/AuthContext'
import { DataProvider, useData } from './context/DataContext'
import { AccesoPage } from './pages/AccesoPage'
import { AjustesPage } from './pages/AjustesPage'
import { GuiaPage } from './pages/GuiaPage'
import { ArmarPage } from './pages/ArmarPage'
import { FechasPage } from './pages/FechasPage'
import { JugadoresPage } from './pages/JugadoresPage'
import { JugadorPage } from './pages/JugadorPage'
import { PartidosPage } from './pages/PartidosPage'
import { PlataPage } from './pages/PlataPage'
import { PrioridadPage } from './pages/PrioridadPage'
import { PrivacidadPage } from './pages/PrivacidadPage'
import { PuntosPage } from './pages/PuntosPage'
import { RankingPage } from './pages/RankingPage'
import { ToastProvider } from './ui/Toast'

// Páginas visibles sin estar registrado
const PUBLIC_PATHS = ['/privacidad', '/puntos', '/prioridad']

function Shell() {
  const { ready, hasSession, authError } = useAuth()
  const { group, groupsLoading, needsRegistration, needsPlayerLink, error } = useData()
  const location = useLocation()
  const isPublic = PUBLIC_PATHS.includes(location.pathname)

  if (!ready || (hasSession && groupsLoading)) {
    return (
      <main>
        <div className="empty">
          <div className="big">🎾</div>
          <p>Cargando…</p>
        </div>
      </main>
    )
  }

  // la sesión invisible no se pudo crear (red caída o límite transitorio):
  // pantalla clara con reintento, en vez de un formulario que falla críptico
  if (!hasSession && !isPublic) {
    return (
      <main>
        <div className="empty">
          <div className="big">📶</div>
          <p>
            No pudimos conectar con el servidor.
            <br />
            <span className="tiny">{authError}</span>
          </p>
          <button className="primary" onClick={() => window.location.reload()}>
            Reintentar
          </button>
        </div>
      </main>
    )
  }

  if (error && !group) {
    return (
      <main>
        <div className="empty">
          <div className="big">😵</div>
          <p>No se pudieron cargar los datos: {error}</p>
          <button className="primary" onClick={() => window.location.reload()}>
            Reintentar
          </button>
        </div>
      </main>
    )
  }

  // sin registrar, o con la sesión desvinculada de su jugador (entró desde
  // otro dispositivo): en ambos casos, "¿Quién sos?"
  if ((needsRegistration || needsPlayerLink) && !isPublic) {
    return <AccesoPage />
  }

  const isGuia = location.pathname === '/guia'
  const showChrome = group !== null && !isPublic && !isGuia

  return (
    <>
      {showChrome && <AppHeader />}
      <Routes>
        <Route path="/" element={<FechasPage />} />
        <Route path="/guia" element={<GuiaPage />} />
        <Route path="/ranking" element={<RankingPage />} />
        <Route path="/partidos" element={<PartidosPage />} />
        <Route path="/cargar" element={<PartidosPage />} />
        <Route path="/cargar/:id" element={<PartidosPage />} />
        <Route path="/historial" element={<PartidosPage />} />
        <Route path="/armar" element={<ArmarPage />} />
        <Route path="/plata" element={<PlataPage />} />
        <Route path="/jugadores" element={<JugadoresPage />} />
        <Route path="/jugador/:id" element={<JugadorPage />} />
        <Route path="/ajustes" element={<AjustesPage />} />
        <Route path="/puntos" element={<PuntosPage />} />
        <Route path="/prioridad" element={<PrioridadPage />} />
        <Route path="/privacidad" element={<PrivacidadPage />} />
      </Routes>
      {showChrome && <BottomNav />}
    </>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <DataProvider>
        <ToastProvider>
          <BrowserRouter>
            <Shell />
          </BrowserRouter>
        </ToastProvider>
      </DataProvider>
    </AuthProvider>
  )
}
