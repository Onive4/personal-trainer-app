/**
 * Foco do treino e familiaridade dos exercícios — revisão do gerador depois do primeiro
 * uso real: treino de quem quer pernas e glúteos saía igual ao de quem quer peito, com
 * exercícios raros para quem conhece pouco e muito exercício com o peso do corpo.
 */
import { describe, expect, it } from 'vitest'
import catalogoJson from '../../../data/exercises.pt.json'
import { focoDe, focoSugerido, type RespostasAnamnese } from '../anamnese'
import { montarMesociclo, type EntradaPrograma } from '../builder'
import type { Exercicio } from '../catalogo'
import { alternativas } from '../substitution'
import { metasDeVolume } from '../volume'

const catalogo = catalogoJson as Exercicio[]
const porSlug = new Map(catalogo.map((e) => [e.slug, e]))
const ex = (slug: string) => porSlug.get(slug)!

/** Academia típica de bairro: máquinas, polias, halteres, sem barra livre nem voador. */
const ACADEMIA = [
  'anilha', 'banco', 'banco_declinado_barra', 'banco_declinado_halteres', 'banco_desenvolvimento_barra', 'banco_halteres',
  'banco_inclinado_barra', 'banco_inclinado_halteres', 'banco_reto_barra', 'banco_reto_halteres', 'banco_scott', 'banco_scott_w',
  'barra_banco', 'barra_fixa', 'barra_w', 'bicicleta_ergometrica', 'cadeira_abdutora', 'cadeira_adutora', 'cadeira_extensora',
  'cadeira_flexora', 'cavalinho', 'crossover', 'escada_ergometrica', 'esteira', 'halteres', 'halteres_banco', 'leg_press',
  'maquina_abdominal', 'maquina_desenvolvimento', 'maquina_hack', 'maquina_panturrilha_sentado', 'maquina_remada',
  'maquina_remada_alta', 'maquina_supino', 'maquina_supino_inclinado', 'mesa_flexora', 'paralelas', 'peso_corporal',
  'polia_alta', 'polia_baixa', 'polia_media', 'smith',
]
/** Academia completa, com barra livre, paralelas e barra fixa. */
const COMPLETA = [...new Set(catalogo.map((e) => e.equipamento))]

const entrada = (p: Partial<EntradaPrograma> = {}): EntradaPrograma => ({
  nivel: 'intermediario',
  objetivo: 'saude',
  dias_semana: 6,
  minutos_sessao: 60,
  musculos_prioritarios: ['gluteos', 'quadriceps'],
  foco: 'inferior',
  conhecimento: 'alguns',
  constraints: [],
  equipamentos: ACADEMIA,
  catalogo,
  ...p,
})

const musculacao = (p: ReturnType<typeof montarMesociclo>) => p.dias.flatMap((d) => d.slots).filter((s) => s.tipo !== 'aerobico')
const INFERIORES = new Set(['quadriceps', 'gluteos', 'posterior_de_coxa', 'panturrilha', 'abdutores', 'adutores'])
/** Fração das séries de musculação (sem abdômen) que é de pernas e glúteos. */
function fracaoPernas(p: ReturnType<typeof montarMesociclo>): number {
  const s = musculacao(p).filter((x) => ex(x.exercise_id).musculo_primario !== 'abdomen')
  const total = s.reduce((t, x) => t + x.series_alvo, 0)
  return s.filter((x) => INFERIORES.has(ex(x.exercise_id).musculo_primario)).reduce((t, x) => t + x.series_alvo, 0) / total
}
const SEM_CARGA = /^(peso_corporal|barra_fixa$|barra_fixa_elastico|paralelas|barra_baixa|fitas_suspensao|elastico|banco$)/

