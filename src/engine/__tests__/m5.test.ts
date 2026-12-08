import { describe, expect, it } from 'vitest'
import {
  gatilhoA,
  gatilhoB,
  gatilhoC,
  novaFaixa,
  sugestoesDoMotor,
  type EntradaPlato,
  type HistoricoSlot,
  type IntervencaoPassada,
} from '../plateau'
import { proximaCarga, proximoTreino, seriesNaSemana, slotsVigentes, type SerieBase, type TreinoDoExercicio } from '../progression'
import { diagnosticoFase, enfaseDaProximaFase } from '../revisao'
import type { Exercicio } from '../catalogo'

let n = 0
const dia = (i: number) => `2026-11-${String(1 + i).padStart(2, '0')}T10:00:00.000Z`

/** Um treino com as séries [peso, reps] em kg. */
function treino(i: number, series: [number, number][], extra: Partial<TreinoDoExercicio> = {}): TreinoDoExercicio {
  const session_id = `s${i}`
  return {
    session_id,
    iniciada_em: dia(i),
    semana: Math.floor(i / 2) + 1,
    leve: false,
    esforco: 'na_medida',
    series: series.map(
      ([carga, reps], k): SerieBase => ({
        id: `l${++n}`,
        session_id,
        exercise_id: 'supino',
        serie_num: k + 1,
        tipo_carga: 'kg',
        carga,
        placas: null,
        reps,
        rir: null,
        minutos: null,
        gym_id: 'g',
        maquina_label: null,
        substitui_id: null,
        anulada: false,
        created_at: dia(i),
      }),
    ),
    ...extra,
  }
}
const tres = (carga: number, reps: number): [number, number][] => [
  [carga, reps],
  [carga, reps],
  [carga, reps],
]
const slotBase = { rep_min: 8, rep_max: 12, series_alvo: 3, regiao: 'superior' as const, equipamento: 'banco_reto_halteres' }

describe('dupla progressão (seção 7)', () => {
  it('todas as séries no topo da faixa → sobe o peso e volta ao mínimo', () => {
    const s = proximaCarga({ ...slotBase, historico: [treino(0, tres(14, 12))] })
    expect(s).toMatchObject({ acao: 'subir', carga: 16, reps: 8 })
    expect(s?.titulo).toBe('Hoje: 16 kg (+2 kg)')
  })
  it('pernas com barra ou máquina sobem 4 kg; placas sobem 1', () => {
    expect(proximaCarga({ ...slotBase, regiao: 'inferior', equipamento: 'leg_press', historico: [treino(0, tres(80, 12))] })?.carga).toBe(84)
    const placas = treino(0, tres(0, 12))
    placas.series.forEach((x) => Object.assign(x, { tipo_carga: 'placas', carga: null, placas: 6 }))
    expect(proximaCarga({ ...slotBase, historico: [placas] })).toMatchObject({ acao: 'subir', placas: 7 })
  })
  it('chegou ao topo mas achou pesado → repete o peso', () => {
    expect(proximaCarga({ ...slotBase, historico: [treino(0, tres(14, 12), { esforco: 'pesado' })] })).toMatchObject({ acao: 'manter', carga: 14 })
  })
  it('dentro da faixa → mesmo peso, uma repetição a mais', () => {
    const s = proximaCarga({ ...slotBase, historico: [treino(0, [[14, 10], [14, 9], [14, 9]])] })
    expect(s).toMatchObject({ acao: 'mais_reps', carga: 14, reps: 10 })
  })
  it('abaixo do mínimo mantém; repetindo, baixa cerca de 10%', () => {
    const t1 = treino(0, [[20, 7], [20, 6], [20, 6]])
    expect(proximaCarga({ ...slotBase, historico: [t1] })).toMatchObject({ acao: 'manter', carga: 20 })
    const t2 = treino(1, [[20, 7], [20, 7], [20, 6]])
    expect(proximaCarga({ ...slotBase, historico: [t1, t2] })).toMatchObject({ acao: 'reduzir', carga: 18 })
  })
  it('ignora a semana leve e não sugere na primeira vez', () => {
    const normal = treino(0, tres(14, 12))
    const leve = treino(1, tres(10, 8), { leve: true })
    expect(proximaCarga({ ...slotBase, historico: [normal, leve] })?.carga).toBe(16)
    expect(proximaCarga({ ...slotBase, historico: [] })).toBeNull()
  })
})

