/**
 * Sessão de treino: tudo grava no Dexie e na fila na mesma transação. Nada
 * espera a rede — a fila envia quando der.
 */
import { e1rm, proximoTreino, seriesValidas, tipoRecorde, type Esforco, type ProximoTreino, type Readiness, type TipoCarga, type TipoRecorde } from '../../engine/progression'
import { db, enfileirarSync, type Session, type SetLog, type Slot } from '../../db/schema'
import { enviarFila } from '../../api/sincronizacao'
import { estaPausada } from '../../engine/tempo'
import { hojeSP } from '../../ui/datas'
import { academiaAtiva } from '../academias/registros'
import { programaAtual, type ProgramaAtual } from '../programa/registros'
import { leveDesde, volumePctAtual } from '../progresso/registros'
import { sessoesAbertas, sessoesDaFase } from './feitas'

const agora = () => new Date().toISOString()
const enviar = () => void enviarFila().catch(() => {})

export async function sessaoEmAndamento(userId: string): Promise<Session | undefined> {
  const { atuais } = await sessoesAbertas(userId)
  return atuais.sort((a, b) => b.iniciada_em.localeCompare(a.iniciada_em))[0]
}

export interface Planejamento extends ProximoTreino {
  atual: ProgramaAtual
  nomesDias: string[]
  /** 80 numa semana com séries reduzidas (sugestão aceita). */
  volume_pct: number
}

/** Qual treino vem agora no bloco ativo. */
export async function planejamento(userId: string): Promise<Planejamento | undefined> {
  const atual = await programaAtual(userId)
  if (!atual) return undefined
  const sessoes = await sessoesDaFase(atual.mesociclo.id)
  const dias = new Set(atual.slots.map((s) => s.dia)).size || atual.programa.dias_semana
  return {
    ...proximoTreino(sessoes, dias, atual.mesociclo.semanas, await leveDesde(atual.mesociclo.id)),
    volume_pct: await volumePctAtual(atual.mesociclo.id, dias),
    atual,
    nomesDias: (atual.mesociclo.diagnostico.dias as string[] | undefined) ?? [],
  }
}

export async function iniciarSessao(
  userId: string,
  p: { dia: number; semana: number; readiness: Readiness | null },
): Promise<Session> {
  const atual = await programaAtual(userId)
  if (!atual) throw new Error('Sem treino aprovado.')
  const gym = await academiaAtiva(userId)
  const dias = new Set(atual.slots.map((s) => s.dia)).size || atual.programa.dias_semana
  const volume_pct = await volumePctAtual(atual.mesociclo.id, dias)
  const t = agora()
  const sessao: Session = {
    id: crypto.randomUUID(),
    mesocycle_id: atual.mesociclo.id,
    profile_id: userId,
    dia: p.dia,
    semana: p.semana,
    data_prevista: null,
    data_realizada: hojeSP(),
    readiness: p.readiness,
    status: 'em_andamento',
    trocas: {},
    esforcos: {},
    volume_pct,
    pausas: [],
    gym_id: gym?.id ?? null,
    iniciada_em: t,
    terminada_em: null,
    created_at: t,
    updated_at: t,
  }
  await db.transaction('rw', [db.sessions, db.mesocycles, db.sync_outbox], async () => {
    await db.sessions.add(sessao)
    await enfileirarSync('sessions', 'insert', { ...sessao })
    if (atual.mesociclo.status === 'aprovado') {
      await db.mesocycles.update(atual.mesociclo.id, { status: 'em_andamento', updated_at: t })
      await enfileirarSync('mesocycles', 'update', { id: atual.mesociclo.id, status: 'em_andamento', updated_at: t })
    }
  })
  enviar()
  return sessao
}

async function alterarSessao(sessao: Session, campos: Partial<Pick<Session, 'status' | 'trocas' | 'esforcos' | 'pausas' | 'terminada_em' | 'readiness'>>) {
  const updated_at = agora()
  await db.transaction('rw', [db.sessions, db.sync_outbox], async () => {
    await db.sessions.update(sessao.id, { ...campos, updated_at })
    await enfileirarSync('sessions', 'update', { id: sessao.id, ...campos, updated_at })
  })
  enviar()
}

/** Troca só desta sessão (aparelho ocupado). slug null = volta ao do treino. */
export function trocarHoje(sessao: Session, slotId: string, slug: string | null) {
  const trocas = { ...sessao.trocas }
  if (slug) trocas[slotId] = slug
  else delete trocas[slotId]
  return alterarSessao(sessao, { trocas })
}

/** "Como foi esse exercício?". null apaga a resposta. */
export function avaliarExercicio(sessao: Session, slotId: string, esforco: Esforco | null) {
  const esforcos = { ...(sessao.esforcos ?? {}) }
  if (esforco) esforcos[slotId] = esforco
  else delete esforcos[slotId]
  return alterarSessao(sessao, { esforcos })
}

/** Fecha a pausa em aberto, se houver. */
const semPausaAberta = (sessao: Session, t: string) => (sessao.pausas ?? []).map((p) => (p.ate === null ? { ...p, ate: t } : p))

