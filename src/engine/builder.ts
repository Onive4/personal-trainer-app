/**
 * Montagem do mesociclo — seções 6 e 7 da especificação. Função pura:
 * entra anamnese + academia + catálogo, sai a proposta do bloco com o motivo
 * de cada escolha. Mesma entrada → mesma saída.
 */
import type { Conhecimento, Constraint, Foco, Nivel, Objetivo } from './anamnese'
import { conflitos, disponivelNa, faixaDe, nivelCompativel, type Exercicio } from './catalogo'
import { regiaoDe } from './progression'
import { distribuirTecnicas, type Tecnica, type TecnicaUsada } from './tecnicas'
import {
  FAIXA_VOLUME,
  GRUPOS,
  GRUPOS_DO_FOCO,
  grupoDe,
  metasDeVolume,
  seriesPorSessao,
  AEROBICO_MINIMO,
  MINUTOS_AQUECIMENTO,
  MINUTOS_POR_SERIE,
  volumeSemanal,
  type Grupo,
  type MetaGrupo,
} from './volume'

/**
 * Sobe quando a montagem muda de um jeito que a pessoa deveria ver: uma proposta guardada
 * no aparelho com versão menor é refeita ao abrir. 2 = foco e familiaridade dos exercícios;
 * 3 = dias por músculos que trabalham juntos e variações de série.
 */
export const VERSAO_MOTOR = 3

export type TipoSlot = 'composto' | 'acessorio'

interface Molde {
  padrao: string | null // null = qualquer padrão, desde que seja do músculo
  musculo?: string
  tipo: TipoSlot
}
const C = (padrao: string, musculo?: string): Molde => ({ padrao, musculo, tipo: 'composto' })
const A = (padrao: string | null, musculo: string): Molde => ({ padrao, musculo, tipo: 'acessorio' })

interface Dia {
  nome: string
  moldes: Molde[]
}

/**
 * Cada dia junta músculos que trabalham nos mesmos movimentos: o tríceps ajuda em todo
 * supino, o bíceps em toda remada e puxada. Assim ele é treinado junto e descansa junto.
 * Corpo inteiro só com 2 dias por semana; "Parte de cima" misturada, só no foco em pernas
 * com 3 dias, em que sobra um dia para ela.
 */
const DIA: Record<string, Dia> = {
  fbA: {
    nome: 'Corpo inteiro A',
    moldes: [C('agachamento'), C('empurrar_horizontal'), C('puxar_vertical'), C('dobradica_quadril'), A('isolamento', 'ombros'), A('isolamento', 'biceps'), A('anti_extensao', 'abdomen')],
  },
  fbB: {
    nome: 'Corpo inteiro B',
    moldes: [C('dobradica_quadril'), C('empurrar_vertical'), C('puxar_horizontal'), C('unilateral_perna'), A('isolamento', 'triceps'), A('isolamento', 'panturrilha'), A(null, 'abdomen')],
  },
  peitoTriceps: {
    nome: 'Peito e tríceps',
    moldes: [C('empurrar_horizontal', 'peito'), C('empurrar_horizontal', 'peito'), A('isolamento', 'peito'), A('isolamento', 'triceps'), A('isolamento', 'triceps')],
  },
  empurrar: {
    nome: 'Peito, ombros e tríceps',
    moldes: [C('empurrar_horizontal', 'peito'), C('empurrar_vertical'), C('empurrar_horizontal', 'peito'), A('isolamento', 'ombros'), A('isolamento', 'triceps')],
  },
  ombrosPeito: {
    nome: 'Ombros, peito e tríceps',
    moldes: [C('empurrar_vertical'), C('empurrar_horizontal', 'peito'), A('isolamento', 'ombros'), A('isolamento', 'peito'), A('isolamento', 'triceps')],
  },
  costasBiceps: {
    nome: 'Costas e bíceps',
    moldes: [C('puxar_vertical'), C('puxar_horizontal'), C('puxar_horizontal'), A('isolamento', 'biceps'), A('isolamento', 'biceps')],
  },
  costasBicepsB: {
    nome: 'Costas e bíceps',
    moldes: [C('puxar_horizontal'), C('puxar_vertical'), A('isolamento', 'biceps'), A('isolamento', 'biceps'), A(null, 'abdomen')],
  },
  costasOmbros: {
    nome: 'Costas e ombros',
    moldes: [C('puxar_vertical'), C('puxar_horizontal'), C('empurrar_vertical'), A('isolamento', 'ombros'), A(null, 'abdomen')],
  },
  pernas: {
    nome: 'Pernas completas',
    moldes: [C('agachamento'), C('dobradica_quadril'), C('unilateral_perna'), A('isolamento', 'quadriceps'), A('isolamento', 'posterior_de_coxa'), A('isolamento', 'panturrilha'), A('anti_extensao', 'abdomen')],
  },
  quadGluteos: {
    nome: 'Quadríceps e glúteos',
    moldes: [C('agachamento'), C('unilateral_perna'), C('dobradica_quadril', 'gluteos'), A('isolamento', 'quadriceps'), A('isolamento', 'panturrilha'), A('anti_extensao', 'abdomen')],
  },
  posteriorGluteos: {
    nome: 'Posterior de coxa e glúteos',
    moldes: [C('dobradica_quadril', 'posterior_de_coxa'), C('agachamento'), A('isolamento', 'posterior_de_coxa'), A('isolamento', 'gluteos'), A('isolamento', 'abdutores'), A('isolamento', 'panturrilha')],
  },
}

/**
 * Dias do foco em pernas e glúteos: glúteo com exercício próprio (elevação de quadril,
 * abdutora, glúteo na polia) e não só como coadjuvante do agachamento.
 */
