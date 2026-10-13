import { Star } from 'lucide-react'
import { useState } from 'react'
import { useData } from '../../context/DataContext'
import { decimal } from '../../lib/format'
import { Avatar, Button, Sheet, useToast } from '../../ui'
import { errorMessage } from '../../lib/useAction'
import type { NightInfo } from './useNight'

// Figura de la noche: voto anónimo 1-10, pura estadística (no toca ranking
// ni prioridad).

export function FiguraLine({ night }: { night: NightInfo }) {
  const { voteSummary } = useData()
  const votes = voteSummary.filter((v) => v.eventId === night.event.id)
  if (votes.length === 0) return null
  const top = votes.reduce((a, b) => (b.avg > a.avg ? b : a))
  return (
    <div className="row row--sm">
      <Star size={16} className="t-warning" aria-hidden />
      <span className="t-subhead">
        Figura: <span className="t-strong">{night.names[top.playerId] ?? '?'}</span> · {decimal(top.avg)}
      </span>
    </div>
  )
}

export function VoteButton({ night }: { night: NightInfo }) {
  const data = useData()
  const { show } = useToast()
  const [open, setOpen] = useState(false)
  const [mine, setMine] = useState<Record<string, number>>({})
  const targets = night.played.filter((id) => id !== data.myPlayerId)
  if (targets.length === 0) return null

  const openSheet = async () => {
    setOpen(true)
    try {
      const mv = await data.myNightVotes(night.event.id)
      setMine(Object.fromEntries(mv.map((v) => [v.playerId, v.score])))
    } catch {
      // sin votos previos o RPC no disponible: se vota igual
    }
  }

  const vote = async (pid: string, score: number) => {
    const prev = mine[pid]
    setMine((m) => ({ ...m, [pid]: score }))
    try {
      await data.castNightVote(night.event.id, pid, score)
    } catch (e) {
      setMine((m) => ({ ...m, [pid]: prev }))
      show(errorMessage(e), { tone: 'error' })
    }
  }

  const done = targets.every((id) => mine[id])

  return (
    <>
      <Button variant="tonal" icon={Star} onClick={openSheet}>
        Votar la figura
      </Button>
      <Sheet
        open={open}
        onClose={() => {
          setOpen(false)
          void data.refresh()
        }}
        title="¿Cómo jugó cada uno?"
        footer={
          <Button
            variant="primary"
            block
            disabled={!done}
            onClick={() => {
              setOpen(false)
              void data.refresh()
              show('¡Gracias!')
            }}
          >
            Listo
          </Button>
        }
      >
        <div className="t-footnote">Del 1 al 10 · anónimo · no cuenta para el ranking</div>
        {targets.map((pid) => (
          <div key={pid} className="stack stack--sm">
            <span className="row row--sm">
              <Avatar id={pid} name={night.names[pid] ?? '?'} size={28} />
              <span className="t-strong">{night.names[pid]}</span>
            </span>
            <div className="vote-scale" role="radiogroup" aria-label={`Nota para ${night.names[pid]}`}>
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={mine[pid] === n}
                  className="vote-scale__opt"
                  onClick={() => void vote(pid, n)}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
        ))}
      </Sheet>
    </>
  )
}
