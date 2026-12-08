import type { Grupo } from '../../engine/volume'
import { contaSegundos, faixaDe } from '../../engine/catalogo'
import { rotuloMusculo } from '../exercicios/rotulos'

export const rotuloGrupo = (g: Grupo) => (g === 'costas' ? 'Costas' : rotuloMusculo(g))

interface SlotTexto {
  exercise_id: string
  tipo: string
  series_alvo: number
  rep_min: number
  rep_max: number
  minutos?: number | null
}

/** "3 séries de 8 a 12" ou "15 minutos". */
export function textoPrescricao(s: SlotTexto): string {
  if (s.tipo === 'aerobico') return `${s.minutos ?? 10} minutos`
  const [min, max] = faixaDe(s.exercise_id, s.rep_min, s.rep_max)
  return `${s.series_alvo} ${s.series_alvo === 1 ? 'série' : 'séries'} de ${min} a ${max}${contaSegundos(s.exercise_id) ? ' segundos' : ''}`
}

/** Esforço em palavras (no lugar de "RIR"). */
export function nivelEsforco(rir: number): string {
  if (rir >= 4) return 'Leve'
  if (rir === 3) return 'Moderado'
  if (rir === 2) return 'Forte'
  return 'Bem forte'
}

/** Como a série deve terminar, em palavras (sem contar repetições "de reserva"). */
export function textoEsforco(rir: number): string {
  if (rir >= 4) return 'as séries terminam com folga, sem chegar perto do cansaço'
  if (rir === 3) return 'as últimas repetições ficam difíceis, mas ainda sobra fôlego'
  if (rir === 2) return 'as últimas repetições ficam bem difíceis'
  return 'termine quase sem conseguir fazer outra, sem perder a postura'
}