const DIA_INFERIOR: Record<string, Dia> = {
  fbGA: {
    nome: 'Corpo inteiro A',
    moldes: [C('agachamento'), C('puxar_vertical'), C('empurrar_horizontal'), A('isolamento', 'gluteos'), A('isolamento', 'abdutores'), A('anti_extensao', 'abdomen')],
  },
  fbGB: {
    nome: 'Corpo inteiro B',
    moldes: [C('dobradica_quadril', 'posterior_de_coxa'), C('unilateral_perna'), C('puxar_horizontal'), C('empurrar_vertical'), A('isolamento', 'gluteos'), A('isolamento', 'quadriceps'), A(null, 'abdomen')],
  },
  infQ: {
    nome: 'Pernas: quadríceps e glúteos',
    moldes: [C('agachamento'), C('unilateral_perna'), C('dobradica_quadril', 'gluteos'), A('isolamento', 'quadriceps'), A('isolamento', 'abdutores'), A('isolamento', 'panturrilha'), A('anti_extensao', 'abdomen')],
  },
  infG: {
    nome: 'Glúteos e posterior de coxa',
    moldes: [C('dobradica_quadril', 'gluteos'), C('dobradica_quadril', 'posterior_de_coxa'), C('agachamento'), A('isolamento', 'gluteos'), A('isolamento', 'posterior_de_coxa'), A('isolamento', 'abdutores'), A(null, 'abdomen')],
  },
  infC: {
    nome: 'Pernas e glúteos',
    moldes: [C('agachamento'), C('unilateral_perna'), A('isolamento', 'gluteos'), A('isolamento', 'quadriceps'), A('isolamento', 'posterior_de_coxa'), A('isolamento', 'panturrilha')],
  },
  supU: {
    nome: 'Parte de cima',
    moldes: [C('puxar_vertical'), C('empurrar_horizontal'), C('puxar_horizontal'), C('empurrar_vertical'), A('isolamento', 'ombros'), A('isolamento', 'biceps')],
  },
}
Object.assign(DIA, DIA_INFERIOR)

type Divisao = Record<number, { nome: string; dias: string[] }>

/**
 * Divisão por dias disponíveis e foco (tabela 6.2). Dois dias seguidos nunca pedem os mesmos
 * músculos, e o músculo do foco aparece em dois dias sempre que cabe.
 */
const DIVISAO: Record<Foco, Divisao> = {
  equilibrado: {
    2: { nome: 'Corpo inteiro, 2 treinos alternados', dias: ['fbA', 'fbB'] },
    3: { nome: 'Três treinos: empurrar, pernas e puxar', dias: ['empurrar', 'pernas', 'costasBiceps'] },
    4: { nome: 'Dois treinos de pernas, um de costas e um de peito', dias: ['quadGluteos', 'costasBiceps', 'posteriorGluteos', 'empurrar'] },
    5: { nome: 'Dois treinos de pernas e três de parte de cima, cada um com seus músculos', dias: ['quadGluteos', 'costasBiceps', 'peitoTriceps', 'posteriorGluteos', 'costasOmbros'] },
    6: { nome: 'Peito, costas e pernas, duas vezes', dias: ['peitoTriceps', 'costasBiceps', 'quadGluteos', 'ombrosPeito', 'costasBicepsB', 'posteriorGluteos'] },
  },
  inferior: {
    2: { nome: 'Corpo inteiro com mais pernas e glúteos, 2 treinos alternados', dias: ['fbGA', 'fbGB'] },
    3: { nome: 'Dois treinos de pernas e glúteos e um de parte de cima', dias: ['infQ', 'supU', 'infG'] },
    4: { nome: 'Dois treinos de pernas e glúteos, um de costas e um de peito', dias: ['infQ', 'costasBiceps', 'infG', 'empurrar'] },
    5: { nome: 'Três treinos de pernas e glúteos, um de costas e um de peito', dias: ['infQ', 'costasBiceps', 'infG', 'empurrar', 'infC'] },
    6: { nome: 'Três treinos de pernas e glúteos e três de parte de cima', dias: ['infQ', 'costasBiceps', 'infG', 'empurrar', 'infC', 'costasOmbros'] },
  },
  superior: {
    2: { nome: 'Corpo inteiro, 2 treinos alternados', dias: ['fbA', 'fbB'] },
    3: { nome: 'Três treinos: empurrar, pernas e puxar', dias: ['empurrar', 'pernas', 'costasBiceps'] },
    4: { nome: 'Três treinos de parte de cima, cada um com seus músculos, e um de pernas', dias: ['peitoTriceps', 'costasBiceps', 'pernas', 'ombrosPeito'] },
    5: { nome: 'Peito e costas duas vezes e um treino de pernas', dias: ['peitoTriceps', 'costasBiceps', 'pernas', 'ombrosPeito', 'costasBicepsB'] },
    6: { nome: 'Peito, costas e pernas, duas vezes', dias: ['peitoTriceps', 'costasBiceps', 'quadGluteos', 'ombrosPeito', 'costasBicepsB', 'posteriorGluteos'] },
  },
}

/** Músculos de perna que a pessoa escolheu, com o acessório de cada um. */
const COMPLEMENTO_PERNA = ['quadriceps', 'gluteos', 'posterior_de_coxa'] as const

/** Nomes repetidos na semana ganham A e B. */
function nomesDosDias(nomes: string[]): string[] {
  const vistos = new Map<string, number>()
  return nomes.map((n) => {
    if (nomes.filter((x) => x === n).length < 2) return n
    const k = vistos.get(n) ?? 0
    vistos.set(n, k + 1)
    return `${n} ${'ABC'[k]}`
  })
}

/** Faixas de repetição e RIR por objetivo (tabela 6.3). RIR desce do primeiro ao segundo valor. */
const PRESCRICAO: Record<Objetivo, { composto: [number, number]; acessorio: [number, number]; rir: [number, number] }> = {
  forca: { composto: [3, 6], acessorio: [6, 10], rir: [2, 1] },
  hipertrofia: { composto: [5, 8], acessorio: [8, 15], rir: [3, 1] },
  emagrecimento: { composto: [6, 10], acessorio: [10, 15], rir: [3, 2] },
  condicionamento: { composto: [8, 15], acessorio: [10, 15], rir: [4, 2] },
  saude: { composto: [8, 15], acessorio: [10, 15], rir: [4, 2] },
}

