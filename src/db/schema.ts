import Dexie, { type EntityTable, type Table } from 'dexie'
import type {
  ClearanceStatus,
  Constraint,
  LiberacaoMedica,
  Nivel,
  Objetivo,
  RespostasAnamnese,
  Sexo,
} from '../engine/anamnese'
import type { PropostaMesociclo } from '../engine/builder'
import type { DiagnosticoFase } from '../engine/revisao'
import type { Esforco, Readiness, TipoCarga } from '../engine/progression'
import type { Tecnica } from '../engine/tecnicas'
import type { Pausa } from '../engine/tempo'

export type { Sexo }

export interface Profile {
  id: string
  nome: string
  sexo: Sexo | null
  data_nascimento: string | null // ISO 8601 (AAAA-MM-DD)
  altura_cm: number | null
  /** Mostra os treinos à outra pessoa. */
  compartilhar_progresso: boolean
  /** Mostra peso e medidas. Perfil baixado antes do M7: ausente = não. */
  compartilhar_medidas?: boolean
  created_at: string
}

export type OperacaoSync = 'insert' | 'update' | 'upsert'
export type StatusSync = 'pendente' | 'enviando' | 'erro'

export interface Anamnese {
  id: string
  profile_id: string
  versao: number
  respostas: RespostasAnamnese
  clearance_status: ClearanceStatus
  constraints: Constraint[]
  nivel: Nivel
  objetivo: Objetivo
  liberacao: LiberacaoMedica | null
  data: string // ISO 8601
}

/** Circunferências em cm. Correção = registro novo; nada é editado. */
export interface Measurement {
  id: string
  profile_id: string
  data: string // AAAA-MM-DD
  peso_kg: number
  pescoco: number | null
  cintura: number | null
  quadril: number | null
  torax: number | null
  braco_d: number | null
  braco_e: number | null
  coxa_d: number | null
  coxa_e: number | null
  panturrilha: number | null
  bf_estimado: number | null
  created_at: string
}

export interface NutritionTarget {
  id: string
  profile_id: string
  data: string // AAAA-MM-DD
  tmb: number
  tdee: number
  kcal_alvo: number
  proteina_g: number
  gordura_g: number
  carbo_g: number
  objetivo: Objetivo
  peso_alvo_semana_pct: number
  motivo: string
  created_at: string
}

/** Anamnese em andamento: o progresso de cada etapa fica salvo só no aparelho. */
export interface RascunhoAnamnese {
  profile_id: string
  etapa: number
  respostas: Partial<RespostasAnamnese>
  atualizado_em: string
}

/** Academia com a lista de equipamentos (chaves de data/equipamentos.json). */
export interface Gym {
  id: string
  profile_id: string
  nome: string
  ativa: boolean
  equipamentos: string[]
  created_at: string
  updated_at: string
}

export interface Program {
  id: string
  profile_id: string
  nome: string
  objetivo: Objetivo
  dias_semana: number
  criado_em: string
  ativo: boolean
  updated_at: string
}

export type StatusMesociclo = 'proposto' | 'aprovado' | 'em_andamento' | 'concluido'

export interface Mesocycle {
  id: string
  program_id: string
  profile_id: string
  numero: number
  semanas: number
  enfase: string[]
  status: StatusMesociclo
  diagnostico: Record<string, unknown>
  aprovado_em: string | null
  created_at: string
  updated_at: string
}

export interface Slot {
  id: string
  mesocycle_id: string
  profile_id: string
  dia: number
  ordem: number
  exercise_id: string
  padrao_movimento: string
  tipo: 'composto' | 'acessorio' | 'aerobico'
  /** Só no aeróbico. */
  minutos: number | null
  series_alvo: number
  rep_min: number
  rep_max: number
  rir_semana: number[]
  substituiu_slot_id: string | null
  /** Variação pedida na última série. Planos antigos: ausente = série normal. */
  tecnica?: Tecnica | null
  motivo: string
  created_at: string
}

/** Proposta de bloco ainda não aprovada: fica só no aparelho. */
export interface PropostaLocal {
  profile_id: string
  variante: number
  proposta: PropostaMesociclo
  /** Trocas feitas à mão: "dia-ordem" → slug do exercício escolhido. */
  trocas: Record<string, string>
  gym_id: string
  anamnese_id: string
  gerada_em: string
  /** VERSAO_MOTOR de quando foi gerada: proposta de motor antigo é refeita ao abrir. */
  motor?: number
  /** Proposta de próxima fase (seção 9): o diagnóstico e o que ele mudou na montagem. */
  fase?: { revisao: DiagnosticoFase; travados: string[]; enfase: string[] }
}

export type StatusSessao = 'em_andamento' | 'concluida' | 'abandonada'

/** Um treino feito (ou em andamento). Editável: readiness, status, trocas, esforcos, pausas, terminada_em. */
export interface Session {
  id: string
  mesocycle_id: string
  profile_id: string
  dia: number
  semana: number
  data_prevista: string | null
  data_realizada: string // AAAA-MM-DD
  readiness: Readiness | null
  status: StatusSessao
  /** Troca só desta sessão: slot_id → slug. */
  trocas: Record<string, string>
  /** "Como foi?" de cada exercício: slot_id → resposta. */
  esforcos: Record<string, Esforco>
  /** 80 numa semana com séries reduzidas (gatilho D). Sessões antigas: ausente = 100. */
  volume_pct?: number
  /** Pausas pedidas na tela do treino. Sessões antigas: ausente = nenhuma. */
  pausas?: Pausa[]
  gym_id: string | null
  iniciada_em: string
  terminada_em: string | null
  created_at: string
  updated_at: string
}

