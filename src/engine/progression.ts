/**
 * Registro de séries: e1RM, recorde, qual treino vem agora, semana leve e o
 * valor que já vem preenchido. Funções puras — entra estado, sai número.
 *
 * A dupla progressão (quando subir o peso) e os gatilhos de platô são do M5.
 */
import type { Tecnica } from './tecnicas'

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
  /** Série feita com variação (tecnicas.ts). Registros antigos: ausente = série normal. */
  tecnica?: Tecnica | null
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

/** Sem as séries com variação, que mudam o peso ou as repetições de propósito. Se só houver delas, ficam todas. */
export function seriesNormais<T extends { tecnica?: Tecnica | null }>(series: readonly T[]): T[] {
  const normais = series.filter((s) => !s.tecnica)
  return normais.length ? normais : [...series]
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
export function proximoTreino(
  sessoes: readonly SessaoFeita[],
  diasSemana: number,
  semanas: number,
  /** Semana leve adiantada (gatilho B ou degrau 4): a partir dessa data, as sessões são leves. */
  leveDesde?: string | null,
): ProximoTreino {
  const feitas = sessoes.filter((s) => s.status === 'concluida').sort((a, b) => a.iniciada_em.localeCompare(b.iniciada_em))
  const ultima = feitas.at(-1)
  const dia = ultima ? (ultima.dia % diasSemana) + 1 : 1
  if (leveDesde) {
    // Uma volta completa de treinos leves e a fase termina.
    const leves = feitas.filter((s) => s.iniciada_em >= leveDesde).length
    return { dia, semana: semanas, faseConcluida: leves >= diasSemana }
  }
  return {
    dia,
    semana: Math.min(semanas, Math.floor(feitas.length / diasSemana) + 1),
    faseConcluida: feitas.length >= diasSemana * semanas,
  }
}

/** Slots em vigor: os que foram substituídos por um ajuste aceito saem. */
export function slotsVigentes<T extends { id: string; substituiu_slot_id: string | null }>(slots: readonly T[]): T[] {
  const substituidos = new Set(slots.map((s) => s.substituiu_slot_id).filter((x): x is string => !!x))
  return slots.filter((s) => !substituidos.has(s.id))
}

export const ehSemanaLeve = (semana: number, semanas: number) => semana === semanas

/**
 * Na semana leve, metade das séries (seção 7, rampa de esforço). Numa semana
 * com séries reduzidas (gatilho D, volume_pct 80), 20% a menos.
 */
export function seriesNaSemana(seriesAlvo: number, semana: number, semanas: number, volumePct = 100): number {
  if (ehSemanaLeve(semana, semanas)) return Math.max(1, Math.ceil(seriesAlvo / 2))
  return volumePct < 100 ? Math.max(1, Math.round((seriesAlvo * volumePct) / 100)) : seriesAlvo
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

const INFERIORES = new Set(['quadriceps', 'posterior_de_coxa', 'gluteos', 'panturrilha', 'adutores', 'abdutores'])
export type Regiao = 'superior' | 'inferior'
export const regiaoDe = (musculo: string): Regiao => (INFERIORES.has(musculo) ? 'inferior' : 'superior')

/** Um treino em que o exercício foi feito: as séries que valeram e o "Como foi?". */
export interface TreinoDoExercicio {
  session_id: string
  iniciada_em: string
  semana: number
  leve: boolean
  esforco: Esforco | null
  series: SerieBase[]
}

export type AcaoProgressao = 'subir' | 'mais_reps' | 'manter' | 'reduzir' | 'dificultar'

export interface SugestaoProgressao {
  acao: AcaoProgressao
  tipo_carga: TipoCarga
  carga: number | null
  placas: number | null
  reps: number
  /** "Hoje: 14 kg (+2 kg)": curto, para a tela da academia. */
  titulo: string
  /** Por quê, em uma frase. */
  motivo: string
}

/** Quanto sobe: halteres e parte de cima +2 kg; pernas com barra ou máquina +4 kg; pesos leves +1 kg; placas +1. */
export function incremento(tipo: TipoCarga, carga: number, regiao: Regiao, equipamento: string): number {
  if (tipo === 'placas') return 1
  if (carga < 8) return 1
  return regiao === 'inferior' && !equipamento.includes('halteres') ? 4 : 2
}

const fmt = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',')
const unidade = (tipo: TipoCarga, n: number) => (tipo === 'placas' ? `${fmt(n)} ${n === 1 ? 'placa' : 'placas'}` : `${fmt(n)} kg`)

/**
 * Dupla progressão por exercício, olhando o último treino fora da semana leve
 * (seção 7, adaptada ao "Como foi?"):
 * - todas as séries no topo da faixa e não foi "Pesado" → sobe o peso e volta ao mínimo;
 * - chegou ao topo mas achou pesado → repete o peso;
 * - dentro da faixa → mesmo peso, +1 repetição;
 * - abaixo do mínimo → mantém; se repetir no treino seguinte, baixa ~10%.
 * null quando ainda não há histórico (primeira vez) ou é aeróbico.
 */
export function proximaCarga(p: {
  rep_min: number
  rep_max: number
  series_alvo: number
  regiao: Regiao
  equipamento: string
  /** Prancha e parecidos: conta segundos e avança de 5 em 5. */
  segundos?: boolean
  historico: readonly TreinoDoExercicio[]
}): SugestaoProgressao | null {
  const nome = p.segundos ? 'segundos' : 'repetições'
  const normais = p.historico.filter((t) => !t.leve && t.series.length > 0)
  const ult = normais.at(-1)
  if (!ult) return null
  const tipo = ult.series.at(-1)!.tipo_carga
  if (tipo === 'tempo') return null
  // A série com variação não decide o peso: sai da conta e do número de séries esperado.
  const series = seriesNormais(ult.series.filter((s) => s.tipo_carga === tipo))
  const seriesAlvo = Math.max(1, p.series_alvo - (ult.series.length - seriesNormais(ult.series).length))
  const comPeso = tipo === 'kg' || tipo === 'placas'
  const pesoDe = (s: SerieBase) => (tipo === 'kg' ? (s.carga ?? 0) : (s.placas ?? 0))
  const peso = comPeso ? Math.max(...series.map(pesoDe)) : 0
  const trabalho = comPeso ? series.filter((s) => pesoDe(s) === peso) : series
  const reps = trabalho.map((s) => s.reps ?? 0)
  const noTopo = trabalho.length >= seriesAlvo && reps.every((r) => r >= p.rep_max)
  const abaixo = reps.some((r) => r < p.rep_min)
  const base = { tipo_carga: tipo, carga: tipo === 'kg' ? peso : null, placas: tipo === 'placas' ? peso : null }
  const com = (novo: number) => ({ carga: tipo === 'kg' ? novo : null, placas: tipo === 'placas' ? novo : null })

  if (noTopo && ult.esforco !== 'pesado') {
    if (!comPeso) {
      return {
        ...base,
        acao: 'dificultar',
        reps: p.rep_max,
        titulo: 'Hoje: deixe mais difícil',
        motivo: p.segundos
          ? `Você segurou ${p.rep_max} segundos em todas as séries. Acrescente uma série ou fique mais tempo.`
          : `Você fez ${p.rep_max} repetições em todas as séries. Faça o movimento mais devagar ou acrescente uma série.`,
      }
    }
    const inc = incremento(tipo, peso, p.regiao, p.equipamento)
    const menor = Math.min(...reps)
    const feitas = reps.every((r) => r === menor) ? `${menor}` : `pelo menos ${menor}`
    return {
      ...base,
      ...com(peso + inc),
      acao: 'subir',
      reps: p.rep_min,
      titulo: `Hoje: ${unidade(tipo, peso + inc)} (+${unidade(tipo, inc)})`,
      motivo: `Da última vez você fez ${feitas} ${nome} com ${unidade(tipo, peso)} em todas as séries, ${menor > p.rep_max ? 'acima do' : 'o'} máximo da faixa de ${p.rep_min} a ${p.rep_max}. Suba o peso e comece pelas ${p.rep_min}.`,
    }
  }
  if (noTopo) {
    return {
      ...base,
      acao: 'manter',
      reps: p.rep_max,
      titulo: comPeso ? `Hoje: mantenha ${unidade(tipo, peso)}` : 'Hoje: repita',
      motivo: `Você chegou a ${p.rep_max} ${nome}, mas achou pesado. Repita ${comPeso ? 'o mesmo peso ' : ''}mais uma vez antes de subir.`,
    }
  }
  if (abaixo) {
    const anterior = normais.at(-2)
    const anteriorAbaixo =
      !!anterior &&
      seriesNormais(anterior.series)
        .filter((s) => s.tipo_carga === tipo && (!comPeso || pesoDe(s) === peso))
        .some((s) => (s.reps ?? 0) < p.rep_min)
    if (anteriorAbaixo && comPeso) {
      const passo = tipo === 'placas' || peso >= 10 ? 1 : 0.5
      const novo = Math.max(passo, Math.min(peso - passo, Math.round((peso * 0.9) / passo) * passo))
      return {
        ...base,
        ...com(novo),
        acao: 'reduzir',
        reps: p.rep_min,
        titulo: `Hoje: ${unidade(tipo, novo)} (um pouco menos)`,
        motivo: `Duas vezes seguidas ficou abaixo de ${p.rep_min} repetições com esse peso. Baixe um pouco para fazer o movimento bem e voltar a evoluir.`,
      }
    }
    return {
      ...base,
      acao: 'manter',
      reps: p.rep_min,
      titulo: comPeso ? `Hoje: mantenha ${unidade(tipo, peso)}` : 'Hoje: repita',
      motivo: comPeso
        ? `Da última vez ficou abaixo de ${p.rep_min} ${nome}. Mantenha e tente chegar a ${p.rep_min} em todas as séries.`
        : `Da última vez ficou abaixo de ${p.rep_min} ${nome}. Tente chegar a ${p.rep_min} em todas as séries.`,
    }
  }
  const alvo = Math.min(p.rep_max, Math.min(...reps) + (p.segundos ? 5 : 1))
  return {
    ...base,
    acao: 'mais_reps',
    reps: alvo,
    titulo: comPeso ? `Hoje: ${unidade(tipo, peso)}, tente ${alvo} ${nome}` : `Hoje: tente ${alvo} ${nome}`,
    motivo: `Você está dentro da faixa de ${p.rep_min} a ${p.rep_max}. ${
      p.segundos
        ? 'Segure 5 segundos a mais em cada série.'
        : comPeso
          ? `Faça uma repetição a mais em cada série; ao chegar a ${p.rep_max} em todas, o peso sobe.`
          : 'Faça uma repetição a mais em cada série.'
    }`,
  }
}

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
  /** Sugestão da dupla progressão para hoje: vale para todas as séries (fora da semana leve). */
  progressao?: SugestaoProgressao | null
}): Sugestao {
  const anterior = seriesNormais(p.feitasHoje).at(-1)
  if (anterior) {
    return { carga: anterior.carga, placas: anterior.placas, reps: anterior.reps ?? p.repMin, minutos: anterior.minutos ?? p.minutosAlvo }
  }
  if (p.progressao && !p.semanaLeve) {
    return { carga: p.progressao.carga, placas: p.progressao.placas, reps: p.progressao.reps, minutos: p.minutosAlvo }
  }
  const ultimas = seriesNormais(p.ultimaVez)
  const base = ultimas.find((s) => s.serie_num === p.serieNum) ?? ultimas.at(-1)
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
