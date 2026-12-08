import type { TipoCarga } from '../../engine/progression'
import { contaSegundos } from '../../engine/catalogo'
import type { TreinoNoHistorico } from '../../engine/historico'
import { num } from '../../ui/datas'

interface SerieTexto {
  /** Para a prancha, que conta segundos. */
  exercise_id?: string
  tipo_carga: TipoCarga
  carga: number | null
  placas: number | null
  reps: number | null
  minutos: number | null
}

/** "40 kg × 10", "5 placas × 12", "12 repetições", "30 segundos", "15 min". */
export function textoSerie(s: SerieTexto): string {
  const reps = s.reps ?? 0
  switch (s.tipo_carga) {
    case 'kg':
      return `${num(s.carga ?? 0)} kg × ${reps}`
    case 'placas':
      return `${s.placas ?? 0} ${s.placas === 1 ? 'placa' : 'placas'} × ${reps}`
    case 'tempo':
      return `${s.minutos ?? 0} min`
    default:
      if (s.exercise_id && contaSegundos(s.exercise_id)) return `${reps} ${reps === 1 ? 'segundo' : 'segundos'}`
      return `${reps} ${reps === 1 ? 'repetição' : 'repetições'}`
  }
}

/** Séries iguais e seguidas viram uma só: "20 kg × 10 (3 séries) · 18 kg × 12". */
export function textoSeries(series: readonly SerieTexto[]): string {
  const grupos: { texto: string; n: number }[] = []
  for (const s of series) {
    const texto = textoSerie(s)
    const g = grupos.at(-1)
    if (g?.texto === texto) g.n++
    else grupos.push({ texto, n: 1 })
  }
  return grupos.map((g) => (g.n > 1 ? `${g.texto} (${g.n} séries)` : g.texto)).join(' · ')
}

/** "+2 kg", "−1 placa", "+2 repetições", "igual": a diferença para o treino anterior. */
export function textoMudanca(t: Pick<TreinoNoHistorico, 'mudanca' | 'melhor'>): string {
  const m = t.mudanca
  if (!m) return ''
  if (m.tipo === 'igual') return 'igual'
  const n = Math.abs(m.valor)
  const plural = (um: string, varios: string) => (n === 1 ? um : varios)
  const unidade =
    m.tipo === 'peso' ? 'kg' : m.tipo === 'placas' ? plural('placa', 'placas') : contaSegundos(t.melhor.exercise_id) ? plural('segundo', 'segundos') : plural('repetição', 'repetições')
  return `${m.valor > 0 ? '+' : '−'}${num(n, 2)} ${unidade}`
}

export const ROTULO_UNIDADE: Record<TipoCarga, string> = {
  kg: 'kg',
  placas: 'placas',
  peso_corporal: 'peso do corpo',
  elastico: 'elástico',
  tempo: 'min',
}

/** "sobrou 2", para a lista de séries feitas. */
export function textoSobra(rir: number | null): string {
  if (rir === null) return ''
  if (rir === 0) return 'no limite'
  return `sobrou ${rir >= 4 ? '4+' : rir}`
}

export function textoDuracao(ms: number): string {
  const min = Math.max(1, Math.round(ms / 60_000))
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`
}

export const PERGUNTAS_PRONTIDAO = [
  { chave: 'sono', titulo: 'Como você dormiu?', ruim: 'Muito mal', bom: 'Muito bem' },
  { chave: 'dor', titulo: 'Dor muscular de treinos anteriores', ruim: 'Muita dor', bom: 'Nenhuma' },
  { chave: 'estresse', titulo: 'Estresse e cansaço do dia', ruim: 'Muito alto', bom: 'Tranquilo' },
] as const
