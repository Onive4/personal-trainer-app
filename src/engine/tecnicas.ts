/**
 * Variações de série: jeitos diferentes de fazer a última série de um exercício menor, para o
 * treino não ficar sempre igual e para dar um estímulo novo quando a evolução trava. Funções puras.
 *
 * Não prometem crescer mais: nos estudos empatam com a série comum. Por isso são poucas
 * (no máximo 2 por treino), só na última série e só onde dá para fazer com segurança.
 * O treino "um lado por vez" não é variação daqui: são exercícios próprios do catálogo
 * (`unilateral`), com histórico de peso separado.
 */
import { conhecimentoDe, sinaisPositivos, type Constraint, type Nivel, type RespostasAnamnese } from './anamnese'
import type { Exercicio } from './catalogo'

export const TECNICAS = ['segurar_final', 'descida_lenta', 'reduzir_continuar', 'pausa', 'respirar_continuar'] as const
export type Tecnica = (typeof TECNICAS)[number]

export interface InfoTecnica {
  nome: string
  /** Uma linha, para a lista de exercícios e a série. */
  resumo: string
  passos: string[]
  porque: string
  /** O que escrever no registro. */
  anotar: string
}

const RESPIRE = 'Continue respirando o tempo todo: não prenda o ar.'

export const INFO_TECNICA: Record<Tecnica, InfoTecnica> = {
  segurar_final: {
    nome: 'Segurar no final',
    resumo: '8 repetições e 10 segundos parado',
    passos: [
      'Use o mesmo peso das outras séries e faça 8 repetições.',
      'Na última, pare no ponto em que o músculo está mais contraído (a perna esticada na extensora, os braços fechados no voador).',
      'Segure 10 segundos sem se mexer e volte devagar.',
      RESPIRE,
    ],
    porque: 'O músculo continua trabalhando parado, sem precisar de mais peso.',
    anotar: 'Anote o peso e as repetições. Os 10 segundos não entram na conta.',
  },
  descida_lenta: {
    nome: 'Descida lenta',
    resumo: '3 a 4 segundos para voltar o peso',
    passos: [
      'Use um pouco menos de peso que nas outras séries.',
      'Levante no ritmo normal.',
      'Volte o peso devagar, contando até 3 ou 4.',
      'Emende a próxima repetição sem soltar o peso embaixo.',
      RESPIRE,
    ],
    porque: 'Ensina a controlar o movimento e faz um peso menor render mais.',
    anotar: 'Anote o peso que usou nesta série. Ela não conta para o app decidir se o peso sobe.',
  },
  reduzir_continuar: {
    nome: 'Baixar o peso e continuar',
    resumo: 'tira um pouco do peso e segue sem descansar',
    passos: [
      'Faça a série normal, com o mesmo peso das outras.',
      'Sem descansar, diminua cerca de 20% do peso (uma ou duas placas).',
      'Faça mais repetições até ficar difícil manter a postura, e pare.',
      RESPIRE,
    ],
    porque: 'Dá mais trabalho ao músculo em pouco tempo.',
    anotar: 'Anote só a primeira parte: o peso cheio e as repetições feitas com ele.',
  },
  pausa: {
    nome: 'Pausa no meio',
    resumo: '2 segundos parado em cada repetição',
    passos: [
      'Use um pouco menos de peso que nas outras séries.',
      'Em cada repetição, pare 2 segundos no ponto mais difícil do movimento.',
      'Termine a repetição sem dar impulso.',
      RESPIRE,
    ],
    porque: 'Tira o embalo: quem faz a força é o músculo, não o balanço.',
    anotar: 'Anote o peso que usou nesta série. Ela não conta para o app decidir se o peso sobe.',
  },
  respirar_continuar: {
    nome: 'Respirar e continuar',
    resumo: 'descansa 15 segundos e faz mais algumas',
    passos: [
      'Faça a série normal, com o mesmo peso das outras.',
      'Solte o peso e descanse 15 segundos, respirando fundo.',
      'Com o mesmo peso, faça mais 3 a 5 repetições e pare.',
      RESPIRE,
    ],
    porque: 'Rende mais repetições com o mesmo peso, sem outra série inteira.',
    anotar: 'Anote só a primeira parte: as repetições feitas antes da parada.',
  },
}

/** As duas sem esforço perto do limite nem tempo parado: servem para quem está começando ou precisa de cuidado. */
const LEVES: readonly Tecnica[] = ['descida_lenta', 'pausa']
/** Nestas o peso da série é menor de propósito. */
const PESO_MENOR: ReadonlySet<Tecnica> = new Set(LEVES)

/** Aparelho que guia o movimento e em que dá para largar o peso ou mudar a carga na hora. */
const GUIADO = /^(maquina_|cadeira_|mesa_|leg_press|polia_|crossover)/

export interface PerfilTecnica {
  nivel: Nivel
  /** Sinal de alerta no questionário (mesmo liberado) ou dor e lesão em aberto: só as leves. */
  cautela: boolean
}

export function perfilTecnica(a: { nivel: Nivel; constraints: readonly Constraint[]; respostas: RespostasAnamnese }): PerfilTecnica {
  return {
    nivel: conhecimentoDe(a.respostas) === 'nenhum' ? 'iniciante' : a.nivel,
    cautela: a.constraints.length > 0 || sinaisPositivos(a.respostas.alerta).length > 0,
  }
}

