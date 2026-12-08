/**
 * Cópia de segurança (M8): os dados de uma pessoa num arquivo de texto, e a
 * volta deles. Restaurar só acrescenta o que falta; nunca apaga nem troca o
 * que já existe. Tudo passa pela fila de sincronização, como qualquer registro.
 */
import type { Table } from 'dexie'
import { db, enfileirarSync, type Profile } from './schema'
import { MAX_TENTATIVAS } from './sync'

/** Muda só quando um app antigo não conseguir mais ler o arquivo. */
export const FORMATO = 1

type Linha = Record<string, unknown> & { id: string; profile_id: string }

/**
 * Tipo de cada coluna: s texto, n número, b sim/não, o objeto, a lista.
 * "?" = pode ser nulo. Com "=", o valor quando a coluna falta (registro de
 * versão antiga do app). Colunas fora daqui não entram nem saem.
 */
const COLUNAS = {
  gyms: 'nome:s ativa:b equipamentos:a created_at:s updated_at:s',
  programs: 'nome:s objetivo:s dias_semana:n criado_em:s ativo:b updated_at:s',
  mesocycles: 'program_id:s numero:n semanas:n enfase:a status:s diagnostico:o aprovado_em:s? created_at:s updated_at:s',
  slots:
    'mesocycle_id:s dia:n ordem:n exercise_id:s padrao_movimento:s tipo:s minutos:n? series_alvo:n rep_min:n rep_max:n rir_semana:a substituiu_slot_id:s? tecnica:s? motivo:s created_at:s',
  sessions:
    'mesocycle_id:s dia:n semana:n data_prevista:s? data_realizada:s readiness:o? status:s trocas:o={} esforcos:o={} volume_pct:n=100 pausas:a=[] gym_id:s? iniciada_em:s terminada_em:s? created_at:s updated_at:s',
  set_logs:
    'session_id:s slot_id:s? exercise_id:s serie_num:n tipo_carga:s carga:n? placas:n? reps:n? rir:n? minutos:n? e1rm:n? recorde:b gym_id:s? maquina_label:s? observacao:s? substitui_id:s? anulada:b tecnica:s? created_at:s',
  interventions:
    'mesocycle_id:s slot_id:s? novo_slot_id:s? exercise_id:s? gatilho:s degrau:n? tipo:s status:s titulo:s motivo:s dados:o created_at:s',
  anamneses: 'versao:n respostas:o clearance_status:s constraints:a nivel:s objetivo:s liberacao:o? data:s',
  measurements:
    'data:s peso_kg:n pescoco:n? cintura:n? quadril:n? torax:n? braco_d:n? braco_e:n? coxa_d:n? coxa_e:n? panturrilha:n? bf_estimado:n? created_at:s',
  nutrition_targets:
    'data:s tmb:n tdee:n kcal_alvo:n proteina_g:n gordura_g:n carbo_g:n objetivo:s peso_alvo_semana_pct:n motivo:s created_at:s',
} as const

export type TabelaCopia = keyof typeof COLUNAS
/** Na ordem em que o servidor aceita: primeiro o pai, depois o filho. */
export const TABELAS = Object.keys(COLUNAS) as TabelaCopia[]

/** Coluna → tabela do pai. Pai que sumiu: coluna que aceita nulo fica nula; a que não aceita derruba a linha. */
const PAIS: Partial<Record<TabelaCopia, Record<string, TabelaCopia>>> = {
  mesocycles: { program_id: 'programs' },
  slots: { mesocycle_id: 'mesocycles', substituiu_slot_id: 'slots' },
  sessions: { mesocycle_id: 'mesocycles', gym_id: 'gyms' },
  set_logs: { session_id: 'sessions', slot_id: 'slots', gym_id: 'gyms', substitui_id: 'set_logs' },
  interventions: { mesocycle_id: 'mesocycles', slot_id: 'slots', novo_slot_id: 'slots' },
}

