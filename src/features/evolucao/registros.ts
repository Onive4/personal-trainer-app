/** Lê do Dexie o que o motor de evolução precisa. Só leitura; funciona sem sinal. */
import type { Exercicio } from '../../engine/catalogo'
import { ultimaDoDia, type PlanoNoTempo, type TreinoFeito } from '../../engine/evolucao'
import { seriesValidas } from '../../engine/progression'
import { volumeSemanal, type Grupo } from '../../engine/volume'
import { db, type Compartilhado, type Measurement, type Session, type SetLog } from '../../db/schema'
import { hojeSP } from '../../ui/datas'
import { programaAtual } from '../programa/registros'
import { serieRecebida } from './compartilhado'

/** Da outra pessoa não vêm as respostas de esforço. */
type SessaoFeita = NonNullable<Compartilhado['treinos']>['sessoes'][number] & Partial<Pick<Session, 'esforcos'>>

export interface TreinoPassado extends TreinoFeito {
  series: SetLog[]
  sessao: SessaoFeita
  /** "Pernas e glúteos A". */
  nome: string | null
}

/** Treinos concluídos com pelo menos uma série, do mais novo ao mais velho. pessoa = a outra, quando é dela. */
export async function treinosPassados(userId: string, pessoa: Compartilhado | null = null): Promise<TreinoPassado[]> {
  if (pessoa) {
    const t = pessoa.treinos
    return t ? montarTreinos(t.sessoes, t.fases, t.series.map((s) => serieRecebida(pessoa.id, s))) : []
  }
  const [sessoes, mesos, logs] = await Promise.all([
    db.sessions.where('[profile_id+status]').equals([userId, 'concluida']).toArray(),
    db.mesocycles.where('profile_id').equals(userId).toArray(),
    db.set_logs.where('profile_id').equals(userId).toArray(),
  ])
  return montarTreinos(
    sessoes,
    mesos.map((m) => ({ id: m.id, semanas: m.semanas, dias: m.diagnostico.dias as string[] | undefined })),
    logs,
  )
}

function montarTreinos(sessoes: readonly SessaoFeita[], fases: readonly { id: string; semanas: number; dias?: string[] }[], logs: readonly SetLog[]): TreinoPassado[] {
  const meso = new Map(fases.map((m) => [m.id, m]))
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
          nome: m?.dias?.[s.dia - 1] ?? null,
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
  medidas: Omit<Measurement, 'profile_id'>[]
}

/** Trocou de plano duas vezes no mesmo dia? Vale o último aprovado. */
const planosNoTempo = (fases: readonly { aprovado_em: string | null; dias_semana: number | undefined }[]): PlanoNoTempo[] =>
  [...fases]
    .sort((a, b) => (a.aprovado_em ?? '').localeCompare(b.aprovado_em ?? ''))
    .flatMap((f) => (f.aprovado_em && f.dias_semana ? [{ desde: hojeSP(new Date(f.aprovado_em)), dias_semana: f.dias_semana }] : []))

const seriesPedidas = (slots: readonly { exercise_id: string; series_alvo: number }[], catalogo: ReadonlyMap<string, Exercicio>) =>
  volumeSemanal(
    slots.flatMap((s) => {
      const exercicio = catalogo.get(s.exercise_id)
      return exercicio ? [{ exercicio, series: s.series_alvo }] : []
    }),
  )

export async function dadosEvolucao(userId: string, catalogo: ReadonlyMap<string, Exercicio>, pessoa: Compartilhado | null = null): Promise<DadosEvolucao> {
  if (pessoa) {
    const plano = pessoa.treinos?.plano ?? []
    return {
      treinos: await treinosPassados(userId, pessoa),
      planos: planosNoTempo(pessoa.treinos?.fases ?? []),
      planejado: plano.length ? seriesPedidas(plano, catalogo) : null,
      medidas: ultimaDoDia((pessoa.medidas ?? []).map((m) => ({ ...m, bf_estimado: null }))),
    }
  }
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
    planos: planosNoTempo(mesos.map((m) => ({ aprovado_em: m.aprovado_em, dias_semana: dias.get(m.program_id) }))),
    planejado: atual ? seriesPedidas(atual.slots.filter((s) => s.tipo !== 'aerobico'), catalogo) : null,
    medidas: ultimaDoDia(medidas),
  }
}
