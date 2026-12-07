/**
 * Quais treinos contam. Dois cuidados que a lista de sessões sozinha não dá:
 * treino terminado sem nenhuma série não foi feito, e treino aberto de uma fase
 * que já acabou não pode aparecer no lugar do treino novo.
 */
import { seriesValidas } from '../../engine/progression'
import { db, enfileirarSync, type Session } from '../../db/schema'

const temSerie = async (sessionId: string) => seriesValidas(await db.set_logs.where('session_id').equals(sessionId).toArray()).length > 0

/** Tira as sessões concluídas sem nenhuma série válida. As outras ficam como estão. */
export async function semVazias(sessoes: readonly Session[]): Promise<Session[]> {
  const ok = await Promise.all(sessoes.map(async (s) => s.status !== 'concluida' || (await temSerie(s.id))))
  return sessoes.filter((_, i) => ok[i])
}

export async function sessoesDaFase(mesocycleId: string): Promise<Session[]> {
  return semVazias(await db.sessions.where('mesocycle_id').equals(mesocycleId).toArray())
}

/** Sessões abertas, separadas entre as da fase em vigor e as de fases já encerradas. */
export async function sessoesAbertas(userId: string): Promise<{ atuais: Session[]; presas: Session[] }> {
  const abertas = await db.sessions.where('[profile_id+status]').equals([userId, 'em_andamento']).toArray()
  const mesos = await db.mesocycles.bulkGet(abertas.map((s) => s.mesocycle_id))
  // Só quando a fase está aqui e encerrada: fase que ainda não foi baixada não prova nada.
  const presa = (i: number) => mesos[i]?.status === 'concluido'
  return { atuais: abertas.filter((_, i) => !presa(i)), presas: abertas.filter((_, i) => presa(i)) }
}

/**
 * Fecha os treinos que ficaram abertos numa fase encerrada. Com séries, vale
 * como feito, com a hora da última série; sem séries, como cancelado.
 */
export async function fecharPresas(userId: string): Promise<number> {
  return db.transaction('rw', [db.sessions, db.mesocycles, db.set_logs, db.sync_outbox], async () => {
    const { presas } = await sessoesAbertas(userId)
    for (const s of presas) {
      const updated_at = new Date().toISOString()
      const ultima = seriesValidas(await db.set_logs.where('session_id').equals(s.id).toArray()).at(-1)
      const terminada_em = ultima?.created_at ?? updated_at
      const campos = {
        status: ultima ? ('concluida' as const) : ('abandonada' as const),
        terminada_em,
        ...(s.pausas?.some((p) => p.ate === null) ? { pausas: s.pausas.map((p) => ({ ...p, ate: p.ate ?? updated_at })) } : {}),
        updated_at,
      }
      await db.sessions.update(s.id, campos)
      await enfileirarSync('sessions', 'update', { id: s.id, ...campos })
    }
    return presas.length
  })
}