/** Semanas de acúmulo por nível (seção 7: 4 a 6), mais 1 de descarga. */
const SEMANAS_ACUMULO: Record<Nivel, number> = { iniciante: 4, intermediario: 5, avancado: 6 }

export const PADROES_OBRIGATORIOS = [
  'agachamento',
  'dobradica_quadril',
  'empurrar_horizontal',
  'empurrar_vertical',
  'puxar_horizontal',
  'puxar_vertical',
  'unilateral_perna',
  'anti_extensao',
] as const

/** Acessório para em 4: cinco séries do mesmo isolador cansam sem somar resultado. */
const MAX_SERIES = { composto: 5, acessorio: 4 }
const MIN_SERIES = { composto: 2, acessorio: 2 }
const BASE_SERIES = { composto: 3, acessorio: 2 }

const ESTAVEL = /^(maquina_|cadeira_|mesa_|leg_press|smith|polia_|crossover)/
/** Peso livre com carga: barra, halteres e anilha. Barra fixa e paralelas não entram. */
const LIVRE = /^(barra_(livre|rack|banco|w)|halteres|trap_bar|anilha|banco_)/
/** Exercícios com o peso do corpo. Na academia, só no abdômen ou quando não houver opção com carga. */
const SEM_CARGA = /^(peso_corporal|barra_fixa$|barra_fixa_elastico|paralelas|barra_baixa|fitas_suspensao|elastico|banco$)/

/**
 * Pontos pela familiaridade do exercício, por conhecimento declarado. Quem conhece pouco
 * recebe o que vê em qualquer academia; quem conhece bem também recebe os comuns.
 * Específico só entra se não houver alternativa.
 */
const PONTOS_FAMILIARIDADE: Record<Conhecimento, Record<Exercicio['familiaridade'], number>> = {
  nenhum: { basico: 8, comum: -4, especifico: -20 },
  alguns: { basico: 6, comum: 0, especifico: -20 },
  bem: { basico: 3, comum: 2, especifico: -20 },
}
/** Bônus por exercício ainda não usado na semana (variedade). Quem não conhece prefere repetir. */
const PONTOS_VARIEDADE: Record<Conhecimento, number> = { nenhum: 0, alguns: 5, bem: 10 }

export interface EntradaPrograma {
  nivel: Nivel
  objetivo: Objetivo
  dias_semana: number
  minutos_sessao: number
  musculos_prioritarios: string[]
  /** Onde a pessoa quer mais resultado. Sem informar: equilibrado. */
  foco?: Foco
  /** "Você conhece os exercícios e aparelhos da academia?" */
  conhecimento: Conhecimento
  constraints: Constraint[]
  equipamentos: string[]
  catalogo: readonly Exercicio[]
  /** Exercícios do bloco anterior: o motor prefere variar. */
  anteriores?: readonly string[]
  /** Exercícios que pararam de evoluir na fase anterior: o motor evita repetir. */
  travados?: readonly string[]
  /** Exercícios que a pessoa já fez: preferidos quando o plano muda no meio do caminho, para aproveitar o histórico de peso. */
  feitos?: readonly string[]
  /** Exercícios em que a força subiu na fase anterior: os principais continuam, para o peso seguir subindo. */
  evoluindo?: readonly string[]
  /** Variações de série do plano anterior: o novo alterna. */
  tecnicasAnteriores?: readonly TecnicaUsada[]
  /** Sinal de alerta no questionário (mesmo liberado): só as variações de série mais leves. */
  cautela?: boolean
  /** 0 = melhor proposta; cada "outra proposta" soma 1. */
  variante?: number
}

export interface SlotProposto {
  dia: number
  ordem: number
  exercise_id: string
  padrao_movimento: string
  tipo: TipoSlot | 'aerobico'
  /** Só no aeróbico: duração em minutos. */
  minutos?: number
  series_alvo: number
  rep_min: number
  rep_max: number
  /** Variação da última série (tecnicas.ts). Ausente = série normal. */
  tecnica?: Tecnica | null
  motivo: string
}

export interface DiaProposto {
  dia: number
  nome: string
  slots: SlotProposto[]
  /** Aquecimento + séries + aeróbico. */
  minutos_estimados: number
}

export interface VolumeGrupo extends MetaGrupo {
  planejado: number
}

export interface PropostaMesociclo {
  divisao: string
  dias: DiaProposto[]
  semanas_acumulo: number
  semanas: number // acúmulo + descarga
  rir_semana: number[] // uma entrada por semana, a última é a descarga
  volume: VolumeGrupo[]
  series_por_sessao: number
  enfase: string[]
  /** Só o que pede ação de quem treina. */
  avisos: string[]
  /** "Por que esse treino?", em português comum. */
  explicacao: string[]
  aerobico_semana_min: number
  validacao: { padroes_faltando: string[]; series_puxar: number; series_empurrar: number }
}

/** RIR semana a semana: rampa do valor alto ao baixo, depois descarga. */
export function rampaRir(objetivo: Objetivo, semanasAcumulo: number): number[] {
  const [alto, baixo] = PRESCRICAO[objetivo].rir
  const semanas = Array.from({ length: semanasAcumulo }, (_, i) =>
    Math.round(alto - ((alto - baixo) * i) / Math.max(1, semanasAcumulo - 1)),
  )
  return [...semanas, Math.max(4, alto + 1)]
}

interface SlotInterno extends Omit<SlotProposto, 'tipo'> {
  tipo: TipoSlot
  exercicio: Exercicio
  grupo: Grupo | null
}

