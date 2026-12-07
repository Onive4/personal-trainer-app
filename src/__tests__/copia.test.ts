import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../api/sincronizacao', () => ({ enviarFila: () => Promise.resolve() }))

import { analisarCopia, CopiaInvalida, lerCopia, montarCopia, restaurar, TABELAS, type IdsServidor, type Restauracao } from '../db/copia'
import { db } from '../db/schema'
import { processarFila } from '../db/sync'
import { precisaLembrar } from '../features/dados/lembrete'
import { guardarCompartilhado } from '../features/evolucao/compartilhado'
import { treinosPassados } from '../features/evolucao/registros'
import { programaAtual } from '../features/programa/registros'

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const EU = uuid(1)
const NOVA = uuid(2)
const t = (dia: number, hora = 10) => `2026-11-${String(dia).padStart(2, '0')}T${hora}:00:00.000Z`
const [GYM, PROG, MESO, SLOT, SLOT2, SESS, LOG, LOG2] = [10, 11, 12, 13, 14, 15, 17, 16].map(uuid) as [string, string, string, string, string, string, string, string]

async function semear() {
  await db.profiles.add({ id: EU, nome: 'Eu', sexo: 'masculino', data_nascimento: '1990-01-01', altura_cm: 180, compartilhar_progresso: true, created_at: t(1) })
  await db.gyms.add({ id: GYM, profile_id: EU, nome: 'Academia', ativa: true, equipamentos: ['barra'], created_at: t(1), updated_at: t(1) })
  await db.programs.add({ id: PROG, profile_id: EU, nome: 'Plano', objetivo: 'saude', dias_semana: 3, criado_em: t(1), ativo: true, updated_at: t(1) })
  await db.mesocycles.add({ id: MESO, program_id: PROG, profile_id: EU, numero: 1, semanas: 6, enfase: [], status: 'aprovado', diagnostico: { dias: ['Pernas A'], gym_id: GYM }, aprovado_em: t(1), created_at: t(1), updated_at: t(1) })
  const slot = { mesocycle_id: MESO, profile_id: EU, dia: 1, ordem: 1, exercise_id: 'Leg_Press', padrao_movimento: 'x', tipo: 'composto' as const, minutos: null, series_alvo: 3, rep_min: 8, rep_max: 12, rir_semana: [2], motivo: '' }
  await db.slots.bulkAdd([
    { ...slot, id: SLOT, substituiu_slot_id: null, created_at: t(1) },
    { ...slot, id: SLOT2, substituiu_slot_id: SLOT, created_at: t(5) },
  ])
  // Sessão de versão antiga do app: sem volume_pct nem pausas.
  await db.sessions.add({ id: SESS, mesocycle_id: MESO, profile_id: EU, dia: 1, semana: 1, data_prevista: null, data_realizada: '2026-11-02', readiness: null, status: 'concluida', trocas: {}, esforcos: { [SLOT]: 'pesado' }, gym_id: GYM, iniciada_em: t(2), terminada_em: t(2, 11), created_at: t(2), updated_at: t(2) })
  const log = { session_id: SESS, profile_id: EU, slot_id: SLOT, exercise_id: 'Leg_Press', serie_num: 1, tipo_carga: 'kg' as const, placas: null, reps: 10, rir: null, minutos: null, e1rm: null, recorde: false, gym_id: GYM, maquina_label: null, observacao: null, anulada: false }
  await db.set_logs.bulkAdd([
    { ...log, id: LOG, carga: 400, substitui_id: null, created_at: t(2) },
    { ...log, id: LOG2, carga: 40, substitui_id: LOG, created_at: t(2, 11) },
  ])
  await db.measurements.add({ id: uuid(20), profile_id: EU, data: '2026-11-02', peso_kg: 80.5, pescoco: null, cintura: 90, quadril: null, torax: null, braco_d: null, braco_e: null, coxa_d: null, coxa_e: null, panturrilha: null, bf_estimado: null, created_at: t(2) })
  await db.anamneses.add({ id: uuid(21), profile_id: EU, versao: 1, respostas: { a: 1 } as never, clearance_status: 'liberado', constraints: [], nivel: 'iniciante', objetivo: 'saude', liberacao: null, data: t(1) })
}

const limparAparelho = () => Promise.all(db.tables.map((x) => x.clear()))
const salvarTexto = async (id = EU) => JSON.stringify((await montarCopia(id)).copia)
const vazio = () => Object.fromEntries(TABELAS.map((x) => [x, new Set<string>()])) as NonNullable<IdsServidor>
const cheio = async () => Object.fromEntries(await Promise.all(TABELAS.map(async (x) => [x, new Set((await db.table(x).toArray()).map((l: { id: string }) => l.id))]))) as NonNullable<IdsServidor>
async function analisar(texto: string, id: string, servidor: IdsServidor): Promise<Restauracao> {
  const a = await analisarCopia(id, lerCopia(texto), servidor)
  if (!a.ok) throw new Error(a.motivo)
  return a.restauracao
}

