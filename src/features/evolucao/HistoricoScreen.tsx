import { useMemo } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { resumoSessao, type Esforco } from '../../engine/progression'
import { duracaoAtiva, duracaoConfiavel } from '../../engine/tempo'
import type { Compartilhado, SetLog } from '../../db/schema'
import { Button } from '../../ui/Button'
import { Tela } from '../../ui/Tela'
import { formatarData } from '../../ui/datas'
import { useCatalogo } from '../exercicios/useCatalogo'
import { INFO_TECNICA } from '../../engine/tecnicas'
import { textoDuracao, textoSerie } from '../sessao/rotulos'
import { DeQuem, NaoCompartilhaMais } from './DeQuem'
import { treinosPassados, type TreinoPassado } from './registros'
import { primeiroNome, usePessoa } from './usePessoa'

const titulo = (t: TreinoPassado) => `Treino ${t.sessao.dia}${t.nome ? ` · ${t.nome}` : ''}`
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

function diaDaSemana(data: string): string {
  return new Intl.DateTimeFormat('pt-BR', { weekday: 'long', timeZone: 'UTC' }).format(new Date(`${data}T00:00:00Z`))
}

const ESFORCO: Record<Esforco, string> = { leve: 'foi leve', na_medida: 'na medida', pesado: 'foi pesado' }

/** Treinos anteriores, do mais novo ao mais velho. */
export function HistoricoScreen({ userId, onVoltar, onIr }: { userId: string; onVoltar: () => void; onIr: (caminho: string) => void }) {
  const p = usePessoa(userId, { lista: true, soTreinos: true })
  if (!p) return null
  return (
    <Tela titulo="Treinos anteriores" onVoltar={onVoltar}>
      <DeQuem pessoas={p.pessoas} pessoa={p.pessoa} onEscolher={p.escolher} />
      <Lista key={p.pessoa?.id ?? ''} userId={userId} pessoa={p.pessoa} onIr={onIr} />
    </Tela>
  )
}

function Lista({ userId, pessoa, onIr }: { userId: string; pessoa: Compartilhado | null; onIr: (caminho: string) => void }) {
  const treinos = useLiveQuery(() => treinosPassados(userId, pessoa), [userId, pessoa])
  if (!treinos) return null
  return (
    <>
      {treinos.length === 0 && pessoa && <p className="text-neutral-300">Nenhum treino feito ainda.</p>}
      {treinos.length === 0 && !pessoa && (
        <>
          <p className="text-neutral-300">Nenhum treino feito ainda. Quando você terminar o primeiro, ele aparece aqui.</p>
          <Button onClick={() => onIr('/treino')}>Ir para o treino</Button>
        </>
      )}
      <ul className="flex flex-col gap-2">
        {treinos.map((t) => {
          const r = resumoSessao(t.series)
          return (
            <li key={t.id}>
              <button
                type="button"
                onClick={() => onIr(`/historico/${t.id}`)}
                className="flex w-full flex-col gap-0.5 rounded-2xl bg-neutral-900 p-4 text-left active:bg-neutral-800"
              >
                <span className="text-sm text-neutral-400">
                  {formatarData(t.data)} · {diaDaSemana(t.data)}
                </span>
                <span className="font-semibold">{titulo(t)}</span>
                <span className="text-sm text-neutral-300">
                  {plural(r.exercicios, 'exercício', 'exercícios')} · {plural(r.series, 'série', 'séries')}
                  {r.recordes > 0 && <span className="text-amber-300"> · ★ {plural(r.recordes, 'recorde', 'recordes')}</span>}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </>
  )
}

interface DetalheProps {
  userId: string
  sessionId: string
  onVoltar: () => void
  onExercicio: (slug: string) => void
}

/** Um treino anterior: o que foi feito em cada exercício. */
export function TreinoPassadoScreen(props: DetalheProps) {
  const p = usePessoa(props.userId, { soTreinos: true })
  if (!p) return null
  if (p.sumiu) return <NaoCompartilhaMais onVoltar={props.onVoltar} />
  return <Detalhe {...props} pessoa={p.pessoa} />
}

function Detalhe({ userId, sessionId, onVoltar, onExercicio, pessoa }: DetalheProps & { pessoa: Compartilhado | null }) {
  const catalogo = useCatalogo()
  const porSlug = useMemo(() => new Map((catalogo ?? []).map((e) => [e.slug, e])), [catalogo])
  const treinos = useLiveQuery(() => treinosPassados(userId, pessoa), [userId, pessoa])
  if (!catalogo || !treinos) return null
  const t = treinos.find((x) => x.id === sessionId)
  if (!t) {
    return (
      <Tela titulo="Treino" onVoltar={onVoltar}>
        <p className="text-neutral-300">Treino não encontrado neste aparelho.</p>
      </Tela>
    )
  }

  // Na ordem em que foram feitos.
  const porExercicio = new Map<string, SetLog[]>()
  for (const s of t.series) porExercicio.set(s.exercise_id, [...(porExercicio.get(s.exercise_id) ?? []), s])
  const r = resumoSessao(t.series)
  const duracao = t.sessao.terminada_em && duracaoConfiavel(t.series) ? duracaoAtiva(t.sessao, t.series, t.sessao.terminada_em) : null

  return (
    <Tela titulo={formatarData(t.data)} onVoltar={onVoltar}>
      <div className="-mt-3">
        {pessoa && <p className="text-neutral-400">Treino de {primeiroNome(pessoa)}</p>}
        <p className="text-lg font-semibold">{titulo(t)}</p>
        <p className="text-sm text-neutral-400">
          {diaDaSemana(t.data)}
          {duracao !== null && ` · ${textoDuracao(duracao)}`} · {plural(r.series, 'série', 'séries')}
          {t.leve && ' · semana leve'}
        </p>
      </div>
      <ul className="flex flex-col gap-2">
        {[...porExercicio].map(([slug, series]) => {
          const esforco = (t.sessao.esforcos ?? {})[series[0]!.slot_id ?? '']
          const aerobico = series[0]!.tipo_carga === 'tempo'
          const conteudo = (
            <>
              <span className="flex items-baseline justify-between gap-2">
                <span className="font-medium">{porSlug.get(slug)?.nome_pt ?? slug}</span>
                {!aerobico && <span className="shrink-0 text-sm text-orange-400">evolução ›</span>}
              </span>
              <span className="text-sm text-neutral-300">
                {[...series].sort((a, b) => a.serie_num - b.serie_num).map((s, i) => (
                  <span key={s.id}>
                    {i > 0 && ' · '}
                    <span className="whitespace-nowrap">
                      {textoSerie(s)}
                      {s.tecnica && <span className="text-violet-300"> ({INFO_TECNICA[s.tecnica].nome.toLowerCase()})</span>}
                      {s.recorde && <span className="text-amber-300"> ★</span>}
                    </span>
                  </span>
                ))}
              </span>
              {esforco && <span className="text-sm text-neutral-400">Você disse: {ESFORCO[esforco]}</span>}
            </>
          )
          const classe = 'flex w-full flex-col gap-1 rounded-2xl bg-neutral-900 p-4 text-left'
          return (
            <li key={slug}>
              {aerobico ? (
                <div className={classe}>{conteudo}</div>
              ) : (
                <button type="button" onClick={() => onExercicio(slug)} className={`${classe} active:bg-neutral-800`}>
                  {conteudo}
                </button>
              )}
            </li>
          )
        })}
      </ul>
      {r.recordes > 0 && <p className="text-sm text-neutral-400">★ recorde no dia em que foi feito.</p>}
    </Tela>
  )
}
