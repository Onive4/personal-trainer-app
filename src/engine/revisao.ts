/**
 * Revisão de fim de fase — seção 9. Função pura: entra o que foi feito na
 * fase, sai o diagnóstico em números e frases simples, e o que a próxima
 * fase deve levar em conta (músculos e exercícios que travaram).
 */
import type { Exercicio } from './catalogo'
import { forcaDoTreino, type HistoricoSlot } from './plateau'
import type { TreinoDoExercicio } from './progression'
import { seriesValidas, type SerieBase } from './progression'
import { grupoDe } from './volume'

export type Situacao = 'subiu' | 'travou' | 'caiu' | 'sem_dados'

export interface EvolucaoExercicio {
  exercise_id: string
  nome: string
  musculo: string
  unidade: 'kg' | 'placas' | 'repeticoes'
  inicio: number | null
  fim: number | null
  variacao_pct: number | null
  situacao: Situacao
  /** Melhor série do primeiro e do último treino (o que a pessoa reconhece). */
  serie_inicio: SerieBase | null
  serie_fim: SerieBase | null
}

export interface DiagnosticoFase {
  sessoes_feitas: number
  sessoes_previstas: number
  /** 0–100. */
  aderencia_pct: number
  series_feitas: number
  series_planejadas: number
  recordes: number
  exercicios: EvolucaoExercicio[]
  musculos_progrediram: string[]
  musculos_travaram: string[]
  exercicios_travados: string[]
  peso: { inicio: number; fim: number } | null
  /** Frases para a tela, em português comum. */
  frases: string[]
}

export interface EntradaRevisao {
  slots: readonly HistoricoSlot[]
  catalogo: readonly Exercicio[]
  sessoes_feitas: number
  sessoes_previstas: number
  series_planejadas: number
  logs: readonly (SerieBase & { recorde?: boolean })[]
  pesos: readonly { data: string; peso_kg: number }[]
}

/** Força no começo e no fim: média dos 2 primeiros e dos 2 últimos treinos fora da semana leve. */
function evolucao(h: HistoricoSlot, porSlug: Map<string, Exercicio>): EvolucaoExercicio {
  const ex = porSlug.get(h.exercise_id)
  const treinos = h.treinos.filter((t) => !t.leve)
  const tipo = treinos.at(-1)?.series.at(-1)?.tipo_carga
  const doTipo = treinos.filter((t) => t.series.some((s) => s.tipo_carga === tipo))
  const valores = doTipo.map(forcaDoTreino).filter((v): v is number => v !== null)
  const unidade = tipo === 'kg' ? 'kg' : tipo === 'placas' ? 'placas' : 'repeticoes'
  const melhor = (t: TreinoDoExercicio | undefined): SerieBase | null => {
    if (!t) return null
    const v = t.series.filter((s) => s.tipo_carga === tipo)
    const peso = (s: SerieBase) => (s.tipo_carga === 'kg' ? (s.carga ?? 0) : (s.placas ?? 0))
    return v.sort((a, b) => peso(b) - peso(a) || (b.reps ?? 0) - (a.reps ?? 0))[0] ?? null
  }
  const base = {
    exercise_id: h.exercise_id,
    nome: h.nome,
    musculo: ex?.musculo_primario ?? '',
    unidade,
    serie_inicio: melhor(doTipo[0]),
    serie_fim: melhor(doTipo.at(-1)),
  } as const
  if (valores.length < 2) return { ...base, inicio: valores[0] ?? null, fim: valores[0] ?? null, variacao_pct: null, situacao: 'sem_dados' }
  const media = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length
  const n = Math.min(2, Math.floor(valores.length / 2)) || 1
  const inicio = media(valores.slice(0, n))
  const fim = media(valores.slice(-n))
  const variacao_pct = Math.round(((fim - inicio) / inicio) * 1000) / 10
  return {
    ...base,
    inicio: Math.round(inicio * 10) / 10,
    fim: Math.round(fim * 10) / 10,
    variacao_pct,
    situacao: variacao_pct > 2 ? 'subiu' : variacao_pct < -2 ? 'caiu' : 'travou',
  }
}

