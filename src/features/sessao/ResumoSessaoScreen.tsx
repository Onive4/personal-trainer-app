import { useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { resumoSessao, seriesValidas } from '../../engine/progression'
import { duracaoAtiva } from '../../engine/tempo'
import { db } from '../../db/schema'
import { Button } from '../../ui/Button'
import { Tela } from '../../ui/Tela'
import { useCatalogo } from '../exercicios/useCatalogo'
import { textoDuracao, textoSerie } from './rotulos'

interface Props {
  sessionId: string
  onInicio: () => void
}

export function ResumoSessaoScreen({ sessionId, onInicio }: Props) {
  const catalogo = useCatalogo()
  const porSlug = useMemo(() => new Map((catalogo ?? []).map((e) => [e.slug, e])), [catalogo])
  const dados = useLiveQuery(async () => {
    const [sessao, logs, pendentes] = await Promise.all([
      db.sessions.get(sessionId),
      db.set_logs.where('session_id').equals(sessionId).toArray(),
      db.sync_outbox.count(),
    ])
    return { sessao, logs, pendentes }
  }, [sessionId])
  if (!dados) return null
  const { sessao, logs, pendentes } = dados
  if (!sessao) return <Tela titulo="Treino">{<Button onClick={onInicio}>Voltar ao início</Button>}</Tela>

  const r = resumoSessao(logs)
  const recordes = seriesValidas(logs).filter((l) => l.recorde)
  // Tempo ativo: sem pausas e sem as horas com o treino aberto e parado.
  const duracao = sessao.terminada_em ? duracaoAtiva(sessao, logs, sessao.terminada_em) : 0

  const itens = [
    { rotulo: 'Duração', valor: textoDuracao(duracao) },
    { rotulo: 'Séries', valor: String(r.series) },
    { rotulo: 'Exercícios', valor: String(r.exercicios) },
    ...(r.minutos_aerobico > 0 ? [{ rotulo: 'Aeróbico', valor: `${r.minutos_aerobico} min` }] : []),
  ]

  return (
    <Tela titulo="Treino feito!" rodape={<Button onClick={onInicio}>Voltar ao início</Button>}>
      <div className="grid grid-cols-2 gap-3">
        {itens.map((i) => (
          <div key={i.rotulo} className="rounded-2xl bg-neutral-900 p-4">
            <p className="text-sm text-neutral-400">{i.rotulo}</p>
            <p className="text-2xl font-bold">{i.valor}</p>
          </div>
        ))}
      </div>

      {recordes.length > 0 && (
        <section className="flex flex-col gap-2 rounded-2xl border border-amber-500/60 p-4">
          <h2 className="font-semibold text-amber-300">
            ★ {recordes.length} {recordes.length === 1 ? 'recorde' : 'recordes'}
          </h2>
          <ul className="flex flex-col gap-1 text-sm">
            {recordes.map((l) => (
              <li key={l.id}>
                {porSlug.get(l.exercise_id)?.nome_pt ?? l.exercise_id}: {textoSerie(l)}
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="text-sm text-neutral-400">
        {pendentes > 0
          ? 'Tudo salvo no celular. Vai para a nuvem assim que houver sinal.'
          : 'Tudo salvo e enviado.'}
      </p>
    </Tela>
  )
}
