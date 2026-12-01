/**
 * Volume semanal por músculo — seção 6.1 da especificação. Funções puras.
 */
import type { Foco, Nivel } from './anamnese'
import type { Exercicio } from './catalogo'

/** Grupos que recebem meta de volume. Dorsais e meio das costas contam juntos. */
export const GRUPOS = [
  'peito',
  'costas',
  'ombros',
  'quadriceps',
  'posterior_de_coxa',
  'gluteos',
  'biceps',
  'triceps',
  'panturrilha',
  'abdomen',
] as const
export type Grupo = (typeof GRUPOS)[number]

const MUSCULO_PARA_GRUPO: Record<string, Grupo> = {
  peito: 'peito',
  dorsais: 'costas',
  dorsal_medio: 'costas',
  ombros: 'ombros',
  quadriceps: 'quadriceps',
  posterior_de_coxa: 'posterior_de_coxa',
  gluteos: 'gluteos',
  // Abdutora trabalha o glúteo médio (a lateral do quadril).
  abdutores: 'gluteos',
  biceps: 'biceps',
  triceps: 'triceps',
  panturrilha: 'panturrilha',
  abdomen: 'abdomen',
}

export function grupoDe(musculo: string): Grupo | null {
  return MUSCULO_PARA_GRUPO[musculo] ?? null
}

/** Séries semanais por grupo (tabela 6.1). */
export const FAIXA_VOLUME: Record<Nivel, { min: number; max: number }> = {
  iniciante: { min: 8, max: 10 },
  intermediario: { min: 12, max: 18 },
  avancado: { min: 16, max: 22 },
}

/** Panturrilha e abdômen recebem metade da meta: músculos pequenos, muito trabalho indireto. */
const FATOR_GRUPO: Partial<Record<Grupo, number>> = { panturrilha: 0.5, abdomen: 0.5 }

export interface MetaGrupo {
  grupo: Grupo
  min: number
  max: number
  alvo: number
  prioritario: boolean
}

/** Grupos que o foco escolhido coloca no topo da faixa. */
export const GRUPOS_DO_FOCO: Record<Foco, readonly Grupo[]> = {
  equilibrado: [],
  inferior: ['quadriceps', 'gluteos', 'posterior_de_coxa'],
  superior: ['peito', 'costas', 'ombros', 'biceps', 'triceps'],
}

/**
 * Com foco, os grupos da outra metade do corpo ficam em manutenção: cerca de 2/3 do piso
 * até o piso da faixa. Volume menor que o de crescimento mantém força e massa, e libera
 * tempo e recuperação para o que a pessoa quer desenvolver.
 */
const GRUPOS_EM_MANUTENCAO: Record<Foco, readonly Grupo[]> = {
  equilibrado: [],
  inferior: GRUPOS_DO_FOCO.superior,
  superior: GRUPOS_DO_FOCO.inferior,
}

/** Prioritários (músculos escolhidos + grupos do foco) no topo da faixa; os demais no piso. */
export function metasDeVolume(nivel: Nivel, prioritarios: readonly string[], foco: Foco = 'equilibrado'): MetaGrupo[] {
  const faixa = FAIXA_VOLUME[nivel]
  const gruposPrioritarios = new Set([
    ...prioritarios.map(grupoDe).filter((g): g is Grupo => g !== null),
    ...GRUPOS_DO_FOCO[foco],
  ])
  return GRUPOS.map((grupo) => {
    const f = FATOR_GRUPO[grupo] ?? 1
    const prioritario = gruposPrioritarios.has(grupo)
    if (!prioritario && GRUPOS_EM_MANUTENCAO[foco].includes(grupo)) {
      const min = Math.round(((faixa.min * 2) / 3) * f)
      return { grupo, min, max: Math.round(faixa.min * f), alvo: min, prioritario }
    }
    const min = Math.round(faixa.min * f)
    const max = Math.round(faixa.max * f)
    return { grupo, min, max, alvo: prioritario ? max : min, prioritario }
  })
}

/** Uma série conta 1 para o músculo primário e 0,5 para cada secundário. */
export function contribuicao(e: Exercicio): Map<Grupo, number> {
  const m = new Map<Grupo, number>()
  const p = grupoDe(e.musculo_primario)
  if (p) m.set(p, 1)
  for (const s of e.musculos_secundarios) {
    const g = grupoDe(s)
    if (g && !m.has(g)) m.set(g, 0.5)
  }
  return m
}

export function volumeSemanal(itens: readonly { exercicio: Exercicio; series: number }[]): Record<Grupo, number> {
  const total = Object.fromEntries(GRUPOS.map((g) => [g, 0])) as Record<Grupo, number>
  for (const { exercicio, series } of itens) {
    for (const [g, peso] of contribuicao(exercicio)) total[g] += peso * series
  }
  return total
}

/** Tempo: ~5 min de aquecimento e ~2,5 min por série (execução + descanso). */
export const MINUTOS_AQUECIMENTO = 5
export const MINUTOS_POR_SERIE = 2.5
/** Todo treino termina com pelo menos 10 min de aeróbico. */
export const AEROBICO_MINIMO = 10

/** Séries de musculação que cabem na sessão, já reservando o aeróbico mínimo. */
export function seriesPorSessao(minutos: number, reservaAerobico = AEROBICO_MINIMO): number {
  return Math.max(8, Math.floor((minutos - MINUTOS_AQUECIMENTO - reservaAerobico) / MINUTOS_POR_SERIE))
}
