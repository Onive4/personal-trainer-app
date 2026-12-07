import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// Sem rede: o envio automático não faz nada; o teste envia a fila à mão.
vi.mock('../api/sincronizacao', () => ({ enviarFila: () => Promise.resolve() }))

import { db, type Session, type Slot, type SyncOutboxItem } from '../db/schema'
import { processarFila, type ResultadoEnvio } from '../db/sync'
import { seriesValidas } from '../engine/progression'
import { desfazerSerie, iniciarSessao, planejamento, registrarSerie, sessaoEmAndamento, terminarSessao } from '../features/sessao/registros'
import { fecharPresas, sessoesDaFase } from '../features/sessao/feitas'
import { responderSugestao } from '../features/progresso/registros'
import { programaAtual } from '../features/programa/registros'
import type { SugestaoMotor } from '../engine/plateau'

const U = 'user-1'
const t0 = '2026-11-01T10:00:00.000Z'

function slot(ordem: number, extra: Partial<Slot> = {}): Slot {
  return {
    id: `slot-${ordem}`,
    mesocycle_id: 'meso-1',
    profile_id: U,
    dia: 1,
    ordem,
    exercise_id: `ex-${ordem}`,
    padrao_movimento: 'empurrar_horizontal',
    tipo: 'composto',
    minutos: null,
    series_alvo: 3,
    rep_min: 8,
    rep_max: 12,
    rir_semana: [3, 2, 2, 1, 1, 4],
    substituiu_slot_id: null,
    motivo: '',
    created_at: t0,
    ...extra,
  }
}

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  await db.programs.add({ id: 'prog-1', profile_id: U, nome: 'Corpo inteiro', objetivo: 'hipertrofia', dias_semana: 2, criado_em: t0, ativo: true, updated_at: t0 })
  await db.mesocycles.add({
    id: 'meso-1', program_id: 'prog-1', profile_id: U, numero: 1, semanas: 6, enfase: [], status: 'aprovado',
    diagnostico: { dias: ['Corpo inteiro A', 'Corpo inteiro B'] }, aprovado_em: t0, created_at: t0, updated_at: t0,
  })
  await db.slots.bulkAdd([
    slot(1),
    slot(2, { tipo: 'aerobico', minutos: 15, exercise_id: 'esteira', padrao_movimento: 'aerobico', series_alvo: 1 }),
    slot(3, { dia: 2 }),
  ])
})

const umaSerie = (s: Session) =>
  registrarSerie(s, { slot: { id: 'slot-1' }, exercise_id: 'ex-1', serie_num: 1, tipo_carga: 'kg', carga: 30, placas: null, reps: 10, rir: null, minutos: null })

/** Servidor de mentira que cobra as mesmas regras do Supabase: dono, pai antes do filho, append-only. */
function servidor() {
  const tabelas: Record<string, Map<string, Record<string, unknown>>> = {}
  const t = (n: string) => (tabelas[n] ??= new Map())
  let online = false
  const enviar = async (lote: SyncOutboxItem[]): Promise<ResultadoEnvio> => {
    if (!online) return 'rede'
    for (const item of lote) {
      const p = item.payload
      if (item.operacao === 'update') {
        if (item.tabela === 'set_logs') return 'recusado'
        const atual = t(item.tabela).get(p.id as string)
        if (atual && String(atual.updated_at) < String(p.updated_at)) t(item.tabela).set(p.id as string, { ...atual, ...p })
        continue
      }
      if (item.tabela === 'set_logs' && !t('sessions').has(p.session_id as string)) return 'recusado'
      if (!t(item.tabela).has(p.id as string)) t(item.tabela).set(p.id as string, p)
    }
    return 'ok'
  }
  return { tabelas: t, enviar, ligar: () => (online = true) }
}

