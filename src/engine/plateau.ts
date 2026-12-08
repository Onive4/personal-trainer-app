/**
 * Detecção de platô e escada de intervenção — seção 8. Funções puras.
 *
 * Gatilhos (janela dos últimos 4 treinos do exercício, fora da semana leve,
 * contando só o que veio depois do último ajuste aceito nele):
 * - A: força estimada sem subir em 3 treinos, sem ter achado "Leve";
 * - B: força estimada ≥ 5% abaixo da melhor da fase, caindo, sem ter achado "Leve";
 * - C: volume-carga (Σ peso × repetições) parado por 2 semanas;
 * - D: "Como você está hoje?" baixo em 3 treinos seguidos.
 *
 * Prioridade: D (reduz volume antes de concluir platô) > B (semana leve) > A/C
 * (escada, um degrau por vez em cada exercício). Nada é aplicado aqui: o
 * motor só sugere, a pessoa aceita ou recusa.
 */
import { INFO_TECNICA, type Tecnica } from './tecnicas'
import { e1rm, prontidaoBaixa, type Readiness, type SerieBase, type TreinoDoExercicio } from './progression'

export type Gatilho = 'A' | 'B' | 'C' | 'D'
export type TipoSugestao = 'variar_serie' | 'faixa_reps' | 'trocar_exercicio' | 'mais_series' | 'semana_leve' | 'menos_series'

export interface HistoricoSlot {
  slot_id: string
  exercise_id: string
  nome: string
  rep_min: number
  rep_max: number
  series_alvo: number
  /** Prancha e parecidos: trocar a faixa de repetições não faz sentido. */
  segundos?: boolean
  /** Em ordem cronológica, nesta fase. */
  treinos: TreinoDoExercicio[]
}

export interface IntervencaoPassada {
  slot_id: string | null
  novo_slot_id: string | null
  gatilho: Gatilho
  tipo: TipoSugestao
  status: 'aceita' | 'recusada'
  created_at: string
}

export interface SessaoReadiness {
  iniciada_em: string
  status: string
  readiness: Readiness | null
}

export interface SugestaoMotor {
  /** Identifica a sugestão para não repetir depois de recusada. */
  chave: string
  gatilho: Gatilho
  degrau: number | null
  tipo: TipoSugestao
  slot_id: string | null
  exercise_id: string | null
  titulo: string
  motivo: string
  dados: Record<string, unknown>
}

export interface EntradaPlato {
  slots: readonly HistoricoSlot[]
  sessoes: readonly SessaoReadiness[]
  intervencoes: readonly IntervencaoPassada[]
  /** Variação de série que cabe no exercício, se ele ainda não tiver uma (degrau 0, só nos exercícios menores). */
  variacao?: (slotId: string) => Tecnica | null
  /** Exercício alternativo do mesmo padrão e músculo, se houver (degrau 2). */
  alternativa: (slotId: string) => { slug: string; nome: string } | null
  /** O grupo do exercício ainda tem espaço até o teto de volume do nível (degrau 3)? */
  cabemMaisSeries: (slotId: string) => boolean
  /** Semana leve já adiantada ou fase concluída: nada a sugerir. */
  pausado: boolean
}

/** Valor de força de um treino: a melhor série (peso × (1 + reps/30)); sem carga, repetições. */
export function forcaDoTreino(t: TreinoDoExercicio): number | null {
  const tipo = t.series.at(-1)?.tipo_carga
  const doTipo = t.series.filter((s) => s.tipo_carga === tipo)
  const valor = (s: SerieBase) =>
    tipo === 'kg' ? e1rm(s.carga ?? 0, s.reps ?? 0, null) : tipo === 'placas' ? e1rm(s.placas ?? 0, s.reps ?? 0, null) : (s.reps ?? 0) || null
  const vs = doTipo.map(valor).filter((v): v is number => v !== null)
  return vs.length ? Math.max(...vs) : null
}

/** Σ peso × repetições (sem carga: Σ repetições). */
export function volumeCarga(t: TreinoDoExercicio): number {
  return t.series.reduce((s, x) => s + (x.reps ?? 0) * (x.tipo_carga === 'kg' ? (x.carga ?? 0) : x.tipo_carga === 'placas' ? (x.placas ?? 0) : 1), 0)
}

const naoLeve = (t: TreinoDoExercicio) => t.esforco !== 'leve'

export function gatilhoA(treinos: readonly TreinoDoExercicio[]): boolean {
  const j = treinos.filter((t) => !t.leve).slice(-4)
  if (j.length < 4) return false
  const v = j.map(forcaDoTreino)
  if (v.some((x) => x === null)) return false
  const [ref, ...depois] = v as number[]
  return Math.max(...depois) <= ref! && j.slice(1).every(naoLeve)
}