/** Série registrada. Append-only: correção = registro novo com substitui_id. */
export interface SetLog {
  id: string
  session_id: string
  profile_id: string
  slot_id: string | null
  exercise_id: string
  serie_num: number
  tipo_carga: TipoCarga
  carga: number | null
  placas: number | null
  reps: number | null
  rir: number | null
  minutos: number | null
  e1rm: number | null
  recorde: boolean
  gym_id: string | null
  maquina_label: string | null
  observacao: string | null
  substitui_id: string | null
  anulada: boolean
  /** Variação feita nesta série. Registros antigos: ausente = série normal. */
  tecnica?: Tecnica | null
  created_at: string
}

export type GatilhoPlato = 'A' | 'B' | 'C' | 'D'
export type TipoIntervencao = 'variar_serie' | 'faixa_reps' | 'trocar_exercicio' | 'mais_series' | 'semana_leve' | 'menos_series'

/** Resposta a uma sugestão do motor (seção 8). Append-only. */
export interface Intervention {
  id: string
  profile_id: string
  mesocycle_id: string
  slot_id: string | null
  novo_slot_id: string | null
  exercise_id: string | null
  gatilho: GatilhoPlato
  degrau: number | null
  tipo: TipoIntervencao
  status: 'aceita' | 'recusada'
  titulo: string
  motivo: string
  dados: Record<string, unknown>
  created_at: string
}

/** O que a função progresso_compartilhado() devolve de cada pessoa. null = não liberado. */
export interface PessoaRecebida {
  id: string
  nome: string
  treinos: {
    sessoes: Pick<Session, 'id' | 'mesocycle_id' | 'dia' | 'semana' | 'data_realizada' | 'iniciada_em' | 'terminada_em' | 'pausas'>[]
    series: Omit<SetLog, 'profile_id' | 'slot_id' | 'rir' | 'e1rm' | 'observacao'>[]
    fases: { id: string; semanas: number; aprovado_em: string | null; dias: string[]; dias_semana: number }[]
    plano: Pick<Slot, 'exercise_id' | 'series_alvo'>[]
  } | null
  medidas: Omit<Measurement, 'profile_id' | 'bf_estimado'>[] | null
}

/** Cópia do que a outra pessoa liberou. para = quem está olhando, neste aparelho. */
export interface Compartilhado extends PessoaRecebida {
  para: string
  atualizado_em: string
}

/** Fila de escrita para o Supabase. Enviada por src/db/sync.ts. */
export interface SyncOutboxItem {
  id?: number
  tabela: string
  operacao: OperacaoSync
  payload: Record<string, unknown>
  tentativas: number
  status: StatusSync
  created_at: string
}

export class TreinoDB extends Dexie {
  profiles!: EntityTable<Profile, 'id'>
  sync_outbox!: EntityTable<SyncOutboxItem, 'id'>
  anamneses!: EntityTable<Anamnese, 'id'>
  measurements!: EntityTable<Measurement, 'id'>
  nutrition_targets!: EntityTable<NutritionTarget, 'id'>
  rascunhos_anamnese!: EntityTable<RascunhoAnamnese, 'profile_id'>
  gyms!: EntityTable<Gym, 'id'>
  programs!: EntityTable<Program, 'id'>
  mesocycles!: EntityTable<Mesocycle, 'id'>
  slots!: EntityTable<Slot, 'id'>
  propostas!: EntityTable<PropostaLocal, 'profile_id'>
  sessions!: EntityTable<Session, 'id'>
  set_logs!: EntityTable<SetLog, 'id'>
  interventions!: EntityTable<Intervention, 'id'>
  compartilhados!: Table<Compartilhado, [string, string]>

  constructor(nome = 'treino') {
    super(nome)
    this.version(1).stores({
      profiles: 'id',
      sync_outbox: '++id, status, tabela, created_at',
    })
    this.version(2).stores({
      anamneses: 'id, profile_id, [profile_id+versao]',
      measurements: 'id, profile_id, [profile_id+data]',
      nutrition_targets: 'id, profile_id, [profile_id+data]',
      rascunhos_anamnese: 'profile_id',
    })
    this.version(3).stores({
      gyms: 'id, profile_id',
    })
    this.version(4).stores({
      programs: 'id, profile_id',
      mesocycles: 'id, program_id, profile_id',
      slots: 'id, mesocycle_id, profile_id',
      propostas: 'profile_id',
    })
    this.version(5).stores({
      sessions: 'id, profile_id, mesocycle_id, [profile_id+status]',
      set_logs: 'id, session_id, profile_id, [profile_id+exercise_id]',
    })
    this.version(6).stores({
      interventions: 'id, profile_id, mesocycle_id',
    })
    this.version(7).stores({
      compartilhados: '[para+id], para',
    })
  }
}

export const db = new TreinoDB()

export function enfileirarSync(
  tabela: string,
  operacao: OperacaoSync,
  payload: Record<string, unknown>,
  banco: TreinoDB = db,
): Promise<number | undefined> {
  return banco.sync_outbox.add({
    tabela,
    operacao,
    payload,
    tentativas: 0,
    status: 'pendente',
    created_at: new Date().toISOString(),
  })
}
