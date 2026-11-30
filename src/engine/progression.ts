/**
 * Registro de séries: e1RM, recorde, qual treino vem agora, semana leve e o
 * valor que já vem preenchido. Funções puras — entra estado, sai número.
 *
 * A dupla progressão (quando subir o peso) e os gatilhos de platô são do M5.
 */

export type TipoCarga = 'kg' | 'placas' | 'peso_corporal' | 'elastico' | 'tempo'

/** O mínimo de uma série que o motor precisa. */
export interface SerieBase {
  id: string
  session_id: string
  exercise_id: string
  serie_num: number
  tipo_carga: TipoCarga
  carga: number | null
  placas: number | null
  reps: number | null
  rir: number | null
  minutos: number | null
  gym_id: string | null
  maquina_label: string | null
  substitui_id: string | null
  anulada: boolean
  created_at: string
}

/**
 * Séries que valem: tira as que foram corrigidas (alguém aponta para elas em
 * substitui_id) e os registros de "desfazer" (anulada). Ordem de criação.
 */
export function seriesValidas<T extends SerieBase>(logs: readonly T[]): T[] {
  const substituidas = new Set(logs.map((l) => l.substitui_id).filter((x): x is string => !!x))
  return logs
    .filter((l) => !substituidas.has(l.id) && !l.anulada)
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
}

/** Epley ajustado pelo esforço (seção 7): carga × (1 + (reps + sobra) / 30). */
export function e1rm(carga: number, reps: number, rir: number | null): number | null {
  if (!(carga > 0) || !(reps > 0)) return null
  return Math.round(carga * (1 + (reps + (rir ?? 0)) / 30) * 100) / 100
}

/**
 * Onde a série é comparável. Placas só valem dentro da mesma máquina e da
 * mesma academia; sem carga externa, compara repetições.
 */
export function chaveComparacao(s: SerieBase): string | null {
  switch (s.tipo_carga) {
    case 'kg':
      return `kg|${s.exercise_id}`
    case 'placas':
      return `placas|${s.exercise_id}|${s.gym_id ?? ''}|${s.maquina_label ?? ''}`
    case 'peso_corporal':
    case 'elastico':
      return `${s.tipo_carga}|${s.exercise_id}`
    case 'tempo':
      return null
  }
}

/**
 * Número que mede a série dentro da chave de comparação (maior = melhor), do
 * jeito que um leigo entende recorde: mais peso; com o mesmo peso, mais
 * repetições. Sem carga, mais repetições.
 */
export function valorDaSerie(s: SerieBase): number | null {
  const reps = s.reps ?? 0
  if (reps <= 0 || s.tipo_carga === 'tempo') return null
  if (s.tipo_carga === 'kg') return (s.carga ?? 0) > 0 ? (s.carga ?? 0) * 1000 + reps : null
  if (s.tipo_carga === 'placas') return (s.placas ?? 0) > 0 ? (s.placas ?? 0) * 1000 + reps : null
  return reps
}

export type TipoRecorde = 'peso' | 'repeticoes'

/**
 * A série nova é recorde, e de quê? Só quando já existe histórico comparável
 * de outra sessão (a primeira vez não é recorde) e ela supera tudo o que já
 * foi feito, inclusive as séries anteriores do mesmo dia.
 */
export function tipoRecorde(nova: SerieBase, historico: readonly SerieBase[]): TipoRecorde | null {
  const chave = chaveComparacao(nova)
  const valor = valorDaSerie(nova)
  if (!chave || valor === null) return null
  const comparaveis = seriesValidas(historico).filter((h) => h.id !== nova.id && chaveComparacao(h) === chave)
  if (!comparaveis.some((h) => h.session_id !== nova.session_id)) return null
  const melhor = Math.max(...comparaveis.map((h) => valorDaSerie(h) ?? -Infinity))
  if (valor <= melhor) return null
  if (nova.tipo_carga !== 'kg' && nova.tipo_carga !== 'placas') return 'repeticoes'
  return Math.floor(valor / 1000) > Math.floor(melhor / 1000) ? 'peso' : 'repeticoes'
}

export const ehRecorde = (nova: SerieBase, historico: readonly SerieBase[]) => tipoRecorde(nova, historico) !== null

/** "Como foi esse exercício?" — uma resposta por exercício, opcional. Usada pela progressão (M5). */
export type Esforco = 'leve' | 'na_medida' | 'pesado'

export interface SessaoFeita {
  dia: number
  semana: number
  status: 'em_andamento' | 'concluida' | 'abandonada'
  iniciada_em: string
}

export interface ProximoTreino {
  dia: number
  semana: number
  /** Todas as sessões da fase foram feitas: hora da revisão (M5). */
  faseConcluida: boolean
}

/**
 * O próximo treino segue a sequência dos dias; a semana avança a cada volta
 * completa. Faltou um dia? A sequência continua de onde parou, sem castigo.
 */