function escolher(
  molde: Molde,
  elegiveis: readonly Exercicio[],
  e: EntradaPrograma,
  usadosNaSemana: Set<string>,
  usadosNoDia: ReadonlySet<string> = new Set(),
): { exercicio: Exercicio; motivo: string } | null {
  const candidatos = elegiveis.filter(
    (x) => (molde.padrao === null || x.padrao_movimento === molde.padrao) && (!molde.musculo || x.musculo_primario === molde.musculo),
  )
  if (candidatos.length === 0) return null

  const k = e.conhecimento
  const anteriores = new Set(e.anteriores ?? [])
  const travados = new Set(e.travados ?? [])
  const feitos = new Set(e.feitos ?? [])
  // Trocar tudo a cada fase zera a sequência de pesos. O exercício principal que está dando certo
  // fica; a novidade vem dos menores e do que travou.
  const evoluindo = new Set(molde.tipo === 'composto' ? (e.evoluindo ?? []) : [])
  // "Outra opção" quer ver coisas diferentes: já ter feito pesa menos.
  const pontosFeito = e.variante ? 1 : 4
  // Quem ainda não conhece os aparelhos: exercícios básicos, máquinas e cabos, e repetir o mesmo
  // exercício na semana (aprende mais rápido). Quem conhece bem: peso livre e variedade.
  // Na academia, peso do corpo perde para halteres e máquinas (exceto no abdômen).
  const pontuar = (x: Exercicio) =>
    // O mesmo exercício duas vezes no mesmo treino só se não houver outro.
    (usadosNoDia.has(x.slug) ? -50 : 0) +
    (usadosNaSemana.has(x.slug) ? (k === 'nenhum' ? 2 : 0) : PONTOS_VARIEDADE[k]) +
    PONTOS_FAMILIARIDADE[k][x.familiaridade] +
    ((molde.tipo === 'composto') === (x.mecanica === 'composto') ? 3 : 0) +
    (k === 'bem' ? (LIVRE.test(x.equipamento) ? 1 : 0) : ESTAVEL.test(x.equipamento) ? (k === 'nenhum' ? 4 : 1) : 0) +
    (SEM_CARGA.test(x.equipamento) && x.musculo_primario !== 'abdomen' ? -5 : 0) +
    (anteriores.size > 0 && !anteriores.has(x.slug) && k !== 'nenhum' ? 1 : 0) +
    (feitos.has(x.slug) || evoluindo.has(x.slug) ? pontosFeito : 0) +
    (travados.has(x.slug) ? -6 : 0)

  const ordenados = candidatos
    .map((x) => ({ x, p: pontuar(x) }))
    // Empate: no composto, o movimento que envolve mais músculos; no acessório, o mais isolado.
    .sort(
      (a, b) =>
        b.p - a.p ||
        (molde.tipo === 'composto' ? 1 : -1) * (b.x.musculos_secundarios.length - a.x.musculos_secundarios.length) ||
        a.x.slug.localeCompare(b.x.slug),
    )
  // "Outra proposta" alterna entre os melhores (até 1 ponto abaixo do primeiro).
  const melhores = ordenados.filter((o) => o.p >= ordenados[0]!.p - 1).slice(0, 4)
  const { x } = melhores[(e.variante ?? 0) % melhores.length]!

  const partes = [
    k === 'bem' && LIVRE.test(x.equipamento)
      ? 'peso livre, porque você já conhece os exercícios'
      : ESTAVEL.test(x.equipamento)
        ? 'aparelho que guia o movimento, mais fácil de aprender'
        : x.familiaridade === 'basico'
          ? 'exercício clássico, presente em qualquer academia'
          : 'melhor opção da sua academia para este movimento',
  ]
  if (travados.size > 0 && !travados.has(x.slug) && candidatos.some((c) => travados.has(c.slug)))
    partes.push('no lugar de um exercício que parou de evoluir')
  else if (anteriores.size > 0 && !anteriores.has(x.slug) && k !== 'nenhum') partes.push('diferente da fase anterior')
  if (evoluindo.has(x.slug)) partes.push('continua da fase anterior, porque você está evoluindo nele')
  if (feitos.has(x.slug)) partes.push('você já fez, então o app lembra o seu peso')
  if (usadosNaSemana.has(x.slug)) partes.push(k === 'nenhum' ? 'repetido na semana para você pegar o jeito' : 'repetido na semana por falta de outra opção')
  return { exercicio: x, motivo: partes.join('; ') }
}

/**
 * Moldes e nome de cada dia. Com foco na parte de cima e um só dia de pernas, o músculo de perna
 * que a pessoa escolheu ganha um exercício no segundo dia de costas, longe do dia de pernas.
 */
function diasDaSemana(foco: Foco, chaves: readonly string[], prioritarios: readonly string[]): { moldes: Molde[][]; nomes: string[] } {
  const extra = prioritarios.map((p) => COMPLEMENTO_PERNA.find((m) => m === p)).find(Boolean)
  const alvo = foco === 'superior' && extra && chaves.includes('pernas') ? chaves.indexOf('costasBicepsB') : -1
  const nomes = nomesDosDias(chaves.map((c) => DIA[c]!.nome))
  return {
    moldes: chaves.map((c, d) => {
      const base = DIA[c]!.moldes
      return d === alvo ? [...base.slice(0, -1), A('isolamento', extra!), ...base.slice(-1)] : base
    }),
    nomes: nomes.map((n, d) => (d === alvo ? `${n} + ${NOME_GRUPO[extra!]}` : n)),
  }
}