beforeEach(async () => {
  await limparAparelho()
  await semear()
})

describe('salvar a cópia', () => {
  it('leva tudo da pessoa e nada de outra', async () => {
    await db.gyms.add({ id: uuid(99), profile_id: NOVA, nome: 'De outra conta', ativa: true, equipamentos: [], created_at: t(1), updated_at: t(1) })
    await guardarCompartilhado(EU, [{ id: NOVA, nome: 'Pessoa Secreta', treinos: null, medidas: [] }])
    const { copia, ignorados } = await montarCopia(EU)
    expect(ignorados).toBe(0)
    expect(copia.tabelas.gyms).toHaveLength(1)
    expect(copia.tabelas.set_logs).toHaveLength(2)
    expect(JSON.stringify(copia)).not.toMatch(/Secreta|outra conta|compartilhar/)
  })

  it('registro estragado fica fora e é contado, sem inutilizar o arquivo', async () => {
    await db.measurements.add({ id: uuid(30), profile_id: EU, data: '2026-11-03' } as never)
    const { copia, ignorados } = await montarCopia(EU)
    expect(ignorados).toBe(1)
    expect(lerCopia(JSON.stringify(copia)).tabelas.measurements).toHaveLength(1)
  })
})

describe('arquivo inválido', () => {
  const motivo = (texto: string) => {
    try {
      lerCopia(texto)
      return 'aceitou'
    } catch (e) {
      return (e as CopiaInvalida).motivo
    }
  }
  it('recusa o que não é do app, o cortado e o adulterado', async () => {
    const texto = await salvarTexto()
    const com = (f: (c: ReturnType<typeof JSON.parse>) => void) => {
      const c = JSON.parse(texto)
      f(c)
      return JSON.stringify(c)
    }
    expect(motivo(texto)).toBe('aceitou')
    expect(motivo('\uFEFF' + texto)).toBe('aceitou')
    expect(motivo('oi')).toBe('invalido')
    expect(motivo('null')).toBe('invalido')
    expect(motivo('{"app":"outro"}')).toBe('invalido')
    expect(motivo(texto.slice(0, -50))).toBe('invalido')
    expect(motivo(com((c) => delete c.tabelas.slots))).toBe('invalido')
    expect(motivo(com((c) => (c.tabelas.set_logs[0].profile_id = NOVA)))).toBe('invalido')
    expect(motivo(com((c) => (c.tabelas.set_logs[0].reps = '10')))).toBe('invalido')
    expect(motivo(com((c) => (c.formato = 2)))).toBe('versao_nova')
  })
})

