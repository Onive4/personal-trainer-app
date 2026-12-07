/**
 * Evolução (M6): o que progrediu no período. Funções puras: entram os treinos
 * feitos, as medidas e o plano; saem os números da tela. Datas em AAAA-MM-DD,
 * já no horário de São Paulo; semanas de segunda a domingo.
 */
import type { Exercicio } from './catalogo'
import { mediaMovel7, type Pesagem } from './nutrition'
import { chaveComparacao, e1rm, seriesValidas, type SerieBase } from './progression'
import { GRUPOS, volumeSemanal, type Grupo } from './volume'

// ---------------------------------------------------------------------------
// Datas
// ---------------------------------------------------------------------------

const DIA = 86_400_000
const utc = (d: string) => Date.parse(`${d}T00:00:00Z`)
export const somarDias = (d: string, n: number) => new Date(utc(d) + n * DIA).toISOString().slice(0, 10)
/** Segunda-feira da semana de `d`. */
export const segundaDe = (d: string) => somarDias(d, -((new Date(utc(d)).getUTCDay() + 6) % 7))

export type Periodo = '1m' | '3m' | 'tudo'
const SEMANAS_DO_PERIODO = { '1m': 4, '3m': 13 } as const

/** Primeiro dia do período: sempre uma segunda, para não cortar semana no meio. null = tudo. */
export function inicioDoPeriodo(periodo: Periodo, hoje: string): string | null {
  return periodo === 'tudo' ? null : somarDias(segundaDe(hoje), -7 * SEMANAS_DO_PERIODO[periodo])
}

// ---------------------------------------------------------------------------
// Entradas
// ---------------------------------------------------------------------------

export type SerieFeita = SerieBase & { recorde?: boolean }

/** Um treino concluído. `data` é o dia das séries, não o de quando o treino foi aberto. */
export interface TreinoFeito {
  id: string
  data: string
  /** Semana leve: peso menor de propósito, fica fora da comparação de força. */
  leve: boolean
  series: readonly SerieFeita[]
}

/** Quantos treinos por semana o plano pedia, a partir de `desde`. */
export interface PlanoNoTempo {
  desde: string
  dias_semana: number
}

const noPeriodo = (data: string, desde: string | null) => desde === null || data >= desde

// ---------------------------------------------------------------------------
// Força por exercício
// ---------------------------------------------------------------------------

export type SituacaoForca = 'subiu' | 'cedo' | 'parou' | 'caiu' | 'sem_dados'

export interface PontoForca {
  data: string
  /** Altura na linha: junta peso e repetições. Não vai para a tela como número. */
  forca: number
  /** A melhor série do dia, que é o que a pessoa reconhece. */
  serie: SerieFeita
  recorde: boolean
}

export interface ForcaExercicio {
  exercise_id: string
  pontos: PontoForca[]
  antes: SerieFeita | null
  agora: SerieFeita | null
  variacao_pct: number | null
  situacao: SituacaoForca
}

const forcaDaSerie = (s: SerieBase): number | null => {
  if (s.tipo_carga === 'kg') return e1rm(s.carga ?? 0, s.reps ?? 0, null)
  if (s.tipo_carga === 'placas') return e1rm(s.placas ?? 0, s.reps ?? 0, null)
  return s.tipo_carga === 'tempo' ? null : (s.reps ?? 0) || null
}

/** Variação menor que isto é oscilação normal de um dia para o outro. */
const MARGEM_PCT = 2
/** A partir de quantos treinos dá para dizer que parou ou caiu (mesma janela do platô). Antes, pode ser só um dia ruim. */
const TREINOS_PARA_CONCLUIR = 4

const melhorPonto = (p: readonly PontoForca[]) => p.reduce((a, b) => (b.forca > a.forca ? b : a))

/**
 * Uma linha por exercício. Só compara o que é comparável: a medida usada por
 * último (quilos, placas da mesma máquina e academia, ou repetições). Compara o
 * melhor do começo com o melhor do fim (até 2 treinos de cada lado), e são essas
 * as séries mostradas: o "subiu" sempre bate com o que está escrito.
 */
