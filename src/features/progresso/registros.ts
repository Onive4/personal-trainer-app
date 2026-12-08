/**
 * Progressão e platô no aparelho: monta o histórico a partir do Dexie, chama o
 * motor (puro) e grava a resposta da pessoa. Aceitar um ajuste cria um slot
 * novo com substituiu_slot_id; nada é editado.
 */
import { contaSegundos, faixaDe, type Exercicio } from '../../engine/catalogo'
import { sugestoesDoMotor, type HistoricoSlot, type SugestaoMotor } from '../../engine/plateau'
import { proximaCarga, regiaoDe, seriesValidas, type SugestaoProgressao, type TreinoDoExercicio } from '../../engine/progression'
import { diagnosticoFase, type DiagnosticoFase } from '../../engine/revisao'
import { alternativas } from '../../engine/substitution'
import { perfilTecnica, tecnicasPossiveis, type Tecnica } from '../../engine/tecnicas'
import { exercicioParecido, ultimosTreinos, type TreinoNoHistorico } from '../../engine/historico'
import { FAIXA_VOLUME, grupoDe, volumeSemanal } from '../../engine/volume'
import { db, enfileirarSync, type Intervention, type Mesocycle, type Session, type SetLog, type Slot } from '../../db/schema'
import { enviarFila } from '../../api/sincronizacao'
import { anamneseAtual } from '../perfil/registros'
import { academiaAtiva } from '../academias/registros'
import { programaAtual } from '../programa/registros'
import { sessoesDaFase } from '../sessao/feitas'

const agora = () => new Date().toISOString()

/** Agrupa as séries válidas por sessão, com o "Como foi?" e se era semana leve. */
function montarTreinos(
  logs: readonly SetLog[],
  sessoes: ReadonlyMap<string, Session>,
  semanasDe: (mesocycleId: string) => number,
): TreinoDoExercicio[] {
  const porSessao = new Map<string, SetLog[]>()
  for (const l of seriesValidas(logs)) porSessao.set(l.session_id, [...(porSessao.get(l.session_id) ?? []), l])
  const r: TreinoDoExercicio[] = []
  for (const [id, series] of porSessao) {
    const s = sessoes.get(id)
    if (!s || s.status === 'abandonada') continue
    // O "Como foi?" é guardado pelo slot em que o exercício foi feito.
    const slotId = series[0]?.slot_id ?? ''
    r.push({
      session_id: id,
      iniciada_em: s.iniciada_em,
      semana: s.semana,
      leve: s.semana === semanasDe(s.mesocycle_id),
      esforco: (s.esforcos ?? {})[slotId] ?? null,
      series: series.sort((a, b) => a.serie_num - b.serie_num),
    })
  }
  return r.sort((a, b) => a.iniciada_em.localeCompare(b.iniciada_em))
}

async function contexto(userId: string) {
  const [sessoes, mesos] = await Promise.all([
    db.sessions.where('profile_id').equals(userId).toArray(),
    db.mesocycles.where('profile_id').equals(userId).toArray(),
  ])
  const semanas = new Map(mesos.map((m) => [m.id, m.semanas]))
  return { sessoes: new Map(sessoes.map((s) => [s.id, s])), semanasDe: (id: string) => semanas.get(id) ?? 0 }
}

export interface MemoriaDoExercicio {
  /** Peso sugerido para hoje, olhando todo o histórico do exercício. */
  progressao: SugestaoProgressao | null
  /** Os últimos 5 treinos, do mais novo ao mais velho. */
  historico: TreinoNoHistorico[]
  /** Só na primeira vez: o que a pessoa usou num exercício parecido. */
  parecido: { nome: string; serie: SetLog } | null
}