interface Coluna {
  nome: string
  tipo: string
  nula: boolean
  padrao?: string
}
const colunas = Object.fromEntries(
  TABELAS.map((t) => [
    t,
    `id:s profile_id:s ${COLUNAS[t]}`.split(' ').map((c): Coluna => {
      const [nome, resto] = c.split(':') as [string, string]
      const [tipo, padrao] = resto.split('=') as [string, string | undefined]
      return { nome, tipo: tipo[0]!, nula: tipo.endsWith('?'), padrao }
    }),
  ]),
) as Record<TabelaCopia, Coluna[]>

export interface Copia {
  app: 'treino'
  formato: number
  gerada_em: string
  conta: { id: string; nome: string }
  perfil: Pick<Profile, 'sexo' | 'data_nascimento' | 'altura_cm'>
  tabelas: Record<TabelaCopia, Linha[]>
}

const tabela = (t: TabelaCopia) => db.table(t) as Table<Linha, string>
const porTabela = async <T>(f: (t: TabelaCopia) => T | Promise<T>) =>
  Object.fromEntries(await Promise.all(TABELAS.map(async (t) => [t, await f(t)] as const))) as Record<TabelaCopia, T>

// ---------------------------------------------------------------------------
// Salvar
// ---------------------------------------------------------------------------

/**
 * Só o que é da pessoa. Ficam fora a evolução que outra pessoa compartilhou,
 * rascunhos e as escolhas de compartilhar (numa conta nova, começam desligadas).
 * Registro que não passa na conferência fica fora e é contado em ignorados:
 * um só deles faria o arquivo inteiro ser recusado na volta.
 */
export async function montarCopia(userId: string, agora = new Date().toISOString()): Promise<{ copia: Copia; ignorados: number }> {
  return db.transaction('r', [db.profiles, ...TABELAS.map(tabela)], async () => {
    const perfil = await db.profiles.get(userId)
    let ignorados = 0
    const tabelas = await porTabela(async (t) =>
      (await tabela(t).where('profile_id').equals(userId).toArray()).flatMap((l) => {
        const limpa = limpar(t, l)
        if (!limpa) ignorados++
        return limpa ? [limpa] : []
      }),
    )
    const copia: Copia = {
      app: 'treino',
      formato: FORMATO,
      gerada_em: agora,
      conta: { id: userId, nome: perfil?.nome ?? '' },
      perfil: { sexo: perfil?.sexo ?? null, data_nascimento: perfil?.data_nascimento ?? null, altura_cm: perfil?.altura_cm ?? null },
      tabelas,
    }
    return { copia, ignorados }
  })
}

// ---------------------------------------------------------------------------
// Ler e conferir
// ---------------------------------------------------------------------------

