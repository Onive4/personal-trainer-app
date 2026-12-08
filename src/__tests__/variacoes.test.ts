import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../api/sincronizacao', () => ({ enviarFila: () => Promise.resolve() }))

import catalogoJson from '../../data/exercises.pt.json'
import { db, type Anamnese } from '../db/schema'
import type { RespostasAnamnese } from '../engine/anamnese'
import type { Exercicio } from '../engine/catalogo'
import type { SugestaoMotor } from '../engine/plateau'
import type { DiagnosticoFase } from '../engine/revisao'
import { aplicarTrocas, aprovarProposta, chaveSlot, gerarProposta, programaAtual, trocarNaProposta } from '../features/programa/registros'
import { memoriaDoExercicio, responderSugestao } from '../features/progresso/registros'
import { iniciarSessao, registrarSerie, terminarSessao } from '../features/sessao/registros'

const U = 'user-1'
const t0 = '2026-11-01T10:00:00.000Z'
const catalogo = catalogoJson as Exercicio[]
const porSlug = new Map(catalogo.map((e) => [e.slug, e]))

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  const respostas = {
    historico: { meses_treino_continuo: 12, experiencia: '', frequencia_atual: 4, conhecimento: 'alguns' },
    alerta: {},
    contexto: { dias_semana: 5, minutos_sessao: 60 },
    objetivo: { objetivo: 'saude', foco: 'superior', musculos_prioritarios: ['peito'] },
  } as unknown as RespostasAnamnese
  await db.anamneses.add({
    id: 'a1', profile_id: U, versao: 1, respostas, clearance_status: 'liberado', constraints: [], nivel: 'intermediario', objetivo: 'saude', liberacao: null, data: t0,
  } as Anamnese)
  await db.gyms.add({ id: 'g1', profile_id: U, nome: 'Academia', ativa: true, equipamentos: [...new Set(catalogo.map((e) => e.equipamento))], created_at: t0, updated_at: t0 })
})

const aprovar = async () => {
  await gerarProposta(U, catalogo)
  await aprovarProposta(U, catalogo)
  return (await programaAtual(U))!
}

describe('fim de fase', () => {
  it('a próxima fase mantém o principal que evoluiu e muda as variações', async () => {
    const { slots } = await aprovar()
    const principal = slots.find((s) => s.tipo === 'composto')!
    const outro = slots.filter((s) => s.tipo === 'composto' && s.exercise_id !== principal.exercise_id)[0]!
    const revisao = {
      frases: [],
      exercicios: [
        { exercise_id: principal.exercise_id, situacao: 'subiu' },
        { exercise_id: outro.exercise_id, situacao: 'travou' },
      ],
    } as unknown as DiagnosticoFase
    const { proposta } = await gerarProposta(U, catalogo, 0, { revisao, travados: [outro.exercise_id], enfase: ['peito'] })
    const novos = proposta.dias.flatMap((d) => d.slots)
    expect(novos.find((s) => s.exercise_id === principal.exercise_id)!.motivo).toContain('você está evoluindo nele')
    expect(novos.some((s) => s.exercise_id === outro.exercise_id)).toBe(false)
    const antes = new Map(slots.filter((s) => s.tecnica).map((s) => [s.exercise_id, s.tecnica]))
    const mesmos = novos.filter((s) => s.tecnica && antes.has(s.exercise_id))
    expect(mesmos.length).toBeGreaterThan(0)
    for (const s of mesmos) expect(s.tecnica).not.toBe(antes.get(s.exercise_id))
  })
})

describe('do plano ao registro', () => {
  it('a variação do plano aprovado vai para o aparelho e para a fila', async () => {
    const { slots } = await aprovar()
    const com = slots.filter((s) => s.tecnica)
    expect(com.length).toBeGreaterThan(3)
    const fila = (await db.sync_outbox.where('tabela').equals('slots').toArray()).map((i) => i.payload)
    expect(fila.filter((p) => p.tecnica)).toHaveLength(com.length)
    expect(fila.every((p) => 'tecnica' in p)).toBe(true)
  })

  it('trocar o exercício na proposta tira a variação que não cabe nele', async () => {
    const local = await gerarProposta(U, catalogo)
    const s = local.proposta.dias.flatMap((d) => d.slots).find((x) => x.tecnica)!
    await trocarNaProposta(U, s, 'Barbell_Curl')
    const nova = aplicarTrocas((await db.propostas.get(U))!, catalogo).dias.flatMap((d) => d.slots).find((x) => chaveSlot(x) === chaveSlot(s))!
    expect(nova).toMatchObject({ exercise_id: 'Barbell_Curl', tecnica: null })
  })

  it('o último peso acompanha o exercício em outro plano e em outro dia', async () => {
    const { slots } = await aprovar()
    const slot = slots.find((s) => s.dia === 1 && s.tipo === 'composto')!
    const sessao = await iniciarSessao(U, { dia: 1, semana: 1, readiness: null })
    const serie = { slot, exercise_id: slot.exercise_id, tipo_carga: 'kg' as const, carga: 24, placas: null, reps: 10, rir: null, minutos: null }
    await registrarSerie(sessao, { ...serie, serie_num: 1 })
    await registrarSerie(sessao, { ...serie, serie_num: 2, carga: 20, tecnica: 'descida_lenta' })
    await terminarSessao(sessao)

    const novo = await aprovar()
    expect(novo.mesociclo.numero).toBe(2)
    // O plano refeito mantém o exercício que já tem histórico.
    const mesmo = novo.slots.find((s) => s.exercise_id === slot.exercise_id)!
    const m = await memoriaDoExercicio(U, { ...mesmo, dia: 4 } as typeof mesmo, porSlug.get(slot.exercise_id), 'outra', porSlug)
    expect(m.historico).toHaveLength(1)
    expect(m.historico[0]!.melhor.carga).toBe(24)
    expect(m.historico[0]!.series.map((s) => s.tecnica)).toEqual([null, 'descida_lenta'])
    expect(m.progressao!.carga).toBe(24)
    expect(m.parecido).toBeNull()
  })

  it('aceitar a variação no platô cria o exercício novo no plano, sem editar o antigo', async () => {
    const { mesociclo, slots } = await aprovar()
    const antigo = slots.find((s) => s.tipo === 'acessorio' && !s.tecnica)!
    const s: SugestaoMotor = {
      chave: 'A|x', gatilho: 'A', degrau: 0, tipo: 'variar_serie', slot_id: antigo.id, exercise_id: antigo.exercise_id, titulo: 't', motivo: 'm', dados: { tecnica: 'pausa' },
    }
    await responderSugestao(U, mesociclo, s, true, catalogo)
    const vigente = (await programaAtual(U))!.slots.find((x) => x.substituiu_slot_id === antigo.id)!
    expect(vigente).toMatchObject({ tecnica: 'pausa', exercise_id: antigo.exercise_id, rep_min: antigo.rep_min })
    expect((await db.slots.get(antigo.id))!.tecnica ?? null).toBeNull()
  })
})