export function diagnosticoFase(e: EntradaRevisao): DiagnosticoFase {
  const porSlug = new Map(e.catalogo.map((x) => [x.slug, x]))
  // Um exercício pode ter aparecido em mais de um dia: junta o histórico.
  const porExercicio = new Map<string, HistoricoSlot>()
  for (const s of e.slots) {
    if (porSlug.get(s.exercise_id)?.padrao_movimento === 'aerobico') continue
    const atual = porExercicio.get(s.exercise_id)
    if (!atual) porExercicio.set(s.exercise_id, { ...s, treinos: [...s.treinos] })
    else {
      const vistos = new Set(atual.treinos.map((t) => t.session_id))
      atual.treinos.push(...s.treinos.filter((t) => !vistos.has(t.session_id)))
      atual.treinos.sort((a, b) => a.iniciada_em.localeCompare(b.iniciada_em))
    }
  }
  const exercicios = [...porExercicio.values()].map((h) => evolucao(h, porSlug))

  const porMusculo = new Map<string, Situacao[]>()
  for (const x of exercicios) {
    if (x.situacao === 'sem_dados' || !x.musculo) continue
    porMusculo.set(x.musculo, [...(porMusculo.get(x.musculo) ?? []), x.situacao])
  }
  const musculos_progrediram = [...porMusculo].filter(([, s]) => s.includes('subiu')).map(([m]) => m)
  const musculos_travaram = [...porMusculo].filter(([, s]) => !s.includes('subiu')).map(([m]) => m)
  const exercicios_travados = exercicios.filter((x) => x.situacao === 'travou' || x.situacao === 'caiu').map((x) => x.exercise_id)

  const validas = seriesValidas(e.logs).filter((l) => l.tipo_carga !== 'tempo')
  const recordes = seriesValidas(e.logs).filter((l) => l.recorde).length
  const pesos = [...e.pesos].sort((a, b) => a.data.localeCompare(b.data))
  const peso = pesos.length >= 2 ? { inicio: pesos[0]!.peso_kg, fim: pesos.at(-1)!.peso_kg } : null
  const aderencia_pct = e.sessoes_previstas ? Math.min(100, Math.round((e.sessoes_feitas / e.sessoes_previstas) * 100)) : 0

  const subiram = exercicios.filter((x) => x.situacao === 'subiu').length
  const frases = [
    `Você fez ${e.sessoes_feitas} de ${e.sessoes_previstas} treinos previstos (${aderencia_pct}%).`,
    subiram > 0
      ? `Sua força subiu em ${subiram} de ${exercicios.filter((x) => x.situacao !== 'sem_dados').length} exercícios.`
      : 'A força não subiu de forma clara nesta fase.',
    ...(recordes > 0 ? [`Foram ${recordes} ${recordes === 1 ? 'recorde' : 'recordes'}.`] : []),
    ...(exercicios_travados.length > 0
      ? [`${exercicios_travados.length} ${exercicios_travados.length === 1 ? 'exercício parou' : 'exercícios pararam'} de evoluir: a próxima fase troca ou ajusta.`]
      : []),
    ...(peso ? [`Peso: de ${fmt(peso.inicio)} kg para ${fmt(peso.fim)} kg.`] : []),
  ]

  return {
    sessoes_feitas: e.sessoes_feitas,
    sessoes_previstas: e.sessoes_previstas,
    aderencia_pct,
    series_feitas: validas.length,
    series_planejadas: e.series_planejadas,
    recordes,
    exercicios,
    musculos_progrediram,
    musculos_travaram,
    exercicios_travados,
    peso,
    frases,
  }
}

/**
 * Músculos prioritários da próxima fase (no máximo 2): primeiro um que
 * travou, depois os que a pessoa escolheu no questionário.
 */
export function enfaseDaProximaFase(travaram: readonly string[], escolhidos: readonly string[]): string[] {
  const comMeta = travaram.filter((m) => grupoDe(m) !== null)
  return [...new Set([...comMeta.slice(0, 1), ...escolhidos])].slice(0, 2)
}

const fmt = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',')
