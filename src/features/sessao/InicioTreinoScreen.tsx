import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { contaSegundos, faixaDe } from '../../engine/catalogo'
import { memoriaDoExercicio } from '../progresso/registros'
import { prontidaoBaixa, seriesNaSemana, type Readiness } from '../../engine/progression'
import { useCatalogo } from '../exercicios/useCatalogo'
import { Button } from '../../ui/Button'
import { Tela } from '../../ui/Tela'
import { iniciarSessao, planejamento } from './registros'
import { PERGUNTAS_PRONTIDAO, textoSerie } from './rotulos'

interface Props {
  userId: string
  onVoltar: () => void
  onIr: (caminho: string, substituir?: boolean) => void
}

/** Escolha do dia e "Como você está hoje?". */
export function InicioTreinoScreen({ userId, onVoltar, onIr }: Props) {
  const plano = useLiveQuery(() => planejamento(userId), [userId])
  const catalogo = useCatalogo()
  const porSlug = useMemo(() => new Map((catalogo ?? []).map((e) => [e.slug, e])), [catalogo])
  const [dia, setDia] = useState<number | null>(null)
  const [respostas, setRespostas] = useState<Partial<Readiness>>({})
  const [iniciando, setIniciando] = useState(false)
  /** A melhor série da última vez em cada exercício do plano. */
  const ultimas = useLiveQuery(async () => {
    if (!plano || !catalogo) return undefined
    const pares = await Promise.all(
      plano.atual.slots.map(async (s) => [s.id, (await memoriaDoExercicio(userId, s, porSlug.get(s.exercise_id), '', porSlug)).historico[0]?.melhor] as const),
    )
    return new Map(pares)
  }, [plano, catalogo, porSlug, userId])

  if (plano === undefined) return null
  if (!plano) {
    return (
      <Tela titulo="Treino de hoje" onVoltar={onVoltar}>
        <p className="text-neutral-300">Você ainda não tem um treino. Monte o seu primeiro.</p>
        <Button onClick={() => onIr('/programa')}>Ver treino</Button>
      </Tela>
    )
  }

  const dias = [...new Set(plano.atual.slots.map((s) => s.dia))].sort((a, b) => a - b)
  const escolhido = dia ?? plano.dia
  const completa = PERGUNTAS_PRONTIDAO.every((p) => respostas[p.chave] !== undefined)
  const readiness = completa ? (respostas as Readiness) : null
  const semanaLeve = plano.semana === plano.atual.mesociclo.semanas

  const comecar = async () => {
    setIniciando(true)
    try {
      await iniciarSessao(userId, { dia: escolhido, semana: plano.semana, readiness })
      onIr('/treino', true)
    } finally {
      setIniciando(false)
    }
  }

  return (
    <Tela
      titulo="Treino de hoje"
      onVoltar={onVoltar}
      rodape={
        <Button onClick={() => void comecar()} disabled={iniciando}>
          Começar treino
        </Button>
      }
    >
      <p className="text-neutral-300">
        Semana {plano.semana} de {plano.atual.mesociclo.semanas}
        {semanaLeve ? ' · semana leve: menos séries e peso menor, para recuperar' : ''}
      </p>
      {plano.faseConcluida && (
        <section className="flex flex-col gap-2 rounded-xl border border-sky-900 p-3 text-sm text-sky-200">
          <p>Você completou esta fase. Veja como foi e a proposta da próxima; se preferir, pode treinar mais uma vez antes.</p>
          <Button variante="secundario" onClick={() => onIr('/progresso/fase')}>
            Ver como foi a fase
          </Button>
        </section>
      )}
      {!plano.faseConcluida && plano.volume_pct < 100 && (
        <p className="rounded-xl border border-amber-800 p-3 text-sm text-amber-200">
          Semana com menos séries: o app tirou 1 de cada 5 séries para você recuperar, como você aceitou.
        </p>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">Qual treino?</h2>
        {dias.map((d) => (
          <div key={d} className={`rounded-xl border ${d === escolhido ? 'border-orange-500 bg-orange-500/10' : 'border-neutral-800'}`}>
            <button
              type="button"
              onClick={() => setDia(d)}
              aria-expanded={d === escolhido}
              className="flex min-h-12 w-full items-center justify-between px-4 text-left"
            >
              <span>
                Treino {d}
                {plano.nomesDias[d - 1] ? ` · ${plano.nomesDias[d - 1]}` : ''}
              </span>
              {d === plano.dia && <span className="text-sm text-orange-300">o próximo</span>}
            </button>
            {d === escolhido && (
              <ol className="flex flex-col gap-1 px-4 pb-3 text-sm text-neutral-300">
                {plano.atual.slots
                  .filter((s) => s.dia === d)
                  .map((s, i) => (
                    <li key={s.id} className="flex justify-between gap-2">
                      <span className="min-w-0">
                        <span className="block truncate">
                          {i + 1}. {porSlug.get(s.exercise_id)?.nome_pt ?? s.exercise_id}
                        </span>
                        {ultimas?.get(s.id) && <span className="block text-xs text-neutral-400">última vez: {textoSerie(ultimas.get(s.id)!)}</span>}
                      </span>
                      <span className="shrink-0 text-neutral-500">
                        {s.tipo === 'aerobico' ? `${s.minutos} min` : `${seriesNaSemana(s.series_alvo, plano.semana, plano.atual.mesociclo.semanas, plano.volume_pct)} × ${faixaDe(s.exercise_id, s.rep_min, s.rep_max).join('–')}${contaSegundos(s.exercise_id) ? ' s' : ''}`}
                      </span>
                    </li>
                  ))}
              </ol>
            )}
          </div>
        ))}
        <p className="text-xs text-neutral-500">Só olhando? Pode voltar: o tempo começa a contar quando você toca em "Começar treino".</p>
      </section>

      <section className="flex flex-col gap-4">
        <div>
          <h2 className="font-semibold">Como você está hoje?</h2>
          <p className="text-sm text-neutral-400">Três toques, se quiser. Ajuda o app a entender sua recuperação.</p>
        </div>
        {PERGUNTAS_PRONTIDAO.map((p) => (
          <div key={p.chave} className="flex flex-col gap-1">
            <p className="text-sm">{p.titulo}</p>
            <div className="grid grid-cols-5 gap-1">
              {[1, 2, 3, 4, 5].map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-label={`${p.titulo}: ${v} de 5`}
                  onClick={() => setRespostas({ ...respostas, [p.chave]: v })}
                  className={`min-h-12 rounded-xl text-lg font-semibold ${
                    respostas[p.chave] === v ? 'bg-orange-500 text-black' : 'bg-neutral-900 active:bg-neutral-800'
                  }`}
                >
                  {v}
                </button>
              ))}
            </div>
            <div className="flex justify-between text-xs text-neutral-500">
              <span>{p.ruim}</span>
              <span>{p.bom}</span>
            </div>
          </div>
        ))}
        {prontidaoBaixa(readiness) && (
          <p className="rounded-xl border border-amber-800 p-3 text-sm text-amber-200">
            Dia pesado. Tudo bem fazer menos hoje: se precisar, faça só as primeiras séries de cada exercício ou use um
            peso um pouco menor.
          </p>
        )}
      </section>
    </Tela>
  )
}
