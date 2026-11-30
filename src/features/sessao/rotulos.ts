import type { TipoCarga } from '../../engine/progression'
import { num } from '../../ui/datas'

interface SerieTexto {
  tipo_carga: TipoCarga
  carga: number | null
  placas: number | null
  reps: number | null
  minutos: number | null
}

/** "40 kg × 10", "5 placas × 12", "12 repetições", "15 min". */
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
      return `${reps} ${reps === 1 ? 'repetição' : 'repetições'}`
  }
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
