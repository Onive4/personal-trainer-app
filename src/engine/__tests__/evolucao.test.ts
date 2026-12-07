/** Evolução (M6): "o que progrediu nos últimos 3 meses?" */
import { describe, expect, it } from 'vitest'
import catalogoJson from '../../../data/exercises.pt.json'
import type { Exercicio } from '../catalogo'
import {
  curvaDePeso,
  forcaDoExercicio,
  forcaPorExercicio,
  frequencia,
  inicioDoPeriodo,
  resumoDoPeriodo,
  segundaDe,
  seriesPorMusculo,
  somarDias,
  ultimaDoDia,
  variacaoDasMedidas,
  type SerieFeita,
  type TreinoFeito,
} from '../evolucao'

const catalogo = new Map((catalogoJson as Exercicio[]).map((e) => [e.slug, e]))
let n = 0
const serie = (p: Partial<SerieFeita> = {}): SerieFeita => ({
  id: `s${++n}`, session_id: 'x', exercise_id: 'Leg_Press', serie_num: 1, tipo_carga: 'kg', carga: 40, placas: null, reps: 10,
  rir: null, minutos: null, gym_id: 'g1', maquina_label: null, substitui_id: null, anulada: false,
  created_at: new Date(1_800_000_000_000 + n * 1000).toISOString(), ...p,
})
const treino = (data: string, series: SerieFeita[], leve = false): TreinoFeito => ({ id: `t${++n}`, data, leve, series })
/** Um treino por semana, com [peso, repetições] da série. */
const semanais = (inicio: string, valores: [number, number][]) =>
  valores.map(([carga, reps], i) => treino(somarDias(inicio, 7 * i), [serie({ carga, reps })]))

describe('datas', () => {
  it('semana começa na segunda, inclusive a partir do domingo', () => {
    expect(segundaDe('2026-12-07')).toBe('2026-12-07')
    expect(segundaDe('2026-12-13')).toBe('2026-12-07')
    expect(segundaDe('2027-01-01')).toBe('2026-12-28')
  })
  it('período começa numa segunda', () => {
    expect(inicioDoPeriodo('1m', '2026-12-09')).toBe('2026-11-09')
    expect(inicioDoPeriodo('3m', '2026-12-09')).toBe('2026-09-07')
    expect(inicioDoPeriodo('tudo', '2026-12-09')).toBeNull()
  })
})