describe('treino inteiro em modo avião', () => {
  it('registra tudo sem rede e sincroniza ao voltar o sinal', async () => {
    const plano = await planejamento(U)
    expect(plano).toMatchObject({ dia: 1, semana: 1 })

    const sessao = await iniciarSessao(U, { dia: 1, semana: 1, readiness: { sono: 4, dor: 3, estresse: 4 } })
    const base = { slot: { id: 'slot-1' }, exercise_id: 'ex-1', tipo_carga: 'kg' as const, placas: null, minutos: null }
    const s1 = await registrarSerie(sessao, { ...base, serie_num: 1, carga: 40, reps: 10, rir: 2 })
    await registrarSerie(sessao, { ...base, serie_num: 2, carga: 40, reps: 9, rir: 1 })
    // Errou o peso da primeira: corrige (registro novo, o antigo fica).
    await registrarSerie(sessao, { ...base, serie_num: 1, carga: 42, reps: 10, rir: 2 }, s1)
    // Registrou uma terceira sem querer e desfez.
    const errada = await registrarSerie(sessao, { ...base, serie_num: 3, carga: 40, reps: 1, rir: 0 })
    await desfazerSerie(errada)
    await registrarSerie(sessao, { ...base, serie_num: 3, carga: 40, reps: 8, rir: 0 })
    await registrarSerie(sessao, { slot: { id: 'slot-2' }, exercise_id: 'esteira', serie_num: 1, tipo_carga: 'tempo', carga: null, placas: null, reps: null, rir: null, minutos: 15 })
    await terminarSessao(sessao)

    // Nada saiu do aparelho ainda.
    const srv = servidor()
    await processarFila(srv.enviar)
    expect(await db.sync_outbox.count()).toBe(10) // sessão, mesociclo, 7 séries, fim da sessão

    srv.ligar()
    await processarFila(srv.enviar)
    expect(await db.sync_outbox.count()).toBe(0)

    const sessaoNoServidor = srv.tabelas('sessions').get(sessao.id)!
    expect(sessaoNoServidor.status).toBe('concluida')
    expect(srv.tabelas('mesocycles').size).toBe(0) // só o update foi enviado; o mesociclo já estava lá
    const logs = [...srv.tabelas('set_logs').values()] as unknown as Parameters<typeof seriesValidas>[0]
    expect(logs).toHaveLength(7)
    const validas = seriesValidas(logs)
    expect(validas.map((l) => [l.serie_num, l.carga ?? l.minutos])).toEqual([
      [2, 40],
      [1, 42],
      [3, 40],
      [1, 15],
    ])

    // Próximo treino: dia 2.
    expect(await planejamento(U)).toMatchObject({ dia: 2, semana: 1 })
    expect((await db.mesocycles.get('meso-1'))?.status).toBe('em_andamento')
  })

  it('reenviar a fila não duplica séries', async () => {
    const sessao = await iniciarSessao(U, { dia: 1, semana: 1, readiness: null })
    await registrarSerie(sessao, { slot: { id: 'slot-1' }, exercise_id: 'ex-1', serie_num: 1, tipo_carga: 'kg', carga: 30, placas: null, reps: 10, rir: 2, minutos: null })
    const itens = await db.sync_outbox.toArray()
    const srv = servidor()
    srv.ligar()
    await srv.enviar(itens)
    await srv.enviar(itens) // o app caiu antes de apagar a fila
    expect(srv.tabelas('set_logs').size).toBe(1)
  })
})