describe('catálogo', () => {
  it('todo exercício tem familiaridade, e os clássicos são básicos', () => {
    for (const e of catalogo) expect(['basico', 'comum', 'especifico']).toContain(e.familiaridade)
    for (const s of ['Leg_Press', 'Wide-Grip_Lat_Pulldown', 'Seated_Cable_Rows', 'Barbell_Hip_Thrust', 'Thigh_Abductor', 'Side_Lateral_Raise'])
      expect(ex(s).familiaridade).toBe('basico')
    for (const s of ['Face_Pull', 'Pallof_Press', 'Dumbbell_Side_Bend', 'Pull_Through']) expect(ex(s).familiaridade).toBe('especifico')
  })

  it('adução na polia trabalha adutores, não quadríceps', () => {
    expect(ex('Cable_Hip_Adduction').musculo_primario).toBe('adutores')
  })
})

describe('foco na anamnese', () => {
  const r = (objetivo: RespostasAnamnese['objetivo']) => ({ objetivo }) as RespostasAnamnese

  it('anamnese antiga: deduz o foco pelos músculos escolhidos', () => {
    expect(focoDe(r({ objetivo: 'saude', musculos_prioritarios: ['gluteos', 'quadriceps'] }))).toBe('inferior')
    expect(focoDe(r({ objetivo: 'saude', musculos_prioritarios: ['peito', 'biceps'] }))).toBe('superior')
    expect(focoDe(r({ objetivo: 'saude', musculos_prioritarios: ['peito', 'gluteos'] }))).toBe('equilibrado')
    expect(focoDe(r({ objetivo: 'saude', musculos_prioritarios: [] }))).toBe('equilibrado')
  })

  it('foco respondido vale mais que a dedução', () => {
    expect(focoDe(r({ objetivo: 'saude', foco: 'equilibrado', musculos_prioritarios: ['gluteos'] }))).toBe('equilibrado')
  })

  it('a sugestão inicial usa o sexo, mas é só ponto de partida', () => {
    expect(focoSugerido('feminino')).toBe('inferior')
    expect(focoSugerido('masculino')).toBe('equilibrado')
    expect(focoSugerido(null)).toBe('equilibrado')
  })

  it('com foco em pernas, a parte de cima fica em manutenção', () => {
    const metas = new Map(metasDeVolume('intermediario', [], 'inferior').map((m) => [m.grupo, m]))
    expect(metas.get('gluteos')).toMatchObject({ prioritario: true, alvo: 18 })
    expect(metas.get('biceps')).toMatchObject({ prioritario: false, min: 8, max: 12 })
    // Escolher um músculo de cima tira ele da manutenção.
    expect(metasDeVolume('intermediario', ['dorsais'], 'inferior').find((m) => m.grupo === 'costas')).toMatchObject({ prioritario: true, max: 18 })
  })
})

describe('mulher, foco em pernas e glúteos, 6 dias, conhece alguns aparelhos', () => {
  const p = montarMesociclo(entrada())
  const slugs = musculacao(p).map((s) => s.exercise_id)

  it('a maior parte do treino é de pernas e glúteos', () => {
    expect(fracaoPernas(p)).toBeGreaterThanOrEqual(0.55)
    expect(p.dias.filter((d) => /perna|glúteo/i.test(d.nome))).toHaveLength(3)
  })

  it('glúteo tem exercício próprio: elevação de quadril, abdutora e glúteo na polia', () => {
    expect(slugs).toContain('Barbell_Hip_Thrust')
    expect(slugs).toContain('Thigh_Abductor')
    expect(slugs).toContain('One-Legged_Cable_Kickback')
    for (const d of p.dias.filter((x) => /perna|glúteo/i.test(x.nome)))
      expect(d.slots.some((s) => ['gluteos', 'abdutores'].includes(ex(s.exercise_id).musculo_primario))).toBe(true)
  })

  it('braço e peito ficam no mínimo, nunca acima dos glúteos', () => {
    const v = new Map(p.volume.map((x) => [x.grupo, x]))
    for (const g of ['peito', 'costas', 'ombros', 'biceps', 'triceps'] as const) {
      expect(v.get(g)!.planejado).toBeLessThanOrEqual(12)
      expect(v.get(g)!.planejado).toBeLessThan(v.get('gluteos')!.planejado)
    }
  })

  it('só exercícios básicos ou comuns, nenhum isolador com mais de 4 séries', () => {
    for (const s of musculacao(p)) {
      expect(ex(s.exercise_id).familiaridade).not.toBe('especifico')
      if (s.tipo === 'acessorio') expect(s.series_alvo).toBeLessThanOrEqual(4)
    }
    const basicos = slugs.filter((s) => ex(s).familiaridade === 'basico').length
    expect(basicos / slugs.length).toBeGreaterThanOrEqual(0.9)
  })

  it('explica o foco em português comum', () => {
    expect(p.explicacao.join(' ')).toContain('Seu foco é pernas e glúteos')
  })
})

