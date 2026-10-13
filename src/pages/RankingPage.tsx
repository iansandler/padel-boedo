import { Info, Plus } from 'lucide-react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { IconButton, PageHeader, Segmented } from '../ui'
import { MatchHistory } from './ranking/MatchHistory'
import { RankingTable } from './ranking/RankingTable'
import '../styles/ranking.css'

type Vista = 'tabla' | 'partidos'

export function RankingPage() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const vista: Vista = params.get('vista') === 'partidos' ? 'partidos' : 'tabla'

  return (
    <main className="page">
      <PageHeader
        title="Ranking"
        actions={
          <>
            {/* cargar un partido suelto: solo en la lista de partidos */}
            {vista === 'partidos' && (
              <IconButton icon={Plus} label="Cargar partido" onClick={() => navigate('/partido/nuevo')} />
            )}
            <IconButton icon={Info} label="Cómo se calculan los puntos" onClick={() => navigate('/reglas#ranking')} />
          </>
        }
      />
      <Segmented<Vista>
        label="Vista"
        options={[
          { value: 'tabla', label: 'Tabla' },
          { value: 'partidos', label: 'Partidos' },
        ]}
        value={vista}
        onChange={(v) => setParams(v === 'partidos' ? { vista: 'partidos' } : {}, { replace: true })}
      />
      {vista === 'tabla' ? <RankingTable /> : <MatchHistory />}
    </main>
  )
}