describe('treinos que não contam', () => {
  it('terminar sem nenhuma série cancela o treino e não anda a sequência', async () => {
    const s = await iniciarSessao(U, { dia: 1, semana: 1, readiness: null })
    await desfazerSerie(await umaSerie(s))
    expect(await terminarSessao(s)).toBe('abandonada')
    expect(await planejamento(U)).toMatchObject({ dia: 1, semana: 1 })
  })

  it('treino vazio já gravado como concluído (versão antiga) é ignorado', async () => {
    const s = await iniciarSessao(U, { dia: 1, semana: 1, readiness: null })
    await db.sessions.update(s.id, { status: 'concluida' })
    expect(await sessoesDaFase('meso-1')).toEqual([])
    expect(await planejamento(U)).toMatchObject({ dia: 1 })
  })

  it('treino aberto numa fase encerrada some da tela e é fechado com a hora da última série', async () => {
    const comSerie = await iniciarSessao(U, { dia: 1, semana: 1, readiness: null })
    const log = await umaSerie(comSerie)
    const vazio = await iniciarSessao(U, { dia: 2, semana: 1, readiness: null })
    expect(await fecharPresas(U)).toBe(0) // fase em vigor: continua aberto
    await db.mesocycles.update('meso-1', { status: 'concluido' })
    expect(await sessaoEmAndamento(U)).toBeUndefined()
    expect(await fecharPresas(U)).toBe(2)
    expect(await db.sessions.get(comSerie.id)).toMatchObject({ status: 'concluida', terminada_em: log.created_at })
    expect((await db.sessions.get(vazio.id))?.status).toBe('abandonada')
    expect((await db.sync_outbox.toArray()).slice(-2).map((i) => [i.tabela, i.operacao])).toEqual([['sessions', 'update'], ['sessions', 'update']])
  })

  it('fase que ainda não foi baixada não fecha treino nenhum', async () => {
    const s = await iniciarSessao(U, { dia: 1, semana: 1, readiness: null })
    await db.mesocycles.clear()
    expect(await fecharPresas(U)).toBe(0)
    expect((await db.sessions.get(s.id))?.status).toBe('em_andamento')
  })
})

describe('sugestões aceitas (M5)', () => {
  const sug = (p: Partial<SugestaoMotor>): SugestaoMotor => ({
    chave: 'A|slot-1', gatilho: 'A', degrau: 1, tipo: 'faixa_reps', slot_id: 'slot-1', exercise_id: 'ex-1',
    titulo: 'Supino: mudar as repetições', motivo: 'Travou.', dados: { rep_min: 5, rep_max: 8 }, ...p,
  })
  it('aceitar troca a faixa com um slot novo, sem editar o antigo', async () => {
    const meso = (await db.mesocycles.get('meso-1'))!
    await responderSugestao(U, meso, sug({}), true, [])
    const atual = (await programaAtual(U))!
    const dia1 = atual.slots.filter((s) => s.dia === 1)
    expect(dia1.map((s) => [s.ordem, s.rep_min, s.rep_max])).toEqual([[1, 5, 8], [2, 8, 12]])
    expect((await db.slots.get('slot-1'))?.rep_min).toBe(8)
    const fila = (await db.sync_outbox.toArray()).map((i) => i.tabela)
    expect(fila).toEqual(['slots', 'interventions'])
  })
  it('recusar só grava a resposta', async () => {
    const meso = (await db.mesocycles.get('meso-1'))!
    await responderSugestao(U, meso, sug({}), false, [])
    expect((await programaAtual(U))!.slots).toHaveLength(3)
    expect((await db.interventions.toArray())[0]?.status).toBe('recusada')
  })
  it('menos séries vale por uma volta; semana leve adiantada encerra a fase depois de uma volta', async () => {
    const meso = (await db.mesocycles.get('meso-1'))!
    await responderSugestao(U, meso, sug({ chave: 'D|', gatilho: 'D', degrau: null, tipo: 'menos_series', slot_id: null, dados: { volume_pct: 80 } }), true, [])
    expect((await planejamento(U))?.volume_pct).toBe(80)
    const s1 = await iniciarSessao(U, { dia: 1, semana: 1, readiness: null })
    expect(s1.volume_pct).toBe(80)
    await umaSerie(s1)
    await terminarSessao(s1)
    await responderSugestao(U, meso, sug({ chave: 'B|', gatilho: 'B', degrau: null, tipo: 'semana_leve', slot_id: null, dados: {} }), true, [])
    expect(await planejamento(U)).toMatchObject({ semana: 6, faseConcluida: false })
    for (const dia of [2, 1]) {
      const s = await iniciarSessao(U, { dia, semana: 6, readiness: null })
      await umaSerie(s)
      await terminarSessao(s)
    }
    expect((await planejamento(U))?.faseConcluida).toBe(true)
  })
})
