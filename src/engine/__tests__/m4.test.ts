import { describe, expect, it } from 'vitest'
import {
  e1rm,
  ehRecorde,
  tipoRecorde,
  prontidaoBaixa,
  proximoTreino,
  resumoSessao,
  seriesNaSemana,
  seriesValidas,
  sobraDaSemana,
  sugestaoSerie,
  tipoCargaPadrao,
  type SerieBase,
} from '../progression'

let n = 0
function serie(p: Partial<SerieBase>): SerieBase {
  n++
  return {
    id: `s${n}`,
    session_id: 'hoje',
    exercise_id: 'supino',
    serie_num: 1,
    tipo_carga: 'kg',
    carga: 40,
    placas: null,
    reps: 10,
    rir: 2,
    minutos: null,
    gym_id: 'g1',
    maquina_label: null,
    substitui_id: null,
    anulada: false,
    created_at: `2026-11-27T10:00:${String(n % 60).padStart(2, '0')}.${String(n).padStart(4, '0')}Z`,
    ...p,
  }
}

describe('e1RM (Epley ajustado pelo esforço)', () => {
  it('soma as repetições que sobraram', () => {
    expect(e1rm(60, 10, 2)).toBe(84) // 60 × (1 + 12/30)
    expect(e1rm(60, 10, null)).toBe(80)
    expect(e1rm(0, 10, 2)).toBeNull()
  })
})

describe('séries válidas (append-only)', () => {
  it('correção substitui e desfazer remove, sem apagar nada', () => {
    const a = serie({ reps: 8 })
    const b = serie({ reps: 10, substitui_id: a.id })
    const c = serie({ serie_num: 2 })
    const d = serie({ substitui_id: c.id, anulada: true })
    const v = seriesValidas([a, b, c, d])
    expect(v.map((s) => s.id)).toEqual([b.id])
  })
})

describe('recorde', () => {
  it('primeira vez no exercício não é recorde', () => {
    const nova = serie({ carga: 50 })
    expect(ehRecorde(nova, [nova])).toBe(false)
  })
  it('supera a melhor de outra sessão e de hoje', () => {
    const antiga = serie({ session_id: 'antes', carga: 40, reps: 10 })
    const hoje1 = serie({ carga: 42, reps: 10 })
    expect(ehRecorde(hoje1, [antiga])).toBe(true)
    const hoje2 = serie({ carga: 42, reps: 9 })
    expect(ehRecorde(hoje2, [antiga, hoje1])).toBe(false)
  })
  it('diz se foi recorde de peso ou de repetições', () => {
    const antiga = serie({ session_id: 'antes', carga: 40, reps: 10 })
    expect(tipoRecorde(serie({ carga: 42, reps: 6 }), [antiga])).toBe('peso')
    expect(tipoRecorde(serie({ carga: 40, reps: 11 }), [antiga])).toBe('repeticoes')
    expect(tipoRecorde(serie({ carga: 38, reps: 15 }), [antiga])).toBeNull()
  })
  it('placas só comparam na mesma academia', () => {
    const outra = serie({ session_id: 'antes', tipo_carga: 'placas', carga: null, placas: 5, gym_id: 'g2' })
    const nova = serie({ tipo_carga: 'placas', carga: null, placas: 8, gym_id: 'g1' })
    expect(ehRecorde(nova, [outra])).toBe(false)
    const mesma = serie({ session_id: 'antes', tipo_carga: 'placas', carga: null, placas: 6, gym_id: 'g1' })
    expect(ehRecorde(nova, [outra, mesma])).toBe(true)
  })
  it('série corrigida não conta como histórico', () => {
    const errada = serie({ session_id: 'antes', carga: 400 })
    const certa = serie({ session_id: 'antes', carga: 40, substitui_id: errada.id })
    expect(ehRecorde(serie({ carga: 45 }), [errada, certa])).toBe(true)
  })
})

