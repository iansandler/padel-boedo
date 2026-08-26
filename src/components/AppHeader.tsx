import { Link } from 'react-router-dom'
import { useData } from '../context/DataContext'

// Barra superior: grupo + acceso a Ajustes.
export function AppHeader() {
  const { group } = useData()
  if (!group) return null
  return (
    <header className="app-header">
      <span className="app-header-group">
        🎾 <b>{group.name}</b>
      </span>
      <Link to="/ajustes" aria-label="Ajustes" className="app-header-gear">
        ⚙️
      </Link>
    </header>
  )
}