export function gatilhoB(treinos: readonly TreinoDoExercicio[]): boolean {
  const j = treinos.filter((t) => !t.leve)
  if (j.length < 3) return false
  const v = j.map(forcaDoTreino)
  const ultimo = v.at(-1)
  const penultimo = v.at(-2)
  if (ultimo == null || penultimo == null) return false
  const melhor = Math.max(...(v.slice(0, -1).filter((x) => x !== null) as number[]))
  return ultimo <= melhor * 0.95 && penultimo < melhor && ultimo <= penultimo && naoLeve(j.at(-1)!)
}

export function gatilhoC(treinos: readonly TreinoDoExercicio[]): boolean {
  const j = treinos.filter((t) => !t.leve).slice(-3)
  if (j.length < 3) return false
  const semanas = new Set(j.map((t) => t.semana))
  if (semanas.size < 2 || Math.max(...semanas) - Math.min(...semanas) < 1) return false
  const vol = j.map(volumeCarga)
  const max = Math.max(...vol)
  const min = Math.min(...vol)
  return min > 0 && max / min <= 1.03 && vol.at(-1)! <= vol[0]!
}

export function gatilhoD(sessoes: readonly SessaoReadiness[]): boolean {
  const feitas = sessoes.filter((s) => s.status === 'concluida').sort((a, b) => a.iniciada_em.localeCompare(b.iniciada_em)).slice(-3)
  return feitas.length === 3 && feitas.every((s) => s.readiness && prontidaoBaixa(s.readiness))
}

/** Nova faixa de repetições (degrau 1): faixa alta desce (8–12 → 5–8); faixa baixa sobe (5–8 → 8–12). */
export function novaFaixa(rep_min: number, rep_max: number): [number, number] {
  if (rep_min >= 8) return [Math.max(3, rep_min - 3), rep_min]
  return [rep_max, rep_max + 4]
}

/** Exercício (ou o slot que ele substituiu) já recebeu ajuste aceito? Devolve os ajustes da linhagem. */
function linhagem(slotId: string, intervencoes: readonly IntervencaoPassada[]): IntervencaoPassada[] {
  const r: IntervencaoPassada[] = []
  let atual: string | null = slotId
  const vistos = new Set<string>()
  while (atual && !vistos.has(atual)) {
    vistos.add(atual)
    const a = intervencoes.find((i) => i.status === 'aceita' && i.novo_slot_id === atual)
    if (!a) break
    r.push(a)
    atual = a.slot_id
  }
  return r
}

export function sugestoesDoMotor(e: EntradaPlato): SugestaoMotor[] {
  if (e.pausado) return []
  const recusadaDepois = (chave: string, desde: string) =>
    e.intervencoes.some((i) => i.status === 'recusada' && chaveDe(i) === chave && i.created_at >= desde)
  const ultimaSessao = e.sessoes
    .filter((s) => s.status === 'concluida')
    .map((s) => s.iniciada_em)
    .sort()
    .at(-1)

  // D: recuperação ruim. Reduz volume antes de concluir qualquer platô.
  if (gatilhoD(e.sessoes) && ultimaSessao) {
    const chave = 'D|'
    const tresUltimas = e.sessoes.filter((s) => s.status === 'concluida').map((s) => s.iniciada_em).sort().slice(-3)
    const jaRespondida = e.intervencoes.some((i) => i.gatilho === 'D' && i.created_at >= tresUltimas[0]!)
    if (!jaRespondida && !recusadaDepois(chave, ultimaSessao)) {
      return [
        {
          chave,
          gatilho: 'D',
          degrau: null,
          tipo: 'menos_series',
          slot_id: null,
          exercise_id: null,
          titulo: 'Uma semana com menos séries',
          motivo:
            'Nos últimos 3 treinos você chegou cansado, dormindo mal ou com dor. Por uma semana, o app tira 1 de cada 5 séries para seu corpo recuperar. Antes de mudar o treino, é bom ver se o problema é só cansaço.',
          dados: { volume_pct: 80 },
        },
      ]
    }
  }

  const historicos = e.slots.map((s) => {
    const ajustes = linhagem(s.slot_id, e.intervencoes)
    const desde = ajustes[0]?.created_at ?? ''
    return { s, ajustes, treinos: s.treinos.filter((t) => t.iniciada_em >= desde) }
  })

  // B: força caindo. Semana leve agora, para todos.
  const caindo = historicos.filter((h) => gatilhoB(h.treinos))
  if (caindo.length > 0 && ultimaSessao && !recusadaDepois('B|', ultimaSessao)) {
    const nomes = caindo.map((h) => h.s.nome)
    return [
      {
        chave: 'B|',
        gatilho: 'B',
        degrau: null,
        tipo: 'semana_leve',
        slot_id: null,
        exercise_id: null,
        titulo: 'Adiantar a semana leve',
        motivo: `Sua força caiu em ${juntar(nomes)} sem você ter treinado menos. Isso costuma ser cansaço acumulado: uma semana leve agora (metade das séries, peso menor) ajuda a recuperar e voltar mais forte. Depois dela, a fase termina e o app monta a próxima.`,
        dados: { exercicios: caindo.map((h) => h.s.exercise_id) },
      },
    ]
  }

  // A e C: escada, um degrau por vez em cada exercício.
  const r: SugestaoMotor[] = []
  for (const { s, ajustes, treinos } of historicos) {
    const g: Gatilho | null = gatilhoA(treinos) ? 'A' : gatilhoC(treinos) ? 'C' : null
    if (!g) continue
    const chave = `${g}|${s.slot_id}`
    const ultimo = treinos.at(-1)!.iniciada_em
    if (recusadaDepois(chave, ultimo)) continue
    const feitos = ajustes.filter((a) => (a.gatilho === 'A' || a.gatilho === 'C') && a.tipo !== 'variar_serie').length
    const variou = ajustes.some((a) => a.tipo === 'variar_serie')
    const porque =
      g === 'A'
        ? 'Sua força neste exercício não sobe há 3 treinos, mesmo com esforço.'
        : 'O total de peso e repetições deste exercício está igual há 2 semanas.'
    const sugestao = degrau(feitos === 0 && !variou ? 0 : feitos + 1, s, e, porque)
    if (sugestao) r.push({ chave, gatilho: g, slot_id: s.slot_id, exercise_id: s.exercise_id, ...sugestao })
  }
  return r
}