/** Variações que combinam com o exercício e com a pessoa. Vazio = série normal. */
export function tecnicasPossiveis(e: Exercicio, p: PerfilTecnica): Tecnica[] {
  // Um lado por vez já dobra o tempo da série; abdômen e aeróbico têm ritmo próprio.
  if (e.mecanica !== 'isolado' || e.unilateral || e.musculo_primario === 'abdomen' || e.padrao_movimento === 'aerobico') return []
  const guiado = GUIADO.test(e.equipamento)
  if (!guiado && !/halter/.test(e.equipamento)) return []
  // Crucifixo com halteres: parar embaixo, com o peso aberto, força o ombro.
  if (!guiado && e.musculo_primario === 'peito') return ['descida_lenta']
  if (p.cautela || p.nivel === 'iniciante' || !guiado) return [...LEVES]
  // Leg press e panturrilha usam anilhas: não dá para baixar o peso sem parar.
  return TECNICAS.filter((t) => t !== 'reduzir_continuar' || !/leg_press|panturrilha/.test(e.equipamento))
}

/** Uma variação que estava no plano anterior. */
export interface TecnicaUsada {
  exercise_id: string
  tecnica: Tecnica
}

/** No máximo 2 por treino; quem está começando, 1. */
export const maxTecnicasPorTreino = (p: PerfilTecnica) => (p.nivel === 'iniciante' ? 1 : 2)

/**
 * Distribui as variações na semana: em cada treino, os exercícios menores com mais séries
 * (pelo menos 2, para sobrar série normal), um por músculo, alternando para não repetir a mesma.
 * De um plano para o outro também alterna: evita a que o exercício, ou o músculo, já teve.
 * Devolve a variação de cada item, na mesma ordem.
 */
export function distribuirTecnicas(
  dias: readonly (readonly { exercicio: Exercicio; acessorio: boolean; series: number }[])[],
  p: PerfilTecnica,
  anteriores: readonly (TecnicaUsada & { musculo?: string })[] = [],
): (Tecnica | null)[][] {
  const repetida = (e: Exercicio, t: Tecnica) =>
    anteriores.some((a) => a.tecnica === t && a.exercise_id === e.slug) ? 2 : anteriores.some((a) => a.tecnica === t && a.musculo === e.musculo_primario) ? 1 : 0
  const usos = new Map<Tecnica, number>(TECNICAS.map((t) => [t, 0]))
  return dias.map((dia) => {
    const saida: (Tecnica | null)[] = dia.map(() => null)
    const musculos = new Set<string>()
    const candidatos = dia
      .map((x, i) => ({ ...x, i, opcoes: x.acessorio && x.series >= 2 ? tecnicasPossiveis(x.exercicio, p) : [] }))
      .filter((x) => x.opcoes.length > 0)
      .sort((a, b) => b.opcoes.length - a.opcoes.length || b.series - a.series || a.i - b.i)
    for (const c of candidatos) {
      if (musculos.size >= maxTecnicasPorTreino(p)) break
      if (musculos.has(c.exercicio.musculo_primario)) continue
      const t = [...c.opcoes].sort((a, b) => repetida(c.exercicio, a) - repetida(c.exercicio, b) || usos.get(a)! - usos.get(b)! || TECNICAS.indexOf(a) - TECNICAS.indexOf(b))[0]!
      usos.set(t, usos.get(t)! + 1)
      musculos.add(c.exercicio.musculo_primario)
      saida[c.i] = t
    }
    return saida
  })
}

/**
 * Variação da série `serieNum`, ou null. Só na última série planejada, da semana 2 em diante
 * (a primeira é para acertar o peso) e fora da semana leve. Se o exercício foi trocado por um
 * em que a variação não cabe, a série volta a ser normal.
 */
export function tecnicaDaSerie(x: {
  tecnica: Tecnica | null | undefined
  exercicio: Exercicio | undefined
  perfil: PerfilTecnica
  semana: number
  semanas: number
  serieNum: number
  planejadas: number
}): Tecnica | null {
  if (!x.tecnica || !x.exercicio || x.planejadas < 2 || x.serieNum !== x.planejadas) return null
  if (x.semana < 2 || x.semana >= x.semanas) return null
  return tecnicasPossiveis(x.exercicio, x.perfil).includes(x.tecnica) ? x.tecnica : null
}

/** Peso e repetições que já vêm preenchidos na série com variação, a partir da série normal. */
export function ajustarSugestao<T extends { carga: number | null; placas: number | null; reps: number }>(t: Tecnica, s: T): T {
  if (t === 'segurar_final') return { ...s, reps: 8 }
  if (!PESO_MENOR.has(t)) return s
  const menor = (n: number | null, passo: number) => (n === null || n <= passo ? n : Math.max(passo, Math.min(n - passo, Math.round((n * 0.85) / passo) * passo)))
  return { ...s, carga: menor(s.carga, s.carga !== null && s.carga >= 10 ? 1 : 0.5), placas: menor(s.placas, 1) }
}