describe('força por exercício', () => {
  it('mais peso com menos repetições conta como avanço, e mostra as séries reais', () => {
    const f = forcaDoExercicio('Leg_Press', semanais('2026-10-05', [[12, 10], [14, 8]]), null)
    expect(f.situacao).toBe('subiu')
    expect([f.antes!.carga, f.antes!.reps, f.agora!.carga, f.agora!.reps]).toEqual([12, 10, 14, 8])
  })
  it('mais repetições com o mesmo peso também é avanço', () => {
    expect(forcaDoExercicio('Leg_Press', semanais('2026-10-05', [[40, 8], [40, 12]]), null).situacao).toBe('subiu')
  })
  it('com menos de 4 treinos, uma repetição a menos ainda não é queda', () => {
    expect(forcaDoExercicio('Leg_Press', semanais('2026-10-05', [[40, 11], [40, 10]]), null).situacao).toBe('cedo')
    expect(forcaDoExercicio('Leg_Press', semanais('2026-10-05', [[40, 11], [40, 11], [40, 10], [40, 10]]), null).situacao).toBe('caiu')
  })
  it('cedo com poucos treinos; "parou" só a partir de 4', () => {
    expect(forcaDoExercicio('Leg_Press', semanais('2026-10-05', [[40, 10], [40, 10]]), null).situacao).toBe('cedo')
    expect(forcaDoExercicio('Leg_Press', semanais('2026-10-05', [[40, 10], [40, 10], [40, 10], [40, 10]]), null).situacao).toBe('parou')
  })
  it('um dia ruim no fim não vira queda', () => {
    expect(forcaDoExercicio('Leg_Press', semanais('2026-10-05', [[40, 10], [42, 10], [46, 10], [40, 8]]), null).situacao).toBe('subiu')
  })
  it('queda de verdade aparece', () => {
    expect(forcaDoExercicio('Leg_Press', semanais('2026-10-05', [[50, 10], [50, 10], [40, 10], [40, 10]]), null).situacao).toBe('caiu')
  })
  it('um treino só: ainda não dá para comparar', () => {
    expect(forcaDoExercicio('Leg_Press', semanais('2026-10-05', [[40, 10]]), null)).toMatchObject({ situacao: 'sem_dados', variacao_pct: null })
  })
  it('semana leve fica fora', () => {
    const t = [...semanais('2026-10-05', [[40, 10], [44, 10]]), treino('2026-10-19', [serie({ carga: 28 })], true)]
    const f = forcaDoExercicio('Leg_Press', t, null)
    expect(f.pontos).toHaveLength(2)
    expect(f.situacao).toBe('subiu')
  })
  it('placas de outra academia e quilos não se misturam', () => {
    const p = (placas: number, gym_id: string) => serie({ tipo_carga: 'placas', carga: null, placas, gym_id })
    const t = [
      treino('2026-10-05', [serie({ carga: 90 })]),
      treino('2026-10-12', [p(12, 'g2')]),
      treino('2026-10-19', [p(5, 'g1')]),
      treino('2026-10-26', [p(6, 'g1')]),
    ]
    const f = forcaDoExercicio('Leg_Press', t, null)
    expect(f.pontos.map((x) => x.serie.placas)).toEqual([5, 6])
    expect(f.situacao).toBe('subiu')
  })
  it('série corrigida ou apagada não conta', () => {
    const errada = serie({ carga: 400 })
    const t = [treino('2026-10-05', [serie({ carga: 40 })]), treino('2026-10-12', [errada, serie({ carga: 40, substitui_id: errada.id })])]
    expect(forcaDoExercicio('Leg_Press', t, null).situacao).toBe('cedo')
  })
  it('o período recorta a comparação', () => {
    const t = semanais('2026-06-01', [[20, 10], [30, 10]]).concat(semanais('2026-11-16', [[40, 10], [40, 10]]))
    expect(forcaDoExercicio('Leg_Press', t, null).situacao).toBe('subiu')
    expect(forcaDoExercicio('Leg_Press', t, '2026-11-09').situacao).toBe('cedo')
  })
  it('lista: primeiro o que subiu; aeróbico não entra', () => {
    const t = [
      treino('2026-10-05', [serie({ carga: 40 }), serie({ exercise_id: 'Leg_Extensions', carga: 20 }), serie({ exercise_id: 'esteira', tipo_carga: 'tempo', carga: null, reps: null, minutos: 20 })]),
      treino('2026-10-12', [serie({ carga: 40 }), serie({ exercise_id: 'Leg_Extensions', carga: 25, recorde: true }), serie({ exercise_id: 'Thigh_Abductor', carga: 30 })]),
    ]
    const f = forcaPorExercicio(t, null)
    expect(f.map((x) => [x.exercise_id, x.situacao])).toEqual([['Leg_Extensions', 'subiu'], ['Leg_Press', 'cedo'], ['Thigh_Abductor', 'sem_dados']])
    expect(resumoDoPeriodo(t, f, null)).toEqual({ treinos: 2, recordes: 1, subiram: ['Leg_Extensions'], pararam: [], cairam: [], comparados: 2 })
  })
})