export function proximoTreino(sessoes: readonly SessaoFeita[], diasSemana: number, semanas: number): ProximoTreino {
  const feitas = sessoes.filter((s) => s.status === 'concluida').sort((a, b) => a.iniciada_em.localeCompare(b.iniciada_em))
  const ultima = feitas.at(-1)
  return {
    dia: ultima ? (ultima.dia % diasSemana) + 1 : 1,
    semana: Math.min(semanas, Math.floor(feitas.length / diasSemana) + 1),
    faseConcluida: feitas.length >= diasSemana * semanas,
  }
}

export const ehSemanaLeve = (semana: number, semanas: number) => semana === semanas

/** Na semana leve, metade das séries (seção 7, rampa de esforço). */
export function seriesNaSemana(seriesAlvo: number, semana: number, semanas: number): number {
  return ehSemanaLeve(semana, semanas) ? Math.max(1, Math.ceil(seriesAlvo / 2)) : seriesAlvo
}

/** Sobra de repetições pedida na semana (rir_semana do slot). */
export function sobraDaSemana(rirSemana: readonly number[], semana: number): number {
  return rirSemana[Math.min(semana, rirSemana.length) - 1] ?? 2
}

/** Tipo de registro de carga mais provável para o aparelho. */
export function tipoCargaPadrao(equipamento: string, padrao: string): TipoCarga {
  if (padrao === 'aerobico') return 'tempo'
  if (equipamento === 'elastico' || equipamento === 'barra_fixa_elastico') return 'elastico'
  if (['peso_corporal', 'paralelas', 'barra_fixa', 'fitas_suspensao', 'ab_wheel', 'banco_hiperextensao', 'barra_baixa'].includes(equipamento))
    return 'peso_corporal'
  if (/^(maquina_|cadeira_|polia_)/.test(equipamento) || ['mesa_flexora', 'crossover'].includes(equipamento)) return 'placas'
  return 'kg'
}

/** Descanso entre séries, em segundos: mais nos exercícios principais. */
export function descansoSegundos(tipo: string): number {
  return tipo === 'composto' ? 120 : 90
}

const arredondar = (n: number, passo: number) => Math.max(0, Math.round(n / passo) * passo)

export interface Sugestao {
  carga: number | null
  placas: number | null
  reps: number
  minutos: number | null
}

/**
 * O que já vem preenchido na série: a série anterior de hoje; senão a mesma
 * série da última vez (na semana leve, ~70% do peso); senão só as repetições.
 */
export function sugestaoSerie(p: {
  feitasHoje: readonly SerieBase[]
  ultimaVez: readonly SerieBase[]
  serieNum: number
  repMin: number
  minutosAlvo: number | null
  semanaLeve: boolean
}): Sugestao {
  const anterior = p.feitasHoje.at(-1)
  if (anterior) {
    return { carga: anterior.carga, placas: anterior.placas, reps: anterior.reps ?? p.repMin, minutos: anterior.minutos ?? p.minutosAlvo }
  }
  const base = p.ultimaVez.find((s) => s.serie_num === p.serieNum) ?? p.ultimaVez.at(-1)
  if (base) {
    const f = p.semanaLeve ? 0.7 : 1
    return {
      carga: base.carga === null ? null : arredondar(base.carga * f, base.carga >= 10 ? 1 : 0.5),
      placas: base.placas === null ? null : arredondar(base.placas * f, 1),
      reps: base.reps ?? p.repMin,
      minutos: p.minutosAlvo,
    }
  }
  return { carga: null, placas: null, reps: p.repMin, minutos: p.minutosAlvo }
}

/** Check-in "Como você está hoje?": 1 = ruim, 5 = ótimo, nos três itens. */
export interface Readiness {
  sono: number
  dor: number
  estresse: number
}

/** Dia de recuperação ruim: média até 2,5 ou algum item no pior nível. */
export function prontidaoBaixa(r: Readiness | null | undefined): boolean {
  if (!r) return false
  const v = [r.sono, r.dor, r.estresse]
  return v.some((x) => x <= 1) || v.reduce((a, b) => a + b, 0) / 3 <= 2.5
}

export interface ResumoSessao {
  series: number
  exercicios: number
  /** Σ carga × reps das séries em kg. */
  volume_kg: number
  minutos_aerobico: number
  recordes: number
}

export function resumoSessao(logs: readonly (SerieBase & { recorde?: boolean })[]): ResumoSessao {
  const v = seriesValidas(logs)
  const forca = v.filter((s) => s.tipo_carga !== 'tempo')
  return {
    series: forca.length,
    exercicios: new Set(v.map((s) => s.exercise_id)).size,
    volume_kg: Math.round(forca.reduce((t, s) => t + (s.tipo_carga === 'kg' ? (s.carga ?? 0) * (s.reps ?? 0) : 0), 0)),
    minutos_aerobico: v.reduce((t, s) => t + (s.minutos ?? 0), 0),
    recordes: v.filter((s) => s.recorde).length,
  }
}