/** Tudo o que o app lembra de um exercício, de qualquer dia e de qualquer fase. */
export async function memoriaDoExercicio(
  userId: string,
  slot: Pick<Slot, 'rep_min' | 'rep_max' | 'series_alvo' | 'tipo'>,
  exercicio: Exercicio | undefined,
  sessaoAtual: string,
  porSlug: ReadonlyMap<string, Exercicio>,
): Promise<MemoriaDoExercicio> {
  if (!exercicio || slot.tipo === 'aerobico') return { progressao: null, historico: [], parecido: null }
  const [logs, ctx] = await Promise.all([
    db.set_logs.where('[profile_id+exercise_id]').equals([userId, exercicio.slug]).toArray(),
    contexto(userId),
  ])
  const treinos = montarTreinos(
    logs.filter((l) => l.session_id !== sessaoAtual),
    ctx.sessoes,
    ctx.semanasDe,
  )
  const historico = ultimosTreinos(treinos)
  let parecido: MemoriaDoExercicio['parecido'] = null
  if (historico.length === 0) {
    const todas = seriesValidas(await db.set_logs.where('profile_id').equals(userId).toArray()).filter((l) => l.session_id !== sessaoAtual)
    const p = exercicioParecido(exercicio, todas, porSlug)
    if (p) parecido = { nome: p.exercicio.nome_pt, serie: p.serie }
  }
  const [rep_min, rep_max] = faixaDe(exercicio.slug, slot.rep_min, slot.rep_max)
  const progressao = proximaCarga({
    rep_min,
    rep_max,
    series_alvo: slot.series_alvo,
    regiao: regiaoDe(exercicio.musculo_primario),
    equipamento: exercicio.equipamento,
    segundos: contaSegundos(exercicio.slug),
    historico: treinos,
  })
  return { progressao, historico, parecido }
}

/** Desde quando a semana leve foi adiantada nesta fase (null = não foi). */
export async function leveDesde(mesocycleId: string): Promise<string | null> {
  const iv = await db.interventions.where('mesocycle_id').equals(mesocycleId).toArray()
  return iv.filter((i) => i.status === 'aceita' && i.tipo === 'semana_leve').map((i) => i.created_at).sort()[0] ?? null
}

/** 80 quando há uma semana de séries reduzidas em andamento (gatilho D); senão 100. */
export async function volumePctAtual(mesocycleId: string, diasSemana: number): Promise<number> {
  const iv = await db.interventions.where('mesocycle_id').equals(mesocycleId).toArray()
  const ultima = iv.filter((i) => i.status === 'aceita' && i.tipo === 'menos_series').sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
  if (!ultima) return 100
  const depois = (await sessoesDaFase(mesocycleId)).filter(
    (s) => s.status !== 'abandonada' && s.iniciada_em >= ultima.created_at,
  )
  return depois.length < diasSemana ? Number(ultima.dados.volume_pct ?? 80) : 100
}

/** Histórico de cada slot em vigor nesta fase (o exercício que está nele hoje). */
async function historicosDaFase(userId: string, mesociclo: Mesocycle, slots: readonly Slot[], porSlug: Map<string, Exercicio>) {
  const ctx = await contexto(userId)
  const daFase = new Map([...ctx.sessoes].filter(([, s]) => s.mesocycle_id === mesociclo.id))
  const logs = (await db.set_logs.where('profile_id').equals(userId).toArray()).filter((l) => daFase.has(l.session_id))
  return slots
    .filter((s) => s.tipo !== 'aerobico')
    .map(
      (s): HistoricoSlot => ({
        slot_id: s.id,
        exercise_id: s.exercise_id,
        nome: porSlug.get(s.exercise_id)?.nome_pt ?? s.exercise_id,
        rep_min: s.rep_min,
        rep_max: s.rep_max,
        series_alvo: s.series_alvo,
        segundos: contaSegundos(s.exercise_id),
        // Mesmo exercício neste dia da semana (inclui o slot que ele substituiu).
        treinos: montarTreinos(
          logs.filter((l) => l.exercise_id === s.exercise_id && daFase.get(l.session_id)?.dia === s.dia),
          daFase,
          ctx.semanasDe,
        ),
      }),
    )
}