export function forcaDoExercicio(exercise_id: string, treinos: readonly TreinoFeito[], desde: string | null): ForcaExercicio {
  const dias = treinos
    .filter((t) => !t.leve && noPeriodo(t.data, desde))
    .map((t) => ({ data: t.data, series: seriesValidas(t.series).filter((s) => s.exercise_id === exercise_id && forcaDaSerie(s) !== null) }))
    .filter((t) => t.series.length > 0)
    .sort((a, b) => a.data.localeCompare(b.data))
  const ultima = dias.at(-1)?.series.at(-1)
  const chave = ultima ? chaveComparacao(ultima) : null
  const pontos = dias.flatMap(({ data, series }): PontoForca[] => {
    const comparaveis = series
      .filter((s) => chaveComparacao(s) === chave)
      .map((s) => ({ data, forca: forcaDaSerie(s)!, serie: s, recorde: false }))
    if (!comparaveis.length) return []
    return [{ ...melhorPonto(comparaveis), recorde: comparaveis.some((c) => c.serie.recorde) }]
  })

  if (pontos.length < 2) {
    const unica = pontos[0]?.serie ?? null
    return { exercise_id, pontos, antes: unica, agora: unica, variacao_pct: null, situacao: 'sem_dados' }
  }
  const n = Math.min(2, Math.floor(pontos.length / 2))
  const antes = melhorPonto(pontos.slice(0, n))
  const agora = melhorPonto(pontos.slice(-n))
  const variacao_pct = Math.round(((agora.forca - antes.forca) / antes.forca) * 1000) / 10
  const situacao: SituacaoForca =
    variacao_pct > MARGEM_PCT ? 'subiu' : pontos.length < TREINOS_PARA_CONCLUIR ? 'cedo' : variacao_pct < -MARGEM_PCT ? 'caiu' : 'parou'
  return { exercise_id, pontos, antes: antes.serie, agora: agora.serie, variacao_pct, situacao }
}

const ORDEM: Record<SituacaoForca, number> = { subiu: 0, caiu: 1, parou: 2, cedo: 3, sem_dados: 4 }

/** Todos os exercícios feitos no período: primeiro o que subiu, por último o que ainda não dá para comparar. */
export function forcaPorExercicio(treinos: readonly TreinoFeito[], desde: string | null): ForcaExercicio[] {
  const slugs = new Set(
    treinos.filter((t) => noPeriodo(t.data, desde)).flatMap((t) => seriesValidas(t.series).filter((s) => s.tipo_carga !== 'tempo').map((s) => s.exercise_id)),
  )
  return [...slugs]
    .map((s) => forcaDoExercicio(s, treinos, desde))
    .sort((a, b) => ORDEM[a.situacao] - ORDEM[b.situacao] || Math.abs(b.variacao_pct ?? 0) - Math.abs(a.variacao_pct ?? 0) || a.exercise_id.localeCompare(b.exercise_id))
}

// ---------------------------------------------------------------------------
// Semanas: frequência e séries por músculo
// ---------------------------------------------------------------------------

export interface Semana {
  /** Segunda-feira. */
  inicio: string
  feitos: number
  previstos: number | null
  /** A semana em que a pessoa começou e a atual: aparecem, mas não entram nas contas. */
  parcial: boolean
}

export interface Frequencia {
  semanas: Semana[]
  /** Feitos ÷ previstos nas semanas inteiras, 0–100. null = ainda não há semana inteira. */
  pct: number | null
}

export function frequencia(treinos: readonly TreinoFeito[], planos: readonly PlanoNoTempo[], desde: string | null, hoje: string): Frequencia {
  if (!treinos.length) return { semanas: [], pct: null }
  const primeira = segundaDe(treinos.reduce((m, t) => (t.data < m ? t.data : m), treinos[0]!.data))
  const atual = segundaDe(hoje)
  const ordenados = [...planos].sort((a, b) => a.desde.localeCompare(b.desde))
  const semanas: Semana[] = []
  for (let s = desde && desde > primeira ? desde : primeira; s <= atual; s = somarDias(s, 7)) {
    const fim = somarDias(s, 6)
    semanas.push({
      inicio: s,
      feitos: treinos.filter((t) => t.data >= s && t.data <= fim).length,
      // Trocou de plano no meio da semana? Vale o que estava em vigor no fim dela.
      previstos: ordenados.filter((p) => p.desde <= fim).at(-1)?.dias_semana ?? null,
      parcial: s === primeira || s === atual,
    })
  }
  const inteiras = semanas.filter((s) => !s.parcial && s.previstos)
  const previstos = inteiras.reduce((t, s) => t + s.previstos!, 0)
  const feitos = inteiras.reduce((t, s) => t + s.feitos, 0)
  return { semanas, pct: previstos ? Math.min(100, Math.round((feitos / previstos) * 100)) : null }
}

export interface SeriesMusculo {
  grupo: Grupo
  series: number
  planejado: number | null
}

export interface SeriesPorMusculo {
  /** 'media' das semanas inteiras, ou 'semana' quando ainda não há nenhuma. */
  base: 'media' | 'semana'
  /** Segunda-feira da semana mostrada (base 'semana'). */
  semana: string | null
  grupos: SeriesMusculo[]
}