describe('frequência', () => {
  const t = (d: string) => treino(d, [serie()])
  const planos = [{ desde: '2026-11-01', dias_semana: 4 }, { desde: '2026-11-25', dias_semana: 2 }]
  it('semana do começo e a atual aparecem, mas não entram na porcentagem', () => {
    const f = frequencia([t('2026-11-12'), t('2026-11-16'), t('2026-11-18'), t('2026-11-24'), t('2026-11-29'), t('2026-12-07')], planos, null, '2026-12-08')
    expect(f.semanas.map((s) => [s.inicio, s.feitos, s.previstos, s.parcial])).toEqual([
      ['2026-11-09', 1, 4, true],
      ['2026-11-16', 2, 4, false],
      ['2026-11-23', 2, 2, false],
      ['2026-11-30', 0, 2, false], // semana sem treino conta
      ['2026-12-07', 1, 2, true],
    ])
    expect(f.pct).toBe(50) // 4 de 8
  })
  it('sem semana inteira não há porcentagem; sem treino não há semanas', () => {
    expect(frequencia([t('2026-12-01'), t('2026-12-07')], planos, null, '2026-12-08').pct).toBeNull()
    expect(frequencia([], planos, null, '2026-12-08')).toEqual({ semanas: [], pct: null })
  })
  it('treinar mais que o previsto não passa de 100%', () => {
    expect(frequencia([t('2026-11-12'), ...['16', '17', '18', '19', '20'].map((d) => t(`2026-11-${d}`))], [planos[0]!], null, '2026-11-23').pct).toBe(100)
  })
})

describe('séries por músculo', () => {
  const pernas = (d: string, qtd: number) => treino(d, Array.from({ length: qtd }, (_, i) => serie({ exercise_id: 'Leg_Extensions', serie_num: i + 1 })))
  const de = (t: TreinoFeito[], hoje: string) => seriesPorMusculo(t, frequencia(t, [], null, hoje).semanas, catalogo, null)!
  it('média das semanas inteiras, contando a semana sem treino', () => {
    const r = de([pernas('2026-11-11', 9), pernas('2026-11-17', 6), pernas('2026-12-01', 3)], '2026-12-07')
    expect(r.base).toBe('media')
    expect(r.grupos.find((g) => g.grupo === 'quadriceps')!.series).toBe(3) // (6 + 0 + 3) / 3
  })
  it('sem semana inteira, mostra a última semana com treino', () => {
    const r = de([pernas('2026-12-01', 4)], '2026-12-07')
    expect(r).toMatchObject({ base: 'semana', semana: '2026-11-30' })
    expect(r.grupos.find((g) => g.grupo === 'quadriceps')!.series).toBe(4)
  })
  it('sem treino nenhum, nada', () => {
    expect(seriesPorMusculo([], [], catalogo, null)).toBeNull()
  })
})

describe('peso e medidas', () => {
  it('média de 7 dias só com 3 pesagens, usando também as de antes do período', () => {
    const p = [['2026-11-06', 80], ['2026-11-08', 81], ['2026-11-10', 79], ['2026-11-30', 78]].map(([data, peso_kg]) => ({ data: String(data), peso_kg: Number(peso_kg) }))
    expect(curvaDePeso(p, '2026-11-09')).toEqual([
      { data: '2026-11-10', peso_kg: 79, media: 80 },
      { data: '2026-11-30', peso_kg: 78, media: null },
    ])
  })
  it('correção no mesmo dia vale no lugar da primeira', () => {
    const m = [{ data: '2026-11-10', created_at: 'b', v: 2 }, { data: '2026-11-10', created_at: 'a', v: 1 }]
    expect(ultimaDoDia(m).map((x) => x.v)).toEqual([2])
  })
  it('medida só aparece com duas para comparar', () => {
    const m = [
      { data: '2026-10-01', cintura: 90, braco_d: null },
      { data: '2026-11-01', cintura: 88, braco_d: 35 },
      { data: '2026-12-01', cintura: null, braco_d: null },
    ]
    expect(variacaoDasMedidas(m, ['cintura', 'braco_d'], null)).toEqual([
      { campo: 'cintura', antes: 90, agora: 88, data_antes: '2026-10-01', data_agora: '2026-11-01' },
    ])
  })
})