export function montarMesociclo(e: EntradaPrograma): PropostaMesociclo {
  const foco: Foco = e.foco ?? 'equilibrado'
  const divisao = DIVISAO[foco][Math.min(6, Math.max(2, e.dias_semana))]!
  const prescricao = PRESCRICAO[e.objetivo]
  // Emagrecimento, saúde e condicionamento reservam mais aeróbico: a parte dos 150 min/semana
  // da OMS que cabe em até 30% do treino (a musculação preserva a massa magra e vem primeiro).
  // Os outros objetivos reservam o mínimo (10 min).
  const focoAerobico = ['emagrecimento', 'saude', 'condicionamento'].includes(e.objetivo)
  const reservaAerobico = focoAerobico
    ? Math.max(AEROBICO_MINIMO, Math.min(Math.floor(150 / e.dias_semana / 5) * 5, Math.floor((e.minutos_sessao * 0.3) / 5) * 5))
    : AEROBICO_MINIMO
  const orcamento = seriesPorSessao(e.minutos_sessao, reservaAerobico)
  const nivelEscolha: Nivel = e.conhecimento === 'nenhum' ? 'iniciante' : e.nivel
  const metas = metasDeVolume(e.nivel, e.musculos_prioritarios, foco)
  const metaDe = new Map(metas.map((m) => [m.grupo, m]))
  const avisos: string[] = []

  // Filtro eliminatório (6.5): equipamento → contraindicação → nível.
  const possiveis = e.catalogo.filter(
    (x) =>
      disponivelNa(x, e.equipamentos) &&
      conflitos(x, e.constraints).length === 0 &&
      nivelCompativel(x.nivel, nivelEscolha),
  )
  const elegiveis = possiveis.filter((x) => x.padrao_movimento !== 'aerobico')
  const aerobicos = possiveis.filter((x) => x.padrao_movimento === 'aerobico')

  // 1. Escolhe um exercício para cada molde.
  const usados = new Set<string>()
  const noDia: Set<string>[] = []
  const padroesSemOpcao = new Set<string>()
  const { moldes, nomes } = diasDaSemana(foco, divisao.dias, e.musculos_prioritarios)
  const dias: SlotInterno[][] = moldes.map((doDia, d) =>
    doDia.flatMap((molde, i): SlotInterno[] => {
      const r = escolher(molde, elegiveis, e, usados, noDia[d] ??= new Set())
      if (!r) {
        padroesSemOpcao.add(molde.musculo && molde.tipo === 'acessorio' ? `${molde.musculo}` : molde.padrao!)
        return []
      }
      usados.add(r.exercicio.slug)
      noDia[d]!.add(r.exercicio.slug)
      const [rep_min, rep_max] = faixaDe(r.exercicio.slug, ...prescricao[molde.tipo])
      return [
        {
          dia: d + 1,
          ordem: i + 1,
          exercise_id: r.exercicio.slug,
          padrao_movimento: r.exercicio.padrao_movimento,
          tipo: molde.tipo,
          series_alvo: BASE_SERIES[molde.tipo],
          rep_min,
          rep_max,
          motivo: r.motivo,
          exercicio: r.exercicio,
          grupo: grupoDe(r.exercicio.musculo_primario),
        },
      ]
    }),
  )

  const todos = () => dias.flat()
  const volume = () => volumeSemanal(todos().map((s) => ({ exercicio: s.exercicio, series: s.series_alvo })))
  const seriesDia = (d: SlotInterno[]) => d.reduce((s, x) => s + x.series_alvo, 0)
  /** Tirar este slot deixaria um padrão obrigatório sem nenhum exercício na semana? */
  const unicoDoPadrao = (slot: SlotInterno) =>
    (PADROES_OBRIGATORIOS as readonly string[]).includes(slot.padrao_movimento) &&
    todos().filter((x) => x.padrao_movimento === slot.padrao_movimento).length === 1
  /** Quantos exercícios do mesmo músculo e movimento a semana tem. */
  const repeticoesNaSemana = (slot: SlotInterno) =>
    todos().filter((x) => x.exercicio.musculo_primario === slot.exercicio.musculo_primario && x.padrao_movimento === slot.padrao_movimento).length
  /** Algum grupo que subiu com a mudança passou do teto? */
  const passouDoTeto = (antes: Record<Grupo, number>, depois: Record<Grupo, number>) =>
    GRUPOS.some((g) => depois[g] > antes[g] && depois[g] > metaDe.get(g)!.max)

  // 2. Prioritário sem exercício próprio na semana ganha um acessório num dia da mesma metade do
  // corpo (glúteo não entra no dia de peito); entre eles, no que tiver mais folga.
  for (const meta of metas.filter((m) => m.prioritario)) {
    if (todos().some((s) => s.grupo === meta.grupo)) continue
    const musculos = meta.grupo === 'costas' ? ['dorsais', 'dorsal_medio'] : [meta.grupo]
    const daRegiao = (d: SlotInterno[]) => Number(d.some((s) => regiaoDe(s.exercicio.musculo_primario) === regiaoDe(musculos[0]!) && s.grupo !== 'abdomen'))
    const dia = [...dias].sort((a, b) => daRegiao(b) - daRegiao(a) || seriesDia(a) - seriesDia(b))[0]!
    for (const musculo of musculos) {
      const r = escolher(A(null, musculo), elegiveis, e, usados, new Set(dia.map((x) => x.exercise_id)))
      if (!r) continue
      usados.add(r.exercicio.slug)
      const [rep_min, rep_max] = prescricao.acessorio
      dia.push({
        dia: dia[0]?.dia ?? 1,
        ordem: dia.length + 1,
        exercise_id: r.exercicio.slug,
        padrao_movimento: r.exercicio.padrao_movimento,
        tipo: 'acessorio',
        series_alvo: BASE_SERIES.acessorio,
        rep_min,
        rep_max,
        motivo: `${r.motivo}; músculo prioritário`,
        exercicio: r.exercicio,
        grupo: meta.grupo,
      })
      break
    }
  }

  // 3. Cabe no tempo: corta séries de onde mais sobra volume; se preciso, tira acessório não prioritário.
  for (const dia of dias) {
    while (seriesDia(dia) > orcamento) {
      const v = volume()
      const sobra = (s: SlotInterno) => (s.grupo ? v[s.grupo] - metaDe.get(s.grupo)!.alvo : 99)
      const redutivel = dia
        .filter((s) => s.series_alvo > MIN_SERIES[s.tipo])
        .sort((a, b) => sobra(b) - sobra(a))[0]
      if (redutivel) {
        redutivel.series_alvo--
        continue
      }
      const removivel = dia
        .filter((s) => s.tipo === 'acessorio' && !(s.grupo && metaDe.get(s.grupo)!.prioritario) && !unicoDoPadrao(s))
        .sort((a, b) => sobra(b) - sobra(a))[0]
      if (!removivel) break
      dia.splice(dia.indexOf(removivel), 1)
    }
  }

  const contar = (prefixo: string) =>
    todos()
      .filter((s) => s.padrao_movimento.startsWith(prefixo))
      .reduce((t, s) => t + s.series_alvo, 0)
  /** Tirar uma série deste slot quebraria puxar ≥ empurrar? */
  const seguraPuxada = (s: SlotInterno) =>
    s.padrao_movimento.startsWith('puxar') && contar('puxar') - 1 < contar('empurrar')

  // 3b. Teto da faixa (6.1): nunca ultrapassado na montagem inicial.
  const respeitarTeto = () => {
    // Grupo acima do teto que não tem o que cortar agora (ex.: tirar puxada quebraria
    // puxar ≥ empurrar). Volta a ser tentado depois de qualquer outro corte.
    const semSaida = new Set<Grupo>()
    for (let guarda = 0; guarda < 400; guarda++) {
      const v = volume()
      const acima = metas
        .filter((m) => v[m.grupo] > m.max && !semSaida.has(m.grupo))
        .sort((a, b) => v[b.grupo] - b.max - (v[a.grupo] - a.max))[0]
      if (!acima) return
      // Primeiro quem tem o grupo como principal; se não der, quem contribui como secundário.
      const contribui = todos()
        .filter((s) => s.exercicio.musculo_primario && (s.grupo === acima.grupo || s.exercicio.musculos_secundarios.some((m) => grupoDe(m) === acima.grupo)))
        .filter((s) => s.series_alvo > MIN_SERIES[s.tipo] && !seguraPuxada(s))
        .sort(
          (a, b) =>
            Number(b.grupo === acima.grupo) - Number(a.grupo === acima.grupo) ||
            Number(a.tipo === 'composto') - Number(b.tipo === 'composto') ||
            b.series_alvo - a.series_alvo,
        )
      const reduzir = contribui.find((s) => !(s.grupo && s.grupo !== acima.grupo && metaDe.get(s.grupo)!.prioritario))
      if (reduzir) {
        reduzir.series_alvo--
        semSaida.clear()
        continue
      }
      // Muitos dias para pouco volume (ex.: iniciante em 6 dias): sai um exercício inteiro.
      // Nunca o único de um padrão obrigatório nem o de um músculo prioritário.
      const tirar = todos()
        .filter(
          (s) =>
            (s.grupo === acima.grupo || s.exercicio.musculos_secundarios.some((m) => grupoDe(m) === acima.grupo)) &&
            !(s.grupo && s.grupo !== acima.grupo && metaDe.get(s.grupo)!.prioritario) &&
            !unicoDoPadrao(s),
        )
        .sort(
          (a, b) =>
            Number(b.grupo === acima.grupo) - Number(a.grupo === acima.grupo) ||
            // Sai primeiro o tipo de exercício mais repetido na semana (a 3ª abdutora antes da
            // única elevação de quadril), e do dia mais cheio.
            repeticoesNaSemana(b) - repeticoesNaSemana(a) ||
            Number(a.tipo === 'composto') - Number(b.tipo === 'composto') ||
            seriesDia(dias[b.dia - 1]!) - seriesDia(dias[a.dia - 1]!),
        )
        .find((s) => !(s.padrao_movimento.startsWith('puxar') && contar('puxar') - s.series_alvo < contar('empurrar')))
      if (!tirar) {
        semSaida.add(acima.grupo)
        continue
      }
      const dia = dias.find((d) => d.includes(tirar))!
      dia.splice(dia.indexOf(tirar), 1)
      semSaida.clear()
    }
  }

  // 4. Completa o volume até a meta: o grupo com maior falta ganha uma série onde houver tempo.
  const completarVolume = () => {
    const bloqueados = new Set<SlotInterno>()
    for (let guarda = 0; guarda < 400; guarda++) {
      const v = volume()
      const faltas = metas
        .map((m) => ({ m, falta: m.alvo - v[m.grupo] }))
        .filter((f) => f.falta >= 0.5)
        .sort((a, b) => Number(b.m.prioritario) - Number(a.m.prioritario) || b.falta - a.falta)
      let avancou = false
      for (const { m } of faltas) {
        const slot = dias
          .flatMap((d) => (seriesDia(d) < orcamento ? d : []))
          .filter((s) => s.grupo === m.grupo && s.series_alvo < MAX_SERIES[s.tipo] && !bloqueados.has(s))
          // Distribui: dia mais leve primeiro, depois o slot com menos séries.
          .sort((a, b) => seriesDia(dias[a.dia - 1]!) - seriesDia(dias[b.dia - 1]!) || a.series_alvo - b.series_alvo || a.dia - b.dia)[0]
        if (!slot) continue
        slot.series_alvo++
        if (passouDoTeto(v, volume())) {
          slot.series_alvo--
          bloqueados.add(slot)
          continue
        }
        avancou = true
        break
      }
      if (!avancou) return
    }
  }

  // 5. Validação (6.4): puxar ≥ empurrar. Sobe puxada onde couber sem passar do teto; senão, desce empurrada.
  const equilibrarPuxar = () => {
    for (let guarda = 0; guarda < 50 && contar('puxar') < contar('empurrar'); guarda++) {
      const v = volume()
      const puxadas = dias
        .flatMap((d) => (seriesDia(d) < orcamento ? d : []))
        .filter((s) => s.padrao_movimento.startsWith('puxar') && s.series_alvo < MAX_SERIES[s.tipo])
      let subiu = false
      for (const p of puxadas) {
        p.series_alvo++
        if (!passouDoTeto(v, volume())) {
          subiu = true
          break
        }
        p.series_alvo--
      }
      if (subiu) continue
      const empurrada = todos()
        .filter((s) => s.padrao_movimento.startsWith('empurrar') && s.series_alvo > MIN_SERIES[s.tipo])
        .sort((a, b) => b.series_alvo - a.series_alvo)[0]
      if (!empurrada) return
      empurrada.series_alvo--
    }
  }

  // Duas passadas: o equilíbrio de puxar pode abrir ou fechar espaço para o resto.
  for (let passada = 0; passada < 2; passada++) {
    respeitarTeto()
    completarVolume()
    equilibrarPuxar()
  }
  respeitarTeto()

  // 6. Sobrou tempo? No treino equilibrado, os músculos não prioritários sobem do piso até o
  // meio da faixa. Com foco (pernas ou parte de cima), o resto fica no mínimo recomendado e
  // o tempo que sobra vai para o aeróbico: nada de encher o treino de bíceps para quem quer glúteo.
  const pisos = new Map(metas.map((m) => [m.grupo, m.alvo]))
  if (foco === 'equilibrado') for (const m of metas) if (!m.prioritario) m.alvo = Math.round((m.min + m.max) / 2)
  completarVolume()
  equilibrarPuxar()
  respeitarTeto()
  for (const m of metas) m.alvo = pisos.get(m.grupo)!

  // Ordem do dia: compostos primeiro, abdômen por último.
  for (const dia of dias) {
    dia.sort((a, b) => peso(a) - peso(b) || a.ordem - b.ordem)
    dia.forEach((s, i) => (s.ordem = i + 1))
  }

  // 7. Aeróbico no fim de cada treino, com o tempo que sobrar (mínimo 10 min).
  const tetoAerobico = focoAerobico ? 30 : 20
  const intensidade =
    e.objetivo === 'condicionamento'
      ? 'ritmo moderado a forte: respiração acelerada, falando frases curtas'
      : 'ritmo moderado: respiração acelerada, mas ainda dá para conversar'
  const ordemAerobico = ['Walking_Treadmill', 'Bicycling_Stationary', 'Elliptical_Trainer', 'Recumbent_Bike', 'Jogging_Treadmill', 'Stairmaster', 'Rowing_Stationary', 'Running_Treadmill', 'Rope_Jumping', 'Trail_Running_Walking']
  const opcoesAerobico = [...aerobicos].sort(
    (a, b) => (ordemAerobico.indexOf(a.slug) + 99) % 99 - ((ordemAerobico.indexOf(b.slug) + 99) % 99) || a.slug.localeCompare(b.slug),
  )
  const aerobicoPorDia: SlotProposto[] = dias.map((dia, i) => {
    const sobra = e.minutos_sessao - MINUTOS_AQUECIMENTO - seriesDia(dia) * MINUTOS_POR_SERIE
    const minutos = Math.max(reservaAerobico, Math.min(tetoAerobico, Math.floor(sobra / 5) * 5))
    // Variedade: cada dia começa num aparelho diferente da lista disponível.
    const x = opcoesAerobico.length
      ? opcoesAerobico[(i + (e.variante ?? 0)) % Math.min(3, opcoesAerobico.length)]!
      : e.catalogo.find((c) => c.slug === 'Trail_Running_Walking')
    return {
      dia: i + 1,
      ordem: dia.length + 1,
      exercise_id: x?.slug ?? 'Trail_Running_Walking',
      padrao_movimento: 'aerobico',
      tipo: 'aerobico',
      series_alvo: 1,
      rep_min: 1,
      rep_max: 1,
      minutos,
      motivo: intensidade,
    }
  })
  const aerobico_semana_min = aerobicoPorDia.reduce((t, a) => t + a.minutos!, 0)
  if (!aerobicos.some((x) => x.equipamento !== 'peso_corporal')) {
    avisos.push('Sua academia está sem aparelhos de aeróbico marcados, então o aeróbico ficou como caminhada. Marque esteira, bicicleta ou elíptico em Academia.')
  }

  const vFinal = volume()
  const cobertos = new Set(todos().map((s) => s.padrao_movimento))
  const padroes_faltando = PADROES_OBRIGATORIOS.filter((p) => !cobertos.has(p))
  for (const p of padroes_faltando) {
    avisos.push(`Nenhum exercício de ${NOME_PADRAO[p] ?? p} combina com suas restrições e a sua academia. Se puder, marque mais aparelhos na academia.`)
  }
  const abaixo = metas.filter((m) => vFinal[m.grupo] < m.alvo - 0.5)
  const sobraTempo = dias.some((d) => seriesDia(d) <= orcamento - 2)
  if (abaixo.length > 0 && !sobraTempo) {
    avisos.push(
      `Com ${e.minutos_sessao} minutos por treino, a musculação ficou um pouco abaixo do recomendado. Se der para treinar ${e.minutos_sessao + 15} minutos, o treino fica mais completo.`,
    )
  }

  // 8. Variações de série, depois que exercícios e séries estão decididos.
  const tecnicas = distribuirTecnicas(
    dias.map((d) => d.map((s) => ({ exercicio: s.exercicio, acessorio: s.tipo === 'acessorio', series: s.series_alvo }))),
    { nivel: nivelEscolha, cautela: !!e.cautela || e.constraints.length > 0 },
    (e.tecnicasAnteriores ?? []).map((t) => ({ ...t, musculo: e.catalogo.find((x) => x.slug === t.exercise_id)?.musculo_primario })),
  )

  const semanas_acumulo = SEMANAS_ACUMULO[e.nivel]
  const faixa = FAIXA_VOLUME[e.nivel]
  /** Faixa de manutenção dos grupos fora do foco (ver metasDeVolume). */
  const manutencao = { min: Math.round((faixa.min * 2) / 3), max: faixa.min }
  /** Músculos escolhidos que o foco ainda não cobre. */
  const extras = [
    ...new Set(e.musculos_prioritarios.map(grupoDe).filter((g): g is Grupo => g !== null && !GRUPOS_DO_FOCO[foco].includes(g))),
  ]
  const explicacao = [
    `Você treina ${e.dias_semana} vezes por semana, até ${e.minutos_sessao} minutos. Por isso o treino está dividido em ${divisao.nome.toLowerCase()}.`,
    foco === 'equilibrado'
      ? `Cada músculo recebe entre ${faixa.min} e ${faixa.max} séries por semana, a quantidade recomendada para quem ${NIVEL_FRASE[e.nivel]}. Mais que isso não acelera o resultado e atrapalha a recuperação.`
      : `Os músculos do seu foco recebem até ${faixa.max} séries por semana, o recomendado para quem ${NIVEL_FRASE[e.nivel]}; os outros ficam entre ${manutencao.min} e ${manutencao.max}, o suficiente para manter. Mais que isso não acelera o resultado e atrapalha a recuperação.`,
    ...(foco === 'inferior'
      ? [
          `Seu foco é pernas e glúteos: ${
            divisao.dias.some((d) => d.startsWith('inf'))
              ? `${divisao.dias.filter((d) => d.startsWith('inf')).length} dos ${divisao.dias.length} treinos são de pernas`
              : 'os treinos começam pelas pernas'
          }, com exercícios próprios para glúteo. A parte de cima recebe o mínimo recomendado, para manter força e postura.`,
        ]
      : foco === 'superior'
        ? ['Seu foco é a parte de cima: peito, costas, ombros e braços recebem mais séries. As pernas ficam no mínimo recomendado.']
        : []),
    ...(extras.length
      ? [`${listar(extras.map((g) => NOME_GRUPO[g]))} ${extras.length > 1 ? 'recebem' : 'recebe'} mais séries porque você escolheu como prioridade.`]
      : []),
    `Depois da musculação vem o aeróbico, no tempo que sobrar: ${aerobico_semana_min} minutos por semana${
      aerobico_semana_min >= 150 ? ', dentro dos 150 minutos semanais recomendados pela OMS' : ''
    }.`,
    ...(e.conhecimento === 'nenhum'
      ? ['Como você ainda está conhecendo os aparelhos, o treino usa mais máquinas e repete exercícios na semana para você pegar o jeito.']
      : []),
    ...(e.constraints.length ? ['Exercícios que não combinam com as restrições da sua avaliação ficaram de fora.'] : []),
    ...(abaixo.length && sobraTempo
      ? [`${listar(abaixo.map((m) => NOME_GRUPO[m.grupo]))} ${abaixo.length > 1 ? "ficaram" : "ficou"} um pouco abaixo do ideal: mais séries sobrecarregariam músculos que já trabalham junto.`]
      : []),
    ...(divisao.dias.length > 2
      ? ['Cada dia junta músculos que trabalham nos mesmos movimentos: o tríceps ajuda no supino e o bíceps ajuda na remada. Eles treinam no mesmo dia e descansam juntos nos outros.']
      : []),
    ...(tecnicas.some((d) => d.some(Boolean))
      ? ['Da segunda semana em diante, a última série de alguns exercícios é feita de um jeito diferente, para variar. O treino explica como fazer, e você pode fazer a série normal se preferir.']
      : []),
    `A fase dura ${semanas_acumulo + 1} semanas. O esforço sobe um pouco a cada semana e a última é mais leve, para o corpo se recuperar antes da próxima fase.`,
  ]

  return {
    divisao: divisao.nome,
    dias: dias.map((slots, i) => ({
      dia: i + 1,
      nome: nomes[i]!,
      slots: [...slots.map(({ exercicio: _x, grupo: _g, ...s }, k) => ({ ...s, dia: i + 1, tecnica: tecnicas[i]![k] })), aerobicoPorDia[i]!],
      minutos_estimados: Math.round(MINUTOS_AQUECIMENTO + seriesDia(slots) * MINUTOS_POR_SERIE + aerobicoPorDia[i]!.minutos!),
    })),
    semanas_acumulo,
    semanas: semanas_acumulo + 1,
    rir_semana: rampaRir(e.objetivo, semanas_acumulo),
    volume: metas.map((m) => ({ ...m, planejado: Math.round(vFinal[m.grupo] * 2) / 2 })),
    series_por_sessao: orcamento,
    enfase: e.musculos_prioritarios,
    avisos,
    explicacao,
    aerobico_semana_min,
    validacao: { padroes_faltando, series_puxar: contar('puxar'), series_empurrar: contar('empurrar') },
  }
}