describe('restaurar', () => {
  it('na mesma conta, com o aparelho e o servidor vazios, volta tudo igual', async () => {
    const antes = (await montarCopia(EU, t(9))).copia
    const texto = JSON.stringify(antes)
    await limparAparelho()
    await db.profiles.add({ id: EU, nome: 'Eu', sexo: null, data_nascimento: null, altura_cm: null, compartilhar_progresso: false, created_at: t(1) })
    const r = await analisar(texto, EU, vazio())
    expect(r.total).toBe(10)
    await restaurar(EU, r)
    expect((await montarCopia(EU, t(9))).copia).toEqual(antes)
    expect((await db.profiles.get(EU))!.compartilhar_progresso).toBe(false)
    expect((await treinosPassados(EU))[0]!.series.map((s) => s.carga)).toEqual([40])
    expect((await programaAtual(EU))!.slots.map((s) => s.id)).toEqual([SLOT2])
  })

  it('envia o pai antes do filho, com as colunas que o servidor exige', async () => {
    const texto = await salvarTexto()
    await limparAparelho()
    await restaurar(EU, await analisar(texto, EU, vazio()))
    const enviados: [string, Record<string, unknown>][] = []
    await processarFila(async (itens) => {
      for (const i of itens) enviados.push([i.tabela, i.payload])
      return 'ok'
    })
    const posicao = (id: string) => enviados.findIndex(([, p]) => p.id === id)
    const ordem = [GYM, PROG, MESO, SLOT, SLOT2, SESS, LOG, LOG2].map(posicao)
    expect(ordem).toEqual([...ordem].sort((a, b) => a - b))
    expect(enviados.find(([, p]) => p.id === SESS)![1]).toMatchObject({ volume_pct: 100, pausas: [] })
  })

  it('duas vezes não duplica nem muda nada', async () => {
    const texto = await salvarTexto()
    const r = await analisar(texto, EU, await cheio())
    expect(r.total).toBe(0)
    await limparAparelho()
    await restaurar(EU, await analisar(texto, EU, vazio()))
    // Ainda na fila, sem ter chegado ao servidor: não é "faltando".
    expect((await analisar(texto, EU, vazio())).total).toBe(0)
    expect((await analisar(texto, EU, null)).total).toBe(0)
  })

  it('só acrescenta: o que foi editado depois da cópia fica', async () => {
    const texto = await salvarTexto()
    await db.gyms.update(GYM, { nome: 'Nome novo' })
    await db.measurements.clear()
    const r = await analisar(texto, EU, null)
    expect(r.total).toBe(1)
    await restaurar(EU, r)
    expect((await db.gyms.get(GYM))!.nome).toBe('Nome novo')
    expect(await db.measurements.count()).toBe(1)
  })

  it('sumiu só do servidor: reenvia a versão do aparelho', async () => {
    const texto = await salvarTexto()
    await db.gyms.update(GYM, { nome: 'Nome novo' })
    const servidor = await cheio()
    servidor.gyms.clear()
    const r = await analisar(texto, EU, servidor)
    expect([r.total, r.locais.gyms.length, r.enviar.gyms[0]!.nome]).toEqual([1, 0, 'Nome novo'])
  })

  it('cópia de outra conta: só entra em conta vazia, confirmada pelo servidor', async () => {
    const texto = await salvarTexto()
    const copia = lerCopia(texto)
    await limparAparelho()
    await db.profiles.add({ id: NOVA, nome: 'Eu', sexo: null, data_nascimento: null, altura_cm: null, compartilhar_progresso: false, created_at: t(1) })
    expect(await analisarCopia(NOVA, copia, null)).toEqual({ ok: false, motivo: 'sem_internet' })
    const ocupado = vazio()
    ocupado.sessions.add(uuid(50))
    expect(await analisarCopia(NOVA, copia, ocupado)).toEqual({ ok: false, motivo: 'outra_conta' })

    await restaurar(NOVA, await analisar(texto, NOVA, vazio()))
    const tudo = await salvarTexto(NOVA)
    // Nenhum id antigo sobra, nem dentro dos campos livres.
    for (const id of [EU, GYM, PROG, MESO, SLOT, SLOT2, SESS, LOG, LOG2]) expect(tudo).not.toContain(id)
    const [treino] = await treinosPassados(NOVA)
    expect(treino!.series.map((s) => s.carga)).toEqual([40])
    expect(treino!.sessao.esforcos![treino!.series[0]!.slot_id!]).toBe('pesado')
    expect((await programaAtual(NOVA))!.slots).toHaveLength(1)
    expect(await db.profiles.get(NOVA)).toMatchObject({ sexo: 'masculino', altura_cm: 180 })
    expect(await analisarCopia(NOVA, copia, vazio())).toEqual({ ok: false, motivo: 'outra_conta' })
  })

  it('academia restaurada não toma o lugar da que está em uso; referência perdida não trava', async () => {
    const c = JSON.parse(await salvarTexto())
    c.tabelas.slots = []
    await limparAparelho()
    await db.gyms.add({ id: uuid(60), profile_id: EU, nome: 'Atual', ativa: true, equipamentos: [], created_at: t(8), updated_at: t(8) })
    await restaurar(EU, await analisar(JSON.stringify(c), EU, null))
    expect((await db.gyms.get(GYM))!.ativa).toBe(false)
    expect((await db.set_logs.get(LOG2))!.slot_id).toBeNull()
  })
})

describe('lembrete mensal', () => {
  const agora = Date.parse('2026-12-31T12:00:00Z')
  const caso = (primeiroTreino: string | null, ultima: string | null = null, dispensado: string | null = null) => precisaLembrar({ primeiroTreino, ultima, dispensado, agora })
  it('só depois de um mês do primeiro treino, da última cópia ou da dispensa', () => {
    expect(caso(null)).toBe(false)
    expect(caso('2026-12-10')).toBe(false)
    expect(caso('2026-11-30')).toBe(true)
    expect(caso('2026-10-01', '2026-12-20T10:00:00Z')).toBe(false)
    expect(caso('2026-10-01', '2026-11-20T10:00:00Z')).toBe(true)
    expect(caso('2026-10-01', '2026-11-20T10:00:00Z', '2026-12-25T10:00:00Z')).toBe(false)
  })
})