describe('próximo treino', () => {
  const s = (dia: number, i: number, status: 'concluida' | 'abandonada' = 'concluida') => ({
    dia,
    semana: 1,
    status,
    iniciada_em: `2026-11-${String(10 + i).padStart(2, '0')}T10:00:00Z`,
  })
  it('começa no dia 1 da semana 1', () => {
    expect(proximoTreino([], 3, 6)).toEqual({ dia: 1, semana: 1, faseConcluida: false })
  })
  it('segue a sequência e vira a semana a cada volta', () => {
    expect(proximoTreino([s(1, 0), s(2, 1)], 3, 6)).toMatchObject({ dia: 3, semana: 1 })
    expect(proximoTreino([s(1, 0), s(2, 1), s(3, 2)], 3, 6)).toMatchObject({ dia: 1, semana: 2 })
  })
  it('abandonada não conta', () => {
    expect(proximoTreino([s(1, 0), s(2, 1, 'abandonada')], 3, 6)).toMatchObject({ dia: 2, semana: 1 })
  })
  it('fase concluída depois de todas as sessões', () => {
    const todas = Array.from({ length: 12 }, (_, i) => s((i % 2) + 1, i))
    expect(proximoTreino(todas, 2, 6)).toEqual({ dia: 1, semana: 6, faseConcluida: true })
  })
})

describe('semana leve', () => {
  it('metade das séries na última semana', () => {
    expect(seriesNaSemana(3, 6, 6)).toBe(2)
    expect(seriesNaSemana(4, 6, 6)).toBe(2)
    expect(seriesNaSemana(3, 5, 6)).toBe(3)
    expect(sobraDaSemana([3, 2, 2, 1, 1, 4], 6)).toBe(4)
  })
})

describe('valor preenchido', () => {
  const base = { repMin: 8, minutosAlvo: null, serieNum: 2, semanaLeve: false }
  it('repete a série anterior de hoje', () => {
    const r = sugestaoSerie({ ...base, feitasHoje: [serie({ carga: 30, reps: 11 })], ultimaVez: [] })
    expect(r).toMatchObject({ carga: 30, reps: 11 })
  })
  it('usa a mesma série da última vez', () => {
    const ultima = [serie({ serie_num: 1, carga: 40 }), serie({ serie_num: 2, carga: 42, reps: 9 })]
    expect(sugestaoSerie({ ...base, feitasHoje: [], ultimaVez: ultima })).toMatchObject({ carga: 42, reps: 9 })
  })
  it('semana leve: cerca de 70% do peso', () => {
    const ultima = [serie({ serie_num: 2, carga: 50 })]
    expect(sugestaoSerie({ ...base, semanaLeve: true, feitasHoje: [], ultimaVez: ultima }).carga).toBe(35)
  })
  it('primeira vez: sem peso, repetições no mínimo da faixa', () => {
    expect(sugestaoSerie({ ...base, feitasHoje: [], ultimaVez: [] })).toEqual({ carga: null, placas: null, reps: 8, minutos: null })
  })
})

describe('tipo de carga e prontidão', () => {
  it('escolhe pelo aparelho', () => {
    expect(tipoCargaPadrao('cadeira_extensora', 'extensao_joelho')).toBe('placas')
    expect(tipoCargaPadrao('halteres', 'empurrar_horizontal')).toBe('kg')
    expect(tipoCargaPadrao('peso_corporal', 'core')).toBe('peso_corporal')
    expect(tipoCargaPadrao('esteira', 'aerobico')).toBe('tempo')
  })
  it('prontidão baixa', () => {
    expect(prontidaoBaixa({ sono: 4, dor: 4, estresse: 3 })).toBe(false)
    expect(prontidaoBaixa({ sono: 2, dor: 3, estresse: 2 })).toBe(true)
    expect(prontidaoBaixa({ sono: 1, dor: 5, estresse: 5 })).toBe(true)
    expect(prontidaoBaixa(null)).toBe(false)
  })
})

describe('resumo', () => {
  it('conta só o que vale', () => {
    const a = serie({ carga: 40, reps: 10 })
    const b = serie({ carga: 40, reps: 12, substitui_id: a.id })
    const c = serie({ exercise_id: 'esteira', tipo_carga: 'tempo', carga: null, reps: null, minutos: 15 })
    expect(resumoSessao([a, b, c])).toEqual({ series: 1, exercicios: 2, volume_kg: 480, minutos_aerobico: 15, recordes: 0 })
  })
})