function degrau(
  inicio: number,
  s: HistoricoSlot,
  e: EntradaPlato,
  porque: string,
): Pick<SugestaoMotor, 'degrau' | 'tipo' | 'titulo' | 'motivo' | 'dados'> | null {
  for (let d = inicio; d <= 4; d++) {
    if (d === 0) {
      const t = e.variacao?.(s.slot_id)
      if (!t) continue
      const { nome, resumo } = INFO_TECNICA[t]
      return {
        degrau: 0,
        tipo: 'variar_serie',
        titulo: `${s.nome}: ${nome.toLowerCase()}`,
        motivo: `${porque} Antes de mudar o exercício, faça a última série de um jeito diferente: ${resumo}. O treino explica o passo a passo.`,
        dados: { tecnica: t },
      }
    }
    if (d === 1) {
      if (s.segundos) continue
      const [min, max] = novaFaixa(s.rep_min, s.rep_max)
      return {
        degrau: 1,
        tipo: 'faixa_reps',
        titulo: `${s.nome}: mudar as repetições`,
        motivo: `${porque} Trocar de ${s.rep_min}–${s.rep_max} para ${min}–${max} repetições${min < s.rep_min ? ', com mais peso,' : ', com menos peso,'} faz o músculo voltar a responder.`,
        dados: { rep_min: min, rep_max: max },
      }
    }
    if (d === 2) {
      const alt = e.alternativa(s.slot_id)
      if (!alt) continue
      return {
        degrau: 2,
        tipo: 'trocar_exercicio',
        titulo: `${s.nome}: trocar por ${alt.nome}`,
        motivo: `${porque} Já mudamos as repetições e não resolveu. Um exercício parecido trabalha o mesmo músculo de outro jeito.`,
        dados: { exercise_id: alt.slug },
      }
    }
    if (d === 3) {
      if (!e.cabemMaisSeries(s.slot_id)) continue
      return {
        degrau: 3,
        tipo: 'mais_series',
        titulo: `${s.nome}: +2 séries`,
        motivo: `${porque} Já mudamos as repetições e o exercício. O próximo passo é dar um pouco mais de trabalho ao músculo: de ${s.series_alvo} para ${s.series_alvo + 2} séries.`,
        dados: { series_alvo: s.series_alvo + 2 },
      }
    }
    return {
      degrau: 4,
      tipo: 'semana_leve',
      titulo: 'Adiantar a semana leve',
      motivo: `${porque} Os ajustes nele não resolveram: é hora de uma semana leve para recuperar e de uma fase nova, com outro foco.`,
      dados: { exercicios: [s.exercise_id] },
    }
  }
  return null
}

function chaveDe(i: IntervencaoPassada): string {
  return i.gatilho === 'D' || i.gatilho === 'B' ? `${i.gatilho}|` : `${i.gatilho}|${i.slot_id ?? ''}`
}

function juntar(nomes: string[]): string {
  const u = [...new Set(nomes)]
  return u.length <= 1 ? (u[0] ?? '') : `${u.slice(0, -1).join(', ')} e ${u.at(-1)}`
}
