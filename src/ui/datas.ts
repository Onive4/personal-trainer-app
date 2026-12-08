const FUSO = 'America/Sao_Paulo'

/** Data de hoje em São Paulo, AAAA-MM-DD. */
export function hojeSP(agora: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: FUSO }).format(agora)
}

/** AAAA-MM-DD ou ISO completo → "26/11/2026". */
export function formatarData(data: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(data)) {
    const [a, m, d] = data.split('-')
    return `${d}/${m}/${a}`
  }
  return new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO }).format(new Date(data))
}

/** ISO completo → "07/12 às 16:40". */
export function diaHora(iso: string): string {
  const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, ...o }).format(new Date(iso))
  return `${f({ day: '2-digit', month: '2-digit' })} às ${f({ hour: '2-digit', minute: '2-digit' })}`
}

/** ISO completo → "seg., 07/12". */
export function diaCurto(iso: string): string {
  return new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, weekday: 'short', day: '2-digit', month: '2-digit' }).format(new Date(iso))
}

/** Número em pt-BR com até `casas` decimais. */
export function num(n: number, casas = 1): string {
  return n.toLocaleString('pt-BR', { maximumFractionDigits: casas })
}