/** Séries por semana em cada músculo: 1 para o principal, 0,5 para cada secundário (como na montagem). */
export function seriesPorMusculo(
  treinos: readonly TreinoFeito[],
  semanas: readonly Semana[],
  catalogo: ReadonlyMap<string, Exercicio>,
  planejado: Readonly<Record<Grupo, number>> | null,
): SeriesPorMusculo | null {
  const somar = (daSemana: readonly Semana[]) => {
    const inicios = new Set(daSemana.map((s) => s.inicio))
    const itens = treinos
      .filter((t) => inicios.has(segundaDe(t.data)))
      .flatMap((t) => seriesValidas(t.series))
      .flatMap((s) => {
        const exercicio = catalogo.get(s.exercise_id)
        return exercicio && s.tipo_carga !== 'tempo' ? [{ exercicio, series: 1 }] : []
      })
    return volumeSemanal(itens)
  }
  const inteiras = semanas.filter((s) => !s.parcial)
  const referencia = inteiras.length ? inteiras : semanas.filter((s) => s.feitos > 0).slice(-1)
  if (!referencia.length) return null
  const total = somar(referencia)
  return {
    base: inteiras.length ? 'media' : 'semana',
    semana: inteiras.length ? null : referencia[0]!.inicio,
    grupos: GRUPOS.map((grupo) => ({
      grupo,
      series: Math.round((total[grupo] / referencia.length) * 10) / 10,
      planejado: planejado ? planejado[grupo] : null,
    })),
  }
}

// ---------------------------------------------------------------------------
// Peso e medidas
// ---------------------------------------------------------------------------

export interface PontoPeso extends Pesagem {
  /** Média dos 7 dias até aqui; null com menos de 3 pesagens na janela. */
  media: number | null
}

/** Corrigir uma medida cria registro novo: vale o último de cada dia. */
export function ultimaDoDia<T extends { data: string; created_at: string }>(medidas: readonly T[]): T[] {
  const porDia = new Map<string, T>()
  for (const m of [...medidas].sort((a, b) => a.created_at.localeCompare(b.created_at))) porDia.set(m.data, m)
  return [...porDia.values()].sort((a, b) => a.data.localeCompare(b.data))
}

export function curvaDePeso(pesagens: readonly Pesagem[], desde: string | null): PontoPeso[] {
  const todas = [...pesagens].sort((a, b) => a.data.localeCompare(b.data))
  return todas
    .filter((p) => noPeriodo(p.data, desde))
    .map((p) => {
      const media = mediaMovel7(todas, p.data)
      return { data: p.data, peso_kg: p.peso_kg, media: media === null ? null : Math.round(media * 10) / 10 }
    })
}

export interface VariacaoMedida<C extends string> {
  campo: C
  antes: number
  agora: number
  data_antes: string
  data_agora: string
}

/** Primeira e última medida de cada campo no período. Só entra o que tem duas para comparar. */
export function variacaoDasMedidas<C extends string>(
  medidas: readonly ({ data: string } & Record<C, number | null>)[],
  campos: readonly C[],
  desde: string | null,
): VariacaoMedida<C>[] {
  return campos.flatMap((campo) => {
    const v = medidas.filter((m) => noPeriodo(m.data, desde) && m[campo] !== null).sort((a, b) => a.data.localeCompare(b.data))
    const [a, b] = [v[0], v.at(-1)]
    return a && b && a !== b ? [{ campo, antes: a[campo]!, agora: b[campo]!, data_antes: a.data, data_agora: b.data }] : []
  })
}

// ---------------------------------------------------------------------------
// Resumo
// ---------------------------------------------------------------------------

export interface ResumoPeriodo {
  treinos: number
  recordes: number
  subiram: string[]
  pararam: string[]
  cairam: string[]
  /** Exercícios com treinos suficientes para comparar. */
  comparados: number
}

export function resumoDoPeriodo(treinos: readonly TreinoFeito[], forca: readonly ForcaExercicio[], desde: string | null): ResumoPeriodo {
  const doPeriodo = treinos.filter((t) => noPeriodo(t.data, desde))
  const de = (s: SituacaoForca) => forca.filter((f) => f.situacao === s).map((f) => f.exercise_id)
  return {
    treinos: doPeriodo.length,
    recordes: doPeriodo.flatMap((t) => seriesValidas(t.series)).filter((s) => s.recorde).length,
    subiram: de('subiu'),
    pararam: de('parou'),
    cairam: de('caiu'),
    comparados: forca.filter((f) => f.situacao !== 'sem_dados').length,
  }
}