describe('gatilhos de platô', () => {
  it('cenário 4: força parada 4 treinos com esforço → gatilho A, degrau 1 (troca de faixa)', () => {
    const treinos = [0, 1, 2, 3].map((i) => treino(i, [[40, 10], [40, 10], [40, 9]]))
    expect(gatilhoA(treinos)).toBe(true)
    const sug = sugestoesDoMotor(entrada([historico(treinos)]))
    expect(sug).toHaveLength(1)
    expect(sug[0]).toMatchObject({ gatilho: 'A', degrau: 1, tipo: 'faixa_reps', dados: { rep_min: 5, rep_max: 8 } })
  })
  it('achou "Leve" não é platô: a pessoa não se esforçou', () => {
    const treinos = [0, 1, 2, 3].map((i) => treino(i, tres(40, 10), { esforco: 'leve' }))
    expect(gatilhoA(treinos)).toBe(false)
  })
  it('cenário 5: força caindo 7% com esforço mantido → gatilho B, semana leve adiantada', () => {
    const treinos = [treino(0, tres(40, 10)), treino(1, tres(40, 9)), treino(2, tres(38, 9))]
    expect(gatilhoB(treinos)).toBe(true)
    const sug = sugestoesDoMotor(entrada([historico(treinos)]))
    expect(sug.map((s) => [s.gatilho, s.tipo])).toEqual([['B', 'semana_leve']])
  })
  it('cenário 6: prontidão baixa 3 treinos seguidos → menos séries, sem concluir platô', () => {
    const treinos = [0, 1, 2, 3].map((i) => treino(i, tres(40, 10)))
    const sessoes = [1, 2, 3].map((i) => ({ iniciada_em: dia(i), status: 'concluida', readiness: { sono: 2, dor: 2, estresse: 2 } }))
    const sug = sugestoesDoMotor({ ...entrada([historico(treinos)]), sessoes })
    expect(sug).toHaveLength(1)
    expect(sug[0]).toMatchObject({ gatilho: 'D', tipo: 'menos_series', dados: { volume_pct: 80 } })
    expect(seriesNaSemana(3, 2, 6, 80)).toBe(2)
    expect(seriesNaSemana(5, 2, 6, 80)).toBe(4)
  })
  it('gatilho C: volume igual por 2 semanas', () => {
    const treinos = [treino(0, tres(40, 10)), treino(2, tres(40, 10)), treino(3, tres(40, 10))]
    expect(gatilhoC(treinos)).toBe(true)
  })
  it('sobe a escada: depois da troca de faixa, troca de exercício', () => {
    const treinos = [4, 5, 6, 7].map((i) => treino(i, tres(30, 6)))
    const h = { ...historico(treinos), slot_id: 'novo' }
    const ajuste: IntervencaoPassada = { slot_id: 'velho', novo_slot_id: 'novo', gatilho: 'A', tipo: 'faixa_reps', status: 'aceita', created_at: dia(3) }
    const sug = sugestoesDoMotor({ ...entrada([h]), intervencoes: [ajuste] })
    expect(sug[0]).toMatchObject({ degrau: 2, tipo: 'trocar_exercicio', dados: { exercise_id: 'supino_maquina' } })
  })
  it('só conta treinos depois do último ajuste aceito', () => {
    const treinos = [0, 1, 2, 3].map((i) => treino(i, tres(40, 10)))
    const h = { ...historico(treinos), slot_id: 'novo' }
    const ajuste: IntervencaoPassada = { slot_id: 'velho', novo_slot_id: 'novo', gatilho: 'A', tipo: 'faixa_reps', status: 'aceita', created_at: dia(2) }
    expect(sugestoesDoMotor({ ...entrada([h]), intervencoes: [ajuste] })).toEqual([])
  })
  it('recusada não volta até haver um treino novo', () => {
    const treinos = [0, 1, 2, 3].map((i) => treino(i, tres(40, 10)))
    const recusa: IntervencaoPassada = { slot_id: 'slot-1', novo_slot_id: null, gatilho: 'A', tipo: 'faixa_reps', status: 'recusada', created_at: dia(3) + 'x' }
    expect(sugestoesDoMotor({ ...entrada([historico(treinos)]), intervencoes: [recusa] })).toEqual([])
    const maisUm = [...treinos, treino(4, tres(40, 10))]
    expect(sugestoesDoMotor({ ...entrada([historico(maisUm)]), intervencoes: [recusa] })).toHaveLength(1)
  })
  it('sem alternativa e sem espaço para séries, vai direto à semana leve', () => {
    const treinos = [4, 5, 6, 7].map((i) => treino(i, tres(30, 6)))
    const h = { ...historico(treinos), slot_id: 'novo' }
    const ajuste: IntervencaoPassada = { slot_id: 'velho', novo_slot_id: 'novo', gatilho: 'A', tipo: 'faixa_reps', status: 'aceita', created_at: dia(3) }
    const sug = sugestoesDoMotor({ ...entrada([h]), intervencoes: [ajuste], alternativa: () => null, cabemMaisSeries: () => false })
    expect(sug[0]).toMatchObject({ degrau: 4, tipo: 'semana_leve' })
  })
  it('faixas', () => {
    expect(novaFaixa(8, 12)).toEqual([5, 8])
    expect(novaFaixa(10, 15)).toEqual([7, 10])
    expect(novaFaixa(5, 8)).toEqual([8, 12])
  })
})

