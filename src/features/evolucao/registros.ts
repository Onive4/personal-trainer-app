/** Lê do Dexie o que o motor de evolução precisa. Só leitura; funciona sem sinal. */
import type { Exercicio } from '../../engine/catalogo'
import { ultimaDoDia, type PlanoNoTempo, type TreinoFeito } from '../../engine/evolucao'
import { seriesValidas } from '../../engine/progression'
import { volumeSemanal, type Grupo } from '../../engine/volume'
import { db, type Measurement, type Session, type SetLog } from '../../db/schema'
import { hojeSP } from '../../ui/datas'
import { programaAtual } from '../programa/registros'

export interface TreinoPassado extends TreinoFeito {
  series: SetLog[]
  sessao: Session
  /** "Pernas e glúteos A". */
  nome: string | null
}

/** Treinos concluídos com pelo menos uma série, do mais novo ao mais velho. */
export async function treinosPassados(userId: string): Promise<TreinoPassado[]> {
  const [sessoes, mesos, logs] = await Promise.all([
    db.sessions.where('[profile_id+status]').equals([userId, 'concluida']).toArray(),
    db.mesocycles.where('profile_id').equals(userId).toArray(),
    db.set_logs.where('profile_id').equals(userId).toArray(),
  ])
  const meso = new Map(mesos.map((m) => [m.id, m]))
  const porSessao = new Map<string, SetLog[]>()
  for (const l of seriesValidas(logs)) {
    const lista = porSessao.get(l.session_id)
    if (lista) lista.push(l)
    else porSessao.set(l.session_id, [l])
  }
  return sessoes
    .flatMap((s): TreinoPassado[] => {
      const series = porSessao.get(s.id)
      if (!series) return []
      const m = meso.get(s.mesocycle_id)
      return [
        {
          id: s.id,
          // O dia das séries: o treino pode ter sido aberto num dia e feito em outro.
          data: hojeSP(new Date(series[0]!.created_at)),
          leve: !!m && s.semana === m.semanas,
          series,
          sessao: s,
          nome: (m?.diagnostico.dias as string[] | undefined)?.[s.dia - 1] ?? null,
        },
      ]
    })
    .sort((a, b) => b.series[0]!.created_at.localeCompare(a.series[0]!.created_at))
}

export interface DadosEvolucao {
  treinos: TreinoPassado[]
  planos: PlanoNoTempo[]
  /** Séries por semana que o plano em vigor pede em cada músculo. */
  planejado: Record<Grupo, number> | null
  medidas: Measurement[]
}

export async function dadosEvolucao(userId: string, catalogo: ReadonlyMap<string, Exercicio>): Promise<DadosEvolucao> {
  const [treinos, mesos, programas, atual, medidas] = await Promise.all([
    treinosPassados(userId),
    db.mesocycles.where('profile_id').equals(userId).toArray(),
    db.programs.where('profile_id').equals(userId).toArray(),
    programaAtual(userId),
    db.measurements.where('profile_id').equals(userId).toArray(),
  ])
  const dias = new Map(programas.map((p) => [p.id, p.dias_semana]))
  return {
    treinos,
    planos: mesos
      // Trocou de plano duas vezes no mesmo dia? Vale o último aprovado.
      .sort((a, b) => (a.aprovado_em ?? '').localeCompare(b.aprovado_em ?? ''))
      .flatMap((m) => {
        const d = dias.get(m.program_id)
        return m.aprovado_em && d ? [{ desde: hojeSP(new Date(m.aprovado_em)), dias_semana: d }] : []
      }),
    planejado: atual
      ? volumeSemanal(
          atual.slots.flatMap((s) => {
            const exercicio = catalogo.get(s.exercise_id)
            return exercicio && s.tipo !== 'aerobico' ? [{ exercicio, series: s.series_alvo }] : []
          }),
        )
      : null,
    medidas: ultimaDoDia(medidas),
  }
}