export interface Sugestoes {
  lista: SugestaoMotor[]
  mesociclo: Mesocycle
}

/** O que o motor sugere agora. Nada muda sem a pessoa aceitar. */
export async function sugestoesAtuais(userId: string, catalogo: readonly Exercicio[]): Promise<Sugestoes | null> {
  const [atual, anamnese, gym] = await Promise.all([programaAtual(userId), anamneseAtual(userId), academiaAtiva(userId)])
  if (!atual) return null
  const { mesociclo, slots } = atual
  const porSlug = new Map(catalogo.map((e) => [e.slug, e]))
  const [historicos, sessoes, intervencoes, leve] = await Promise.all([
    historicosDaFase(userId, mesociclo, slots, porSlug),
    sessoesDaFase(mesociclo.id),
    db.interventions.where('mesocycle_id').equals(mesociclo.id).toArray(),
    leveDesde(mesociclo.id),
  ])
  const dias = new Set(slots.map((s) => s.dia)).size
  const concluidas = sessoes.filter((s) => s.status === 'concluida').length
  const nivel = anamnese?.nivel ?? 'iniciante'
  const volume = volumeSemanal(
    slots.flatMap((s) => {
      const e = porSlug.get(s.exercise_id)
      return e && s.tipo !== 'aerobico' ? [{ exercicio: e, series: s.series_alvo }] : []
    }),
  )
  const lista = sugestoesDoMotor({
    slots: historicos,
    sessoes,
    intervencoes,
    pausado: !!leve || concluidas >= dias * mesociclo.semanas,
    variacao: (slotId) => {
      const s = slots.find((x) => x.id === slotId)
      const e = s && porSlug.get(s.exercise_id)
      if (!e || !anamnese || s.tipo !== 'acessorio' || s.tecnica || s.series_alvo < 2) return null
      const opcoes = tecnicasPossiveis(e, perfilTecnica(anamnese))
      // A menos usada no plano, para variar de verdade.
      const usos = (t: Tecnica) => slots.filter((x) => x.tecnica === t).length
      return [...opcoes].sort((a, b) => usos(a) - usos(b))[0] ?? null
    },
    alternativa: (slotId) => {
      const s = slots.find((x) => x.id === slotId)
      const e = s && porSlug.get(s.exercise_id)
      if (!e || !gym) return null
      const usados = new Set(slots.map((x) => x.exercise_id))
      const alt = alternativas(e, catalogo, { equipamentos: gym.equipamentos, constraints: anamnese?.constraints ?? [], nivel }, 6).find(
        (a) => a.tipo === 'mesmo_padrao' && !usados.has(a.exercicio.slug),
      )
      return alt ? { slug: alt.exercicio.slug, nome: alt.exercicio.nome_pt } : null
    },
    cabemMaisSeries: (slotId) => {
      const s = slots.find((x) => x.id === slotId)
      const g = s && grupoDe(porSlug.get(s.exercise_id)?.musculo_primario ?? '')
      return !!g && volume[g] + 2 <= FAIXA_VOLUME[nivel].max
    },
  })
  return { lista, mesociclo }
}

