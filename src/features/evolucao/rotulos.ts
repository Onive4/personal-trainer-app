import { useState } from 'react'
import type { Periodo, SituacaoForca } from '../../engine/evolucao'

export const PERIODOS: { valor: Periodo; rotulo: string }[] = [
  { valor: '1m', rotulo: '1 mês' },
  { valor: '3m', rotulo: '3 meses' },
  { valor: 'tudo', rotulo: 'Tudo' },
]

export const SITUACAO: Record<SituacaoForca, { rotulo: string; cor: string }> = {
  subiu: { rotulo: '▲ subiu', cor: 'text-emerald-400' },
  caiu: { rotulo: '▼ caiu', cor: 'text-red-300' },
  parou: { rotulo: '■ parou', cor: 'text-amber-300' },
  cedo: { rotulo: 'ainda é cedo', cor: 'text-neutral-300' },
  sem_dados: { rotulo: '1 treino', cor: 'text-neutral-400' },
}

/** "07/12". */
export const diaMes = (data: string) => `${data.slice(8, 10)}/${data.slice(5, 7)}`

const CHAVE = 'evolucao:periodo'

/** O período escolhido vale também na tela do exercício, e ao voltar dela. */
export function usePeriodo(): [Periodo, (p: Periodo) => void] {
  const [periodo, setPeriodo] = useState<Periodo>(() => {
    const salvo = sessionStorage.getItem(CHAVE)
    return PERIODOS.find((p) => p.valor === salvo)?.valor ?? '3m'
  })
  return [
    periodo,
    (p) => {
      sessionStorage.setItem(CHAVE, p)
      setPeriodo(p)
    },
  ]
}