/** "Pausar": o relógio do treino para até a pessoa continuar ou registrar uma série. */
export function pausarSessao(sessao: Session) {
  if (estaPausada(sessao)) return Promise.resolve()
  return alterarSessao(sessao, { pausas: [...(sessao.pausas ?? []), { de: agora(), ate: null }] })
}

export function continuarSessao(sessao: Session) {
  if (!estaPausada(sessao)) return Promise.resolve()
  return alterarSessao(sessao, { pausas: semPausaAberta(sessao, agora()) })
}

/** Termina o treino. Sem nenhuma série registrada não houve treino: fica como cancelado. */
export async function terminarSessao(sessao: Session): Promise<'concluida' | 'abandonada'> {
  const t = agora()
  const status = seriesValidas(await seriesDaSessao(sessao.id)).length > 0 ? 'concluida' : 'abandonada'
  await alterarSessao(sessao, { status, terminada_em: t, ...(estaPausada(sessao) ? { pausas: semPausaAberta(sessao, t) } : {}) })
  return status
}

/** Treino aberto sem querer: sai do caminho e não conta como feito. */
export function abandonarSessao(sessao: Session) {
  return alterarSessao(sessao, { status: 'abandonada', terminada_em: agora() })
}

export interface DadosSerie {
  slot: Pick<Slot, 'id'>
  exercise_id: string
  serie_num: number
  tipo_carga: TipoCarga
  carga: number | null
  placas: number | null
  reps: number | null
  rir: number | null
  minutos: number | null
}

/** Grava a série (ou a correção de uma, com substitui_id) e já diz se é recorde, e de quê. */
export async function registrarSerie(sessao: Session, d: DadosSerie, substitui?: SetLog): Promise<SetLog & { tipoRecorde: TipoRecorde | null }> {
  const usaCarga = d.tipo_carga === 'kg'
  const usaPlacas = d.tipo_carga === 'placas'
  const tempo = d.tipo_carga === 'tempo'
  const log: SetLog = {
    id: crypto.randomUUID(),
    session_id: sessao.id,
    profile_id: sessao.profile_id,
    slot_id: d.slot.id,
    exercise_id: d.exercise_id,
    serie_num: d.serie_num,
    tipo_carga: d.tipo_carga,
    carga: usaCarga ? (d.carga ?? 0) : null,
    placas: usaPlacas ? (d.placas ?? 0) : null,
    reps: tempo ? null : d.reps,
    rir: tempo ? null : d.rir,
    minutos: tempo ? Math.max(1, d.minutos ?? 1) : null,
    e1rm: usaCarga ? e1rm(d.carga ?? 0, d.reps ?? 0, d.rir) : null,
    recorde: false,
    gym_id: sessao.gym_id,
    maquina_label: null,
    observacao: null,
    substitui_id: substitui?.id ?? null,
    anulada: false,
    created_at: agora(),
  }
  let tipo: TipoRecorde | null = null
  await db.transaction('rw', [db.set_logs, db.sync_outbox], async () => {
    const historico = await db.set_logs.where('[profile_id+exercise_id]').equals([sessao.profile_id, d.exercise_id]).toArray()
    // A série corrigida sai do histórico antes de comparar.
    tipo = tipoRecorde(log, [...historico, log])
    log.recorde = tipo !== null
    await db.set_logs.add(log)
    await enfileirarSync('set_logs', 'insert', { ...log })
  })
  enviar()
  return { ...log, tipoRecorde: tipo }
}

/** Desfazer não apaga: grava um registro que anula o anterior. */
export async function desfazerSerie(alvo: SetLog): Promise<void> {
  const log: SetLog = { ...alvo, id: crypto.randomUUID(), substitui_id: alvo.id, anulada: true, recorde: false, created_at: agora() }
  await db.transaction('rw', [db.set_logs, db.sync_outbox], async () => {
    await db.set_logs.add(log)
    await enfileirarSync('set_logs', 'insert', { ...log })
  })
  enviar()
}

export async function seriesDaSessao(sessionId: string): Promise<SetLog[]> {
  return db.set_logs.where('session_id').equals(sessionId).toArray()
}

/**
 * Séries da última vez que o exercício foi feito, numa sessão anterior.
 * Mapa exercise_id → séries válidas daquela sessão, em ordem.
 */
export async function ultimasVezes(userId: string, exercicios: readonly string[], sessaoAtual: string): Promise<Map<string, SetLog[]>> {
  const r = new Map<string, SetLog[]>()
  for (const ex of new Set(exercicios)) {
    const v = seriesValidas(
      (await db.set_logs.where('[profile_id+exercise_id]').equals([userId, ex]).toArray()).filter((l) => l.session_id !== sessaoAtual),
    )
    const ultima = v.at(-1)
    if (ultima) r.set(ex, v.filter((l) => l.session_id === ultima.session_id).sort((a, b) => a.serie_num - b.serie_num))
  }
  return r
}