describe('quem não conhece os aparelhos', () => {
  const p = montarMesociclo(entrada({ conhecimento: 'nenhum' }))

  it('recebe só exercícios de iniciante, quase todos básicos, repetidos na semana', () => {
    const slugs = musculacao(p).map((s) => s.exercise_id)
    for (const s of slugs) {
      expect(ex(s).nivel).toBe('iniciante')
      expect(ex(s).familiaridade).not.toBe('especifico')
    }
    expect(slugs.filter((s) => ex(s).familiaridade === 'basico').length / slugs.length).toBeGreaterThanOrEqual(0.9)
    expect(new Set(slugs).size).toBeLessThan(slugs.length)
  })
})

describe('homem, 5 dias, conhece bem, academia completa', () => {
  const p = montarMesociclo(
    entrada({ objetivo: 'emagrecimento', dias_semana: 5, minutos_sessao: 45, musculos_prioritarios: ['peito', 'biceps'], foco: 'equilibrado', conhecimento: 'bem', equipamentos: COMPLETA }),
  )

  it('na academia, halteres e máquinas no lugar de peso do corpo (exceto abdômen)', () => {
    for (const s of musculacao(p)) {
      const e = ex(s.exercise_id)
      if (e.musculo_primario !== 'abdomen') expect(e.equipamento, e.slug).not.toMatch(SEM_CARGA)
      expect(e.familiaridade).not.toBe('especifico')
    }
  })
})

describe('regras gerais com foco', () => {
  it('todo foco e número de dias: padrões cobertos, teto respeitado, puxar ≥ empurrar', () => {
    for (const foco of ['equilibrado', 'inferior', 'superior'] as const)
      for (const dias_semana of [2, 3, 4, 5, 6])
        for (const conhecimento of ['nenhum', 'alguns', 'bem'] as const) {
          const p = montarMesociclo(entrada({ foco, dias_semana, conhecimento, equipamentos: COMPLETA }))
          const rotulo = `${foco} ${dias_semana} ${conhecimento}`
          expect(p.validacao.padroes_faltando, rotulo).toEqual([])
          for (const v of p.volume) expect(v.planejado, `${rotulo} ${v.grupo}`).toBeLessThanOrEqual(v.max)
          expect(p.validacao.series_puxar, rotulo).toBeGreaterThanOrEqual(p.validacao.series_empurrar)
          expect(p.dias, rotulo).toHaveLength(dias_semana)
          if (foco === 'inferior') expect(fracaoPernas(p), rotulo).toBeGreaterThanOrEqual(0.45)
        }
  })
})

describe('troca de exercício', () => {
  it('no empate, o exercício mais conhecido aparece primeiro', () => {
    const r = alternativas(ex('Seated_Cable_Rows'), catalogo, { equipamentos: COMPLETA, constraints: [], nivel: 'intermediario' }, 50)
    for (let i = 1; i < r.length; i++) {
      if (r[i]!.pontos !== r[i - 1]!.pontos) continue
      const ordem = { basico: 0, comum: 1, especifico: 2 }
      expect(ordem[r[i]!.exercicio.familiaridade]).toBeGreaterThanOrEqual(ordem[r[i - 1]!.exercicio.familiaridade])
    }
    expect(r[0]!.exercicio.familiaridade).toBe('basico')
  })
})
