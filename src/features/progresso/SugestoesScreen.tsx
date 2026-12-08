import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import type { SugestaoMotor } from '../../engine/plateau'
import { db } from '../../db/schema'
import { Tela } from '../../ui/Tela'
import { formatarData } from '../../ui/datas'
import { useCatalogo } from '../exercicios/useCatalogo'
import { programaAtual } from '../programa/registros'
import { mudancasDaFase, responderSugestao, sugestoesAtuais } from './registros'

interface Props {
  userId: string
  onVoltar: () => void
}

const ROTULO_TIPO: Record<SugestaoMotor['tipo'], string> = {
  variar_serie: 'Variar a última série',
  faixa_reps: 'Mudar repetições',
  trocar_exercicio: 'Trocar exercício',
  mais_series: 'Mais séries',
  semana_leve: 'Semana leve',
  menos_series: 'Menos séries',
}

/** Sugestões do app quando a evolução trava. Nada muda sem "Aceitar". */
export function SugestoesScreen({ userId, onVoltar }: Props) {
  const catalogo = useCatalogo()
  const dados = useLiveQuery(async () => {
    if (!catalogo) return undefined
    // Dependência explícita: recalcula quando chega série, sessão ou resposta nova.
    await Promise.all([db.interventions.count(), db.set_logs.count(), db.sessions.count()])
    const [sugestoes, atual] = await Promise.all([sugestoesAtuais(userId, catalogo), programaAtual(userId)])
    const mudancas = atual ? await mudancasDaFase(atual.mesociclo.id) : []
    return { sugestoes, mudancas }
  }, [userId, catalogo])
  const [ocupado, setOcupado] = useState<string | null>(null)

  if (!dados || !catalogo) return null
  const { sugestoes, mudancas } = dados

  const responder = async (s: SugestaoMotor, aceita: boolean) => {
    if (!sugestoes) return
    setOcupado(s.chave)
    try {
      await responderSugestao(userId, sugestoes.mesociclo, s, aceita, catalogo)
    } finally {
      setOcupado(null)
    }
  }

  return (
    <Tela titulo="Sugestões do app" onVoltar={onVoltar}>
      {!sugestoes?.lista.length ? (
        <p className="text-neutral-300">
          Nenhuma sugestão agora. O app acompanha cada exercício e avisa aqui quando a evolução travar ou quando você
          precisar recuperar.
        </p>
      ) : (
        sugestoes.lista.map((s) => (
          <section key={s.chave} className="flex flex-col gap-3 rounded-2xl border border-orange-500/60 bg-neutral-900 p-4">
            <div>
              <p className="text-xs uppercase tracking-wide text-orange-300">{ROTULO_TIPO[s.tipo]}</p>
              <h2 className="text-lg font-semibold">{s.titulo}</h2>
            </div>
            <p className="text-neutral-300">{s.motivo}</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={ocupado !== null}
                onClick={() => void responder(s, false)}
                className="min-h-12 rounded-xl border border-neutral-600 disabled:opacity-50"
              >
                Agora não
              </button>
              <button
                type="button"
                disabled={ocupado !== null}
                onClick={() => void responder(s, true)}
                className="min-h-12 rounded-xl bg-orange-500 font-semibold text-black disabled:opacity-50"
              >
                Aceitar
              </button>
            </div>
            <p className="text-xs text-neutral-500">Agora não: o treino continua igual e o app volta a olhar depois do próximo treino.</p>
          </section>
        ))
      )}

      {mudancas.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="font-semibold">Mudanças nesta fase</h2>
          <ul className="flex flex-col gap-2">
            {mudancas.map((m) => (
              <li key={m.id} className="rounded-xl bg-neutral-900 p-3 text-sm">
                <p className="font-medium">{m.titulo}</p>
                <p className="text-neutral-400">
                  {formatarData(m.created_at)} · {m.motivo}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Tela>
  )
}
