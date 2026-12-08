/**
 * O que a pessoa já fez num exercício, para lembrar durante o treino. Funções puras.
 */
import type { Exercicio } from './catalogo'
import { chaveComparacao, seriesNormais, valorDaSerie, type SerieBase, type TreinoDoExercicio } from './progression'

export interface TreinoNoHistorico<T extends SerieBase = SerieBase> {
  session_id: string
  iniciada_em: string
  leve: boolean
  series: T[]
  /** A série que melhor representa o dia: maior peso e, com o mesmo peso, mais repetições. */
  melhor: T
  /** Diferença para o treino anterior comparável. null = não há com o que comparar. */
  mudanca: { tipo: 'peso' | 'placas' | 'repeticoes' | 'igual'; valor: number } | null
}

function melhorDe<T extends SerieBase>(series: readonly T[]): T {
  return seriesNormais(series).reduce((a, b) => ((valorDaSerie(b) ?? -1) > (valorDaSerie(a) ?? -1) ? b : a))
}

function comparar(antes: SerieBase, agora: SerieBase): TreinoNoHistorico['mudanca'] {
  const chave = chaveComparacao(agora)
  if (!chave || chave !== chaveComparacao(antes)) return null
  if (agora.tipo_carga === 'kg' && agora.carga !== antes.carga)
    return { tipo: 'peso', valor: Math.round(((agora.carga ?? 0) - (antes.carga ?? 0)) * 100) / 100 }
  if (agora.tipo_carga === 'placas' && agora.placas !== antes.placas) return { tipo: 'placas', valor: (agora.placas ?? 0) - (antes.placas ?? 0) }
  const reps = (agora.reps ?? 0) - (antes.reps ?? 0)
  return reps === 0 ? { tipo: 'igual', valor: 0 } : { tipo: 'repeticoes', valor: reps }
}

/**
 * Os últimos treinos do exercício, do mais novo ao mais velho. A semana leve aparece, mas não
 * entra na comparação: o peso menor é de propósito.
 */
export function ultimosTreinos(treinos: readonly TreinoDoExercicio[], quantos = 5): TreinoNoHistorico[] {
  const ordenados = treinos.filter((t) => t.series.length > 0).sort((a, b) => a.iniciada_em.localeCompare(b.iniciada_em))
  let anterior: SerieBase | null = null
  const r = ordenados.map((t): TreinoNoHistorico => {
    const melhor = melhorDe(t.series)
    const mudanca = t.leve || !anterior ? null : comparar(anterior, melhor)
    if (!t.leve) anterior = melhor
    return { session_id: t.session_id, iniciada_em: t.iniciada_em, leve: t.leve, series: [...t.series], melhor, mudanca }
  })
  return r.reverse().slice(0, quantos)
}

const comPeso = (s: SerieBase) => s.tipo_carga === 'kg' || s.tipo_carga === 'placas'

/**
 * Primeira vez num exercício: o mais recente parecido (mesmo músculo e mesmo movimento) que a
 * pessoa fez com peso, e a melhor série daquele dia. É só uma lembrança: máquinas e barras
 * diferentes pedem pesos diferentes, então o valor nunca vem preenchido.
 */
export function exercicioParecido<T extends SerieBase>(
  alvo: Exercicio,
  validas: readonly T[],
  porSlug: ReadonlyMap<string, Exercicio>,
): { exercicio: Exercicio; serie: T } | null {
  const candidatas = validas.filter((s) => {
    const e = porSlug.get(s.exercise_id)
    return !!e && e.slug !== alvo.slug && comPeso(s) && e.musculo_primario === alvo.musculo_primario && e.padrao_movimento === alvo.padrao_movimento && e.unilateral === alvo.unilateral
  })
  const ultima = candidatas.reduce<T | null>((a, b) => (!a || b.created_at > a.created_at ? b : a), null)
  if (!ultima) return null
  const doDia = candidatas.filter((s) => s.session_id === ultima.session_id && s.exercise_id === ultima.exercise_id)
  return { exercicio: porSlug.get(ultima.exercise_id)!, serie: melhorDe(doDia) }
}
