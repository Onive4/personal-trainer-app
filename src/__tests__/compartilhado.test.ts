import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const servidor = vi.hoisted(() => ({ perfil: null as Record<string, unknown> | null, aoBuscar: async () => {} }))
vi.mock('../api/sincronizacao', () => ({ enviarFila: () => Promise.resolve() }))
vi.mock('../api/supabase', () => ({
  supabase: {
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => (await servidor.aoBuscar(), { data: servidor.perfil, error: null }) }) }) }),
  },
}))

import { sincronizarPerfil } from '../api/profiles'
import { db, type PessoaRecebida, type Profile } from '../db/schema'
import type { Exercicio } from '../engine/catalogo'
import { forcaPorExercicio } from '../engine/evolucao'
import { compartilhadosCom, escolhaPendente, guardarCompartilhado, mudarCompartilhamento } from '../features/evolucao/compartilhado'
import { dadosEvolucao, treinosPassados } from '../features/evolucao/registros'

const EU = 'eu'
const ELA = 'outra'
const t0 = '2026-11-02T20:00:00+00:00'

const serie = (id: string, session_id: string, carga: number, created_at: string) => ({
  id, session_id, exercise_id: 'Leg_Press', serie_num: 1, tipo_carga: 'kg' as const, carga, placas: null, reps: 10, minutos: null,
  recorde: false, gym_id: null, maquina_label: null, substitui_id: null, anulada: false, created_at,
})
const sessao = (id: string, data: string) => ({
  id, mesocycle_id: 'm', dia: 1, semana: 1, data_realizada: data, iniciada_em: `${data}T20:00:00+00:00`, terminada_em: `${data}T21:00:00+00:00`, pausas: [],
})
const pessoa = (extra: Partial<PessoaRecebida> = {}): PessoaRecebida => ({
  id: ELA,
  nome: 'Outra Pessoa',
  treinos: {
    sessoes: [sessao('s1', '2026-11-02'), sessao('s2', '2026-11-09'), sessao('vazia', '2026-11-10')],
    series: [serie('l1', 's1', 40, '2026-11-02T20:10:00+00:00'), serie('l2', 's2', 50, '2026-11-09T20:10:00+00:00')],
    fases: [{ id: 'm', semanas: 6, aprovado_em: t0, dias: ['Pernas A'], dias_semana: 3 }],
    plano: [{ exercise_id: 'Leg_Press', series_alvo: 3 }],
  },
  medidas: null,
  ...extra,
})
const perfil = (extra: Partial<Profile> = {}): Profile => ({
  id: EU, nome: 'Eu', sexo: null, data_nascimento: null, altura_cm: null, compartilhar_progresso: false, compartilhar_medidas: false, created_at: t0, ...extra,
})

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()))
  servidor.perfil = null
  servidor.aoBuscar = async () => {}
})

describe('evolução da outra pessoa', () => {
  it('monta os treinos com o que foi liberado, sem tocar nos dados de quem olha', async () => {
    await guardarCompartilhado(EU, [pessoa()])
    const [p] = await compartilhadosCom(EU)
    const t = await treinosPassados(EU, p)
    expect(t.map((x) => [x.id, x.data, x.nome])).toEqual([['s2', '2026-11-09', 'Pernas A'], ['s1', '2026-11-02', 'Pernas A']])
    expect(t[0]!.sessao.esforcos).toBeUndefined()
    expect(forcaPorExercicio(t, null)[0]).toMatchObject({ exercise_id: 'Leg_Press', situacao: 'subiu' })
    expect(await treinosPassados(EU)).toEqual([])
    expect((await Promise.all([db.sessions.count(), db.set_logs.count(), db.measurements.count(), db.sync_outbox.count()])).every((n) => n === 0)).toBe(true)
  })

  it('só peso e medidas: nada de treinos, e vice-versa', async () => {
    const medida = { id: 'x', data: '2026-11-02', peso_kg: 60, pescoco: null, cintura: 70, quadril: null, torax: null, braco_d: null, braco_e: null, coxa_d: null, coxa_e: null, panturrilha: null, created_at: t0 }
    const catalogo = new Map<string, Exercicio>()
    await guardarCompartilhado(EU, [pessoa({ treinos: null, medidas: [medida] })])
    expect(await dadosEvolucao(EU, catalogo, (await compartilhadosCom(EU))[0])).toMatchObject({ treinos: [], planos: [], planejado: null, medidas: [{ peso_kg: 60, bf_estimado: null }] })
    await guardarCompartilhado(EU, [pessoa()])
    const d = await dadosEvolucao(EU, catalogo, (await compartilhadosCom(EU))[0])
    expect([d.treinos.length, d.medidas.length, d.planos]).toEqual([2, 0, [{ desde: '2026-11-02', dias_semana: 3 }]])
  })

  it('quando a pessoa desliga, a cópia some; a de outra conta no mesmo aparelho fica', async () => {
    await guardarCompartilhado(EU, [pessoa()])
    await guardarCompartilhado('terceira', [pessoa()])
    await guardarCompartilhado(EU, [])
    expect(await compartilhadosCom(EU)).toEqual([])
    expect(await compartilhadosCom('terceira')).toHaveLength(1)
  })
})

describe('chaves de compartilhar', () => {
  it('muda só a chave tocada e avisa enquanto não foi enviada', async () => {
    await db.profiles.add(perfil({ compartilhar_progresso: true }))
    expect(await escolhaPendente()).toBe('nao')
    await mudarCompartilhamento(EU, { compartilhar_medidas: true })
    expect(await db.profiles.get(EU)).toMatchObject({ compartilhar_progresso: true, compartilhar_medidas: true })
    const [item] = await db.sync_outbox.toArray()
    expect(item).toMatchObject({ tabela: 'profiles', operacao: 'update', payload: { id: EU, compartilhar_medidas: true } })
    expect(await escolhaPendente()).toBe('esperando')
    await db.sync_outbox.update(item!.id!, { tentativas: 5, status: 'erro' })
    expect(await escolhaPendente()).toBe('erro')
  })

  it('o perfil do servidor não desfaz uma escolha ainda não enviada', async () => {
    await db.profiles.add(perfil({ compartilhar_progresso: true }))
    servidor.perfil = { ...perfil({ compartilhar_progresso: true }) }
    await mudarCompartilhamento(EU, { compartilhar_progresso: false })
    await sincronizarPerfil(EU)
    expect((await db.profiles.get(EU))!.compartilhar_progresso).toBe(false)
  })

  it('nem uma escolha feita e enviada enquanto a resposta vinha', async () => {
    await db.profiles.add(perfil({ compartilhar_progresso: true }))
    servidor.perfil = { ...perfil({ compartilhar_progresso: true }) }
    servidor.aoBuscar = async () => {
      await mudarCompartilhamento(EU, { compartilhar_progresso: false })
      await db.sync_outbox.clear()
    }
    await sincronizarPerfil(EU)
    expect((await db.profiles.get(EU))!.compartilhar_progresso).toBe(false)
  })

  it('sem nada pendente, vale o servidor', async () => {
    servidor.perfil = { ...perfil({ compartilhar_medidas: true }) }
    await sincronizarPerfil(EU)
    expect((await db.profiles.get(EU))!.compartilhar_medidas).toBe(true)
  })
})
