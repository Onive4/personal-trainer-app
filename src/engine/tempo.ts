/**
 * Duração do treino — "Revisão da tela do treino" (M5) na especificação. Função pura.
 *
 * Não é o tempo entre "Começar" e "Terminar": quem abre o treino de manhã e
 * termina à noite não treinou o dia todo. Conta o tempo ativo — tira as pausas
 * e corta os intervalos longos sem nenhum registro.
 */

/** Pausa pedida pela pessoa. ate null = ainda pausado. */
export interface Pausa {
  de: string
  ate: string | null
}

/** Basta saber quando a série foi registrada e, no aeróbico, quantos minutos durou. */
export interface RegistroNoTempo {
  created_at: string
  minutos: number | null
}

export interface SessaoNoTempo {
  iniciada_em: string
  terminada_em: string | null
  pausas?: readonly Pausa[]
}

/** Limites, em minutos, de cada trecho sem registro. */
export const LIMITE_TEMPO = {
  /** Do começo até a primeira série: aquecimento e a própria série. */
  inicio: 15,
  /** Entre duas séries: descanso longo, aparelho ocupado, troca de exercício. */
  entre: 20,
  /** Da última série até tocar em "Terminar". */
  fim: 10,
} as const

const MIN = 60_000

export const estaPausada = (s: SessaoNoTempo) => s.pausas?.some((p) => p.ate === null) ?? false

/**
 * Séries anotadas todas de uma vez, depois do treino, não dizem quanto ele
 * durou: com menos de 1 min por série em média, a duração não é mostrada.
 */
export function duracaoConfiavel(registros: readonly RegistroNoTempo[]): boolean {
  const t = registros.map((r) => Date.parse(r.created_at))
  return t.length > 1 && Math.max(...t) - Math.min(...t) >= (t.length - 1) * MIN
}

/**
 * Tempo ativo, em milissegundos. Primeiro tira as pausas; depois, cada trecho
 * sem registro conta no máximo o seu limite (o aeróbico soma os minutos dele,
 * já que é registrado de uma vez no fim). Com o treino em andamento, o trecho
 * final usa o limite "entre", porque a próxima série ainda pode vir.
 */
export function duracaoAtiva(s: SessaoNoTempo, registros: readonly RegistroNoTempo[], agora: string): number {
  const inicio = Date.parse(s.iniciada_em)
  const fim = Math.max(inicio, Date.parse(s.terminada_em ?? agora))
  const pausas = (s.pausas ?? [])
    .map((p) => [Math.max(inicio, Date.parse(p.de)), Math.min(fim, Date.parse(p.ate ?? s.terminada_em ?? agora))] as const)
    .filter(([a, b]) => b > a)
    .sort((x, y) => x[0] - y[0])

  /** Tempo de relógio desde o começo, sem as pausas. */
  const ativo = (t: number) => {
    const ate = Math.min(Math.max(t, inicio), fim)
    let pausado = 0
    let cursor = inicio
    for (const [a, b] of pausas) {
      // Pausas sobrepostas não contam duas vezes.
      const de = Math.max(a, cursor)
      const ateP = Math.min(b, ate)
      if (ateP > de) pausado += ateP - de
      cursor = Math.max(cursor, b)
    }
    return ate - inicio - pausado
  }

  const pontos = registros
    .map((r) => ({ t: ativo(Date.parse(r.created_at)), minutos: r.minutos ?? 0 }))
    .sort((a, b) => a.t - b.t)

  let total = 0
  let anterior = 0
  pontos.forEach((p, i) => {
    const limite = (i === 0 ? LIMITE_TEMPO.inicio : LIMITE_TEMPO.entre) + p.minutos
    total += Math.min(p.t - anterior, limite * MIN)
    anterior = p.t
  })
  const limiteFinal = !pontos.length ? LIMITE_TEMPO.inicio : s.terminada_em ? LIMITE_TEMPO.fim : LIMITE_TEMPO.entre
  total += Math.min(ativo(fim) - anterior, limiteFinal * MIN)
  return Math.max(0, total)
}