describe('fase e slots', () => {
  it('semana leve adiantada: as próximas sessões são leves e a fase acaba após uma volta', () => {
    const s = (d: number, i: number) => ({ dia: d, semana: 2, status: 'concluida' as const, iniciada_em: dia(i) })
    const antes = [s(1, 0), s(2, 1), s(3, 2)]
    expect(proximoTreino(antes, 3, 6, dia(2) + 'z')).toEqual({ dia: 1, semana: 6, faseConcluida: false })
    const depois = [...antes, s(1, 3), s(2, 4), s(3, 5)]
    expect(proximoTreino(depois, 3, 6, dia(2) + 'z').faseConcluida).toBe(true)
  })
  it('slot substituído sai do treino', () => {
    const v = slotsVigentes([
      { id: 'a', substituiu_slot_id: null },
      { id: 'b', substituiu_slot_id: 'a' },
      { id: 'c', substituiu_slot_id: null },
    ])
    expect(v.map((x) => x.id)).toEqual(['b', 'c'])
  })
})

describe('revisão da fase', () => {
  const catalogo = [
    { slug: 'supino', musculo_primario: 'peito', padrao_movimento: 'empurrar_horizontal' },
    { slug: 'rosca', musculo_primario: 'biceps', padrao_movimento: 'flexao_cotovelo' },
  ] as Exercicio[]
  it('mostra o que subiu, o que travou e a ênfase da próxima fase', () => {
    const subiu = historico([treino(0, tres(40, 10)), treino(2, tres(42, 10)), treino(4, tres(44, 10)), treino(6, tres(46, 10))])
    const travou = {
      ...historico([treino(1, tres(12, 10)), treino(3, tres(12, 10)), treino(5, tres(12, 10)), treino(7, tres(12, 10))]),
      slot_id: 'slot-2',
      exercise_id: 'rosca',
      nome: 'Rosca',
    }
    const d = diagnosticoFase({
      slots: [subiu, travou],
      catalogo,
      sessoes_feitas: 10,
      sessoes_previstas: 12,
      series_planejadas: 72,
      logs: [],
      pesos: [
        { data: '2026-11-01', peso_kg: 82 },
        { data: '2026-12-10', peso_kg: 80.5 },
      ],
    })
    expect(d.aderencia_pct).toBe(83)
    expect(d.musculos_progrediram).toEqual(['peito'])
    expect(d.musculos_travaram).toEqual(['biceps'])
    expect(d.exercicios_travados).toEqual(['rosca'])
    expect(d.peso).toEqual({ inicio: 82, fim: 80.5 })
    expect(d.frases[0]).toBe('Você fez 10 de 12 treinos previstos (83%).')
    expect(enfaseDaProximaFase(d.musculos_travaram, ['gluteos', 'peito', 'quadriceps'])).toEqual(['gluteos', 'peito', 'quadriceps', 'biceps'])
  })
})

function historico(treinos: TreinoDoExercicio[]): HistoricoSlot {
  return { slot_id: 'slot-1', exercise_id: 'supino', nome: 'Supino', rep_min: 8, rep_max: 12, series_alvo: 3, treinos }
}

function entrada(slots: HistoricoSlot[]): EntradaPlato {
  return {
    slots,
    sessoes: slots.flatMap((s) => s.treinos.map((t) => ({ iniciada_em: t.iniciada_em, status: 'concluida', readiness: null }))),
    intervencoes: [],
    alternativa: () => ({ slug: 'supino_maquina', nome: 'Supino na máquina' }),
    cabemMaisSeries: () => true,
    pausado: false,
  }
}
