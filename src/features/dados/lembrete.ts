/** Data da última cópia e lembrete mensal. Ficam só neste aparelho. */
const chave = (nome: 'ultima' | 'dispensado', userId: string) => `copia:${nome}:${userId}`

function ler(nome: 'ultima' | 'dispensado', userId: string): string | null {
  const v = localStorage.getItem(chave(nome, userId))
  return v && !Number.isNaN(Date.parse(v)) ? v : null
}

export const ultimaCopia = (userId: string) => ler('ultima', userId)
export const marcarCopia = (userId: string) => localStorage.setItem(chave('ultima', userId), new Date().toISOString())
export const dispensarLembrete = (userId: string) => localStorage.setItem(chave('dispensado', userId), new Date().toISOString())

const MES_MS = 30 * 86_400_000

/** Um mês desde a última cópia, a última dispensa ou o primeiro treino, o que for mais recente. Sem treino, não lembra. */
export function precisaLembrar(p: { primeiroTreino: string | null; ultima: string | null; dispensado: string | null; agora: number }): boolean {
  if (!p.primeiroTreino) return false
  const datas = [p.primeiroTreino, p.ultima, p.dispensado].flatMap((d) => (d ? [Date.parse(d)] : []))
  return p.agora - Math.max(...datas) >= MES_MS
}

export const lembrarCopia = (userId: string, primeiroTreino: string | null) =>
  precisaLembrar({ primeiroTreino, ultima: ler('ultima', userId), dispensado: ler('dispensado', userId), agora: Date.now() })