/** Grava a resposta. Aceitar um ajuste de exercício cria o slot novo na mesma transação. */
export async function responderSugestao(userId: string, mesociclo: Mesocycle, s: SugestaoMotor, aceita: boolean, catalogo: readonly Exercicio[]) {
  const t = agora()
  const antigo = s.slot_id ? await db.slots.get(s.slot_id) : undefined
  let novo: Slot | null = null
  if (aceita && antigo && (s.tipo === 'variar_serie' || s.tipo === 'faixa_reps' || s.tipo === 'trocar_exercicio' || s.tipo === 'mais_series')) {
    const ex = s.tipo === 'trocar_exercicio' ? catalogo.find((e) => e.slug === s.dados.exercise_id) : undefined
    novo = {
      ...antigo,
      id: crypto.randomUUID(),
      substituiu_slot_id: antigo.id,
      created_at: t,
      motivo: `${s.titulo} — ${s.motivo}`,
      ...(s.tipo === 'variar_serie' ? { tecnica: s.dados.tecnica as Tecnica } : {}),
      ...(s.tipo === 'faixa_reps' ? { rep_min: Number(s.dados.rep_min), rep_max: Number(s.dados.rep_max) } : {}),
      ...(s.tipo === 'mais_series' ? { series_alvo: Math.min(10, Number(s.dados.series_alvo)) } : {}),
      ...(ex ? { exercise_id: ex.slug, padrao_movimento: ex.padrao_movimento } : {}),
    }
  }
  const iv: Intervention = {
    id: crypto.randomUUID(),
    profile_id: userId,
    mesocycle_id: mesociclo.id,
    slot_id: s.slot_id,
    novo_slot_id: novo?.id ?? null,
    exercise_id: s.exercise_id,
    gatilho: s.gatilho,
    degrau: s.degrau,
    tipo: s.tipo,
    status: aceita ? 'aceita' : 'recusada',
    titulo: s.titulo,
    motivo: s.motivo,
    dados: s.dados,
    created_at: t,
  }
  await db.transaction('rw', [db.slots, db.interventions, db.sync_outbox], async () => {
    if (novo) {
      await db.slots.add(novo)
      await enfileirarSync('slots', 'insert', { ...novo })
    }
    await db.interventions.add(iv)
    await enfileirarSync('interventions', 'insert', { ...iv })
  })
  void enviarFila().catch(() => {})
}

/** Diagnóstico da fase atual (seção 9). */
export async function diagnosticoAtual(userId: string, catalogo: readonly Exercicio[]): Promise<DiagnosticoFase | null> {
  const atual = await programaAtual(userId)
  if (!atual) return null
  const { mesociclo, slots } = atual
  const porSlug = new Map(catalogo.map((e) => [e.slug, e]))
  const todos = await db.slots.where('mesocycle_id').equals(mesociclo.id).toArray()
  const [historicos, sessoes, medidas] = await Promise.all([
    // Inclui slots substituídos: a evolução da fase toda.
    historicosDaFase(userId, mesociclo, todos, porSlug),
    sessoesDaFase(mesociclo.id),
    db.measurements.where('profile_id').equals(userId).toArray(),
  ])
  const feitas = sessoes.filter((s) => s.status === 'concluida')
  const ids = new Set(feitas.map((s) => s.id))
  const logs = (await db.set_logs.where('profile_id').equals(userId).toArray()).filter((l) => ids.has(l.session_id))
  const dias = new Set(slots.map((s) => s.dia)).size
  const inicio = mesociclo.aprovado_em ?? mesociclo.created_at
  return diagnosticoFase({
    slots: historicos,
    catalogo,
    sessoes_feitas: feitas.length,
    sessoes_previstas: dias * mesociclo.semanas,
    series_planejadas: slots.filter((s) => s.tipo !== 'aerobico').reduce((t, s) => t + s.series_alvo, 0) * mesociclo.semanas,
    logs,
    pesos: medidas.filter((m) => m.data >= inicio.slice(0, 10)).map((m) => ({ data: m.data, peso_kg: m.peso_kg })),
  })
}

/** Ajustes aceitos nesta fase, do mais novo ao mais velho: o histórico de por que o treino mudou. */
export async function mudancasDaFase(mesocycleId: string): Promise<Intervention[]> {
  const iv = await db.interventions.where('mesocycle_id').equals(mesocycleId).toArray()
  return iv.filter((i) => i.status === 'aceita').sort((a, b) => b.created_at.localeCompare(a.created_at))
}
