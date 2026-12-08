import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { enfaseDaProximaFase, type EvolucaoExercicio } from '../../engine/revisao'
import { Button } from '../../ui/Button'
import { AvisoEstimativa, Tela } from '../../ui/Tela'
import { textoSerie } from '../sessao/rotulos'
import { useCatalogo } from '../exercicios/useCatalogo'
import { rotuloMusculo } from '../exercicios/rotulos'
import { anamneseAtual } from '../perfil/registros'
import { gerarProposta } from '../programa/registros'
import { diagnosticoAtual } from './registros'

interface Props {
  userId: string
  onVoltar: () => void
  onIr: (caminho: string) => void
}

function textoEvolucao(x: EvolucaoExercicio): string {
  if (x.situacao === 'sem_dados' || !x.serie_inicio || !x.serie_fim) return 'poucos treinos para comparar'
  return `${textoSerie(x.serie_inicio)} → ${textoSerie(x.serie_fim)}`
}

const COR: Record<EvolucaoExercicio['situacao'], string> = {
  subiu: 'text-emerald-400',
  travou: 'text-amber-300',
  caiu: 'text-red-300',
  sem_dados: 'text-neutral-500',
}
const ROTULO: Record<EvolucaoExercicio['situacao'], string> = { subiu: 'evoluiu', travou: 'travou', caiu: 'caiu', sem_dados: '—' }

/** Revisão de fim de fase (seção 9): o que foi feito e a proposta da próxima. */
export function FimDaFaseScreen({ userId, onVoltar, onIr }: Props) {
  const catalogo = useCatalogo()
  const porSlug = useMemo(() => new Map((catalogo ?? []).map((e) => [e.slug, e])), [catalogo])
  const dados = useLiveQuery(async () => {
    if (!catalogo) return undefined
    const [d, anamnese] = await Promise.all([diagnosticoAtual(userId, catalogo), anamneseAtual(userId)])
    return { d, anamnese }
  }, [userId, catalogo])
  const [gerando, setGerando] = useState(false)

  if (!dados || !catalogo) return null
  const { d, anamnese } = dados
  if (!d) {
    return (
      <Tela titulo="Fim da fase" onVoltar={onVoltar}>
        <p className="text-neutral-300">Você ainda não tem um treino aprovado.</p>
      </Tela>
    )
  }

  const enfase = enfaseDaProximaFase(d.musculos_travaram, anamnese?.respostas.objetivo.musculos_prioritarios ?? [])
  const proxima = async () => {
    setGerando(true)
    try {
      await gerarProposta(userId, catalogo, 0, { revisao: d, travados: d.exercicios_travados, enfase })
      onIr('/programa/proposta')
    } finally {
      setGerando(false)
    }
  }

  const exercicios = [...d.exercicios].sort((a, b) => (b.variacao_pct ?? -999) - (a.variacao_pct ?? -999))

  return (
    <Tela
      titulo="Sua fase terminou"
      onVoltar={onVoltar}
      rodape={
        <Button onClick={() => void proxima()} disabled={gerando}>
          Ver a próxima fase
        </Button>
      }
    >
      <section className="flex flex-col gap-2 rounded-2xl bg-neutral-900 p-4">
        {d.frases.map((f) => (
          <p key={f}>{f}</p>
        ))}
      </section>

      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-neutral-900 p-4">
          <p className="text-sm text-neutral-400">Treinos feitos</p>
          <p className="text-2xl font-bold">
            {d.sessoes_feitas}/{d.sessoes_previstas}
          </p>
        </div>
        <div className="rounded-2xl bg-neutral-900 p-4">
          <p className="text-sm text-neutral-400">Recordes</p>
          <p className="text-2xl font-bold">{d.recordes}</p>
        </div>
      </div>

      <section className="flex flex-col gap-2">
        <h2 className="font-semibold">Como foi cada exercício</h2>
        <p className="text-sm text-neutral-400">Sua melhor série no começo e no fim da fase.</p>
        <ul className="flex flex-col gap-2">
          {exercicios.map((x) => (
            <li key={x.exercise_id} className="rounded-xl bg-neutral-900 p-3">
              <div className="flex items-baseline justify-between gap-2">
                <p className="font-medium">{porSlug.get(x.exercise_id)?.nome_pt ?? x.nome}</p>
                <span className={`shrink-0 text-sm font-semibold ${COR[x.situacao]}`}>{ROTULO[x.situacao]}</span>
              </div>
              <p className="text-sm text-neutral-400">{textoEvolucao(x)}</p>
            </li>
          ))}
        </ul>
      </section>

      {(d.musculos_progrediram.length > 0 || d.musculos_travaram.length > 0) && (
        <section className="flex flex-col gap-1 text-sm">
          {d.musculos_progrediram.length > 0 && (
            <p>
              <span className="text-emerald-400">Evoluíram:</span> {d.musculos_progrediram.map(rotuloMusculo).join(', ')}
            </p>
          )}
          {d.musculos_travaram.length > 0 && (
            <p>
              <span className="text-amber-300">Travaram:</span> {d.musculos_travaram.map(rotuloMusculo).join(', ')}
            </p>
          )}
        </section>
      )}

      <section className="rounded-2xl border border-neutral-800 p-4 text-sm text-neutral-300">
        <p className="font-semibold text-neutral-100">O que muda na próxima fase</p>
        <ul className="mt-2 flex list-disc flex-col gap-1 pl-5">
          {enfase.length > 0 && <li>Mais atenção a: {enfase.map(rotuloMusculo).join(', ')}.</li>}
          {d.exercicios.some((x) => x.situacao === 'subiu') && <li>Os exercícios principais em que você está evoluindo continuam, para o peso seguir subindo.</li>}
          {d.exercicios_travados.length > 0 && <li>Os exercícios que travaram são trocados quando houver opção na sua academia.</li>}
          <li>Os exercícios menores e o jeito de fazer a última série podem mudar, para variar.</li>
          <li>Você vê a proposta inteira e pode trocar qualquer exercício antes de começar.</li>
        </ul>
      </section>

      <AvisoEstimativa>
        "Evoluiu" e "travou" vêm de uma estimativa de força feita com o peso e as repetições: serve para comparar você com
        você mesmo, não é um teste de carga máxima.
      </AvisoEstimativa>
    </Tela>
  )
}