export type ErroCopia = 'invalido' | 'versao_nova'
export class CopiaInvalida extends Error {
  constructor(public motivo: ErroCopia) {
    super(motivo)
  }
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const ehObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

function tipoCerto(tipo: string, v: unknown): boolean {
  switch (tipo) {
    case 's':
      return typeof v === 'string'
    case 'n':
      return typeof v === 'number' && Number.isFinite(v)
    case 'b':
      return typeof v === 'boolean'
    case 'a':
      return Array.isArray(v)
    default:
      return ehObjeto(v)
  }
}

/** A linha só com as colunas conhecidas. null = falta algo ou o tipo não bate. */
function limpar(t: TabelaCopia, bruta: unknown): Linha | null {
  if (!ehObjeto(bruta)) return null
  const linha: Record<string, unknown> = {}
  for (const c of colunas[t]) {
    let v = bruta[c.nome]
    if (v === undefined && c.padrao !== undefined) v = JSON.parse(c.padrao)
    // Texto só com algarismos pode ter virado número ao passar pelo espelho local.
    if (c.tipo === 's' && typeof v === 'number') v = String(v)
    if (v === undefined || v === null) {
      if (!c.nula) return null
      v = null
    } else if (!tipoCerto(c.tipo, v)) return null
    linha[c.nome] = v
  }
  return linha as Linha
}

/** Lê o arquivo. Qualquer coisa fora do esperado recusa o arquivo inteiro, antes de gravar. */
export function lerCopia(texto: string): Copia {
  let c: unknown
  try {
    c = JSON.parse(texto.replace(/^﻿/, ''))
  } catch {
    throw new CopiaInvalida('invalido')
  }
  if (!ehObjeto(c) || c.app !== 'treino' || typeof c.formato !== 'number') throw new CopiaInvalida('invalido')
  if (c.formato > FORMATO) throw new CopiaInvalida('versao_nova')
  const { conta, perfil, tabelas, gerada_em } = c
  if (
    !ehObjeto(conta) || typeof conta.id !== 'string' || !UUID.test(conta.id) || typeof conta.nome !== 'string' ||
    !ehObjeto(perfil) || !ehObjeto(tabelas) || typeof gerada_em !== 'string' || Number.isNaN(Date.parse(gerada_em))
  ) {
    throw new CopiaInvalida('invalido')
  }
  const dono = conta.id
  const limpas = Object.fromEntries(
    TABELAS.map((t) => {
      const linhas = tabelas[t]
      if (!Array.isArray(linhas)) throw new CopiaInvalida('invalido')
      const porId = new Map<string, Linha>()
      for (const bruta of linhas) {
        const l = limpar(t, bruta)
        if (!l || !UUID.test(l.id) || l.profile_id !== dono) throw new CopiaInvalida('invalido')
        porId.set(l.id, l)
      }
      return [t, [...porId.values()]]
    }),
  ) as Copia['tabelas']
  return {
    app: 'treino',
    formato: c.formato,
    gerada_em,
    conta: { id: dono, nome: conta.nome },
    perfil: {
      sexo: perfil.sexo === 'masculino' || perfil.sexo === 'feminino' ? perfil.sexo : null,
      data_nascimento: typeof perfil.data_nascimento === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(perfil.data_nascimento) ? perfil.data_nascimento : null,
      altura_cm: typeof perfil.altura_cm === 'number' && perfil.altura_cm >= 100 && perfil.altura_cm <= 250 ? perfil.altura_cm : null,
    },
    tabelas: limpas,
  }
}

// ---------------------------------------------------------------------------
// Restaurar
// ---------------------------------------------------------------------------

/** ids da pessoa em cada tabela do servidor. null = não deu para consultar. */
export type IdsServidor = Record<TabelaCopia, Set<string>> | null

export interface Restauracao {
  /** Linhas a acrescentar no aparelho. */
  locais: Record<TabelaCopia, Linha[]>
  /** Linhas a enviar: as de cima e as que estão no aparelho mas sumiram do servidor. */
  enviar: Record<TabelaCopia, Linha[]>
  perfil: Partial<Copia['perfil']>
  total: number
}

export type Analise = { ok: true; restauracao: Restauracao } | { ok: false; motivo: 'outra_conta' | 'sem_internet' }

/**
 * Troca todos os ids (da conta e das linhas) por novos, em todo lugar onde
 * aparecem, inclusive dentro de esforcos, trocas e diagnostico. Assim a cópia
 * entra numa conta nova mesmo que a antiga ainda exista no servidor.
 */
function paraOutraConta(tabelas: Copia['tabelas'], de: string, para: string): Copia['tabelas'] {
  const novo = new Map([[de, para]])
  for (const t of TABELAS) for (const l of tabelas[t]) novo.set(l.id, crypto.randomUUID())
  return JSON.parse(JSON.stringify(tabelas).replace(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi, (id) => novo.get(id) ?? id)) as Copia['tabelas']
}

/**
 * Compara a cópia com o que já existe, sem gravar nada. A cópia de outra conta
 * só entra numa conta vazia, e isso só o servidor confirma: um celular que
 * ainda não baixou os dados também parece vazio.
 */
export async function analisarCopia(userId: string, copia: Copia, servidor: IdsServidor): Promise<Analise> {
  const atuais = await porTabela(async (t) => new Map((await tabela(t).where('profile_id').equals(userId).toArray()).map((l) => [l.id, l])))
  let origem = copia.tabelas
  if (copia.conta.id !== userId) {
    if (TABELAS.some((t) => atuais[t].size > 0 || servidor?.[t].size)) return { ok: false, motivo: 'outra_conta' }
    if (!servidor) return { ok: false, motivo: 'sem_internet' }
    origem = paraOutraConta(origem, copia.conta.id, userId)
  }

  const naFila = new Set(
    (await db.sync_outbox.toArray()).filter((i) => i.operacao === 'insert' && i.tentativas < MAX_TENTATIVAS).map((i) => i.payload.id as string),
  )
  const versoes = new Set([...atuais.anamneses.values()].map((a) => a.versao))
  const temAcademiaAtiva = [...atuais.gyms.values()].some((g) => g.ativa)
  const conhecidos = {} as Record<TabelaCopia, Set<string>>
  const r: Restauracao = { locais: {} as never, enviar: {} as never, perfil: {}, total: 0 }

  for (const t of TABELAS) {
    const aqui = atuais[t]
    const la = servidor?.[t]
    const pais = PAIS[t] ?? {}
    // Pai antes do filho também dentro da tabela (série corrigida, exercício trocado).
    const linhas = [...origem[t]].sort((a, b) => String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')))
    const ids = (conhecidos[t] = new Set([...aqui.keys(), ...(la ?? [])]))
    const proprias = new Set(linhas.map((l) => l.id))
    r.locais[t] = []
    r.enviar[t] = []
    for (const bruta of linhas) {
      const existente = aqui.get(bruta.id)
      if (existente) {
        // Está no aparelho, mas sumiu do servidor: vai a versão do aparelho, que é a mais nova.
        if (la && !la.has(bruta.id) && !naFila.has(bruta.id)) r.enviar[t].push(limpar(t, existente) ?? bruta)
        continue
      }
      // Já está no servidor: chega pela sincronização, na versão mais nova.
      if (la?.has(bruta.id)) continue
      if (t === 'anamneses' && versoes.has(bruta.versao)) continue
      const linha = { ...bruta }
      const semPai = Object.entries(pais).some(([coluna, pai]) => {
        const ref = linha[coluna] as string | null
        if (ref === null || conhecidos[pai].has(ref) || (pai === t && proprias.has(ref))) return false
        if (!colunas[t].find((c) => c.nome === coluna)!.nula) return true
        linha[coluna] = null
        return false
      })
      if (semPai) continue
      // Só uma academia ativa por pessoa: vale a que já está em uso.
      if (t === 'gyms' && temAcademiaAtiva) linha.ativa = false
      ids.add(linha.id)
      r.locais[t].push(linha)
      r.enviar[t].push(linha)
    }
    r.total += r.enviar[t].length
  }

  const perfil = await db.profiles.get(userId)
  for (const campo of ['sexo', 'data_nascimento', 'altura_cm'] as const) {
    if (perfil && perfil[campo] === null && copia.perfil[campo] !== null) Object.assign(r.perfil, { [campo]: copia.perfil[campo] })
  }
  return { ok: true, restauracao: r }
}

/** Grava tudo de uma vez, ou nada. O envio vem depois, pela fila. */
export async function restaurar(userId: string, r: Restauracao): Promise<void> {
  await db.transaction('rw', [db.profiles, db.sync_outbox, ...TABELAS.map(tabela)], async () => {
    if (Object.keys(r.perfil).length) {
      await db.profiles.update(userId, r.perfil)
      await enfileirarSync('profiles', 'update', { id: userId, ...r.perfil })
    }
    for (const t of TABELAS) {
      // Chegou pela sincronização enquanto a pessoa decidia? Fica como está.
      const jaTem = new Set((await tabela(t).bulkGet(r.locais[t].map((l) => l.id))).flatMap((l) => (l ? [l.id] : [])))
      await tabela(t).bulkAdd(r.locais[t].filter((l) => !jaTem.has(l.id)))
      for (const l of r.enviar[t]) await enfileirarSync(t, 'insert', l)
    }
  })
}