const NOME_GRUPO: Record<Grupo, string> = {
  peito: 'peito',
  costas: 'costas',
  ombros: 'ombros',
  quadriceps: 'quadríceps',
  posterior_de_coxa: 'posterior de coxa',
  gluteos: 'glúteos',
  biceps: 'bíceps',
  triceps: 'tríceps',
  panturrilha: 'panturrilha',
  abdomen: 'abdômen',
}
const NOME_PADRAO: Record<string, string> = {
  agachamento: 'agachamento',
  dobradica_quadril: 'levantamento (terra ou stiff)',
  empurrar_horizontal: 'supino',
  empurrar_vertical: 'desenvolvimento de ombro',
  puxar_horizontal: 'remada',
  puxar_vertical: 'puxada',
  unilateral_perna: 'afundo',
  anti_extensao: 'prancha',
}
const NIVEL_FRASE: Record<Nivel, string> = {
  iniciante: 'está começando',
  intermediario: 'já treina há algum tempo',
  avancado: 'treina há anos',
}
function listar(itens: string[]): string {
  const u = [...new Set(itens)]
  const texto = u.length <= 1 ? (u[0] ?? '') : `${u.slice(0, -1).join(', ')} e ${u.at(-1)}`
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}

function peso(s: SlotInterno): number {
  if (s.grupo === 'abdomen') return 2
  return s.tipo === 'composto' ? 0 : 1
}


/** Volume de uma proposta depois de trocas feitas à mão na tela. */
export function volumeDaProposta(dias: readonly DiaProposto[], catalogo: readonly Exercicio[]): Record<Grupo, number> {
  const porSlug = new Map(catalogo.map((x) => [x.slug, x]))
  return volumeSemanal(
    dias.flatMap((d) =>
      d.slots.flatMap((s) => {
        const x = porSlug.get(s.exercise_id)
        return x ? [{ exercicio: x, series: s.series_alvo }] : []
      }),
    ),
  )
}
