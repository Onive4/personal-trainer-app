/**
 * Duração do treino: tempo ativo, sem pausas e sem as horas com o treino
 * esquecido aberto ("Revisão da tela do treino" na especificação).
 */
import { describe, expect, it } from 'vitest'
import { duracaoAtiva, duracaoConfiavel, estaPausada, type RegistroNoTempo } from '../tempo'

const h = (hhmm: string) => `2026-11-30T${hhmm}:00.000Z`
const min = (ms: number) => Math.round(ms / 60_000)
/** Séries a cada 3 min, de `de` em diante. */
const series = (de: string, n: number): RegistroNoTempo[] =>
  Array.from({ length: n }, (_, i) => ({ created_at: new Date(Date.parse(h(de)) + (i + 1) * 3 * 60_000).toISOString(), minutos: null }))

describe('duração do treino', () => {
  it('treino comum: do começo ao fim', () => {
    const r = series('18:00', 20) // última às 19:00
    expect(min(duracaoAtiva({ iniciada_em: h('18:00'), terminada_em: h('19:05') }, r, h('19:05')))).toBe(65)
  })

  it('aberto de manhã só para olhar, treinado à noite: as horas paradas não contam', () => {
    const r = series('18:00', 20)
    // Começo às 08:00, primeira série às 18:03: conta só 15 min antes dela.
    expect(min(duracaoAtiva({ iniciada_em: h('08:00'), terminada_em: h('19:05') }, r, h('19:05')))).toBe(15 + 57 + 5)
  })

  it('esqueceu de terminar: depois da última série conta no máximo 10 min', () => {
    const r = series('18:00', 20)
    expect(min(duracaoAtiva({ iniciada_em: h('18:00'), terminada_em: h('23:00') }, r, h('23:00')))).toBe(70)
  })

  it('parada longa no meio conta no máximo 20 min', () => {
    const r = [...series('18:00', 5), ...series('19:30', 5)] // 18:03–18:15, depois 19:33–19:45
    expect(min(duracaoAtiva({ iniciada_em: h('18:00'), terminada_em: h('19:45') }, r, h('19:45')))).toBe(15 + 20 + 12)
  })

  it('aeróbico registrado no fim soma os minutos dele', () => {
    const r: RegistroNoTempo[] = [...series('18:00', 10), { created_at: h('19:10'), minutos: 40 }] // 18:30 → 19:10
    expect(min(duracaoAtiva({ iniciada_em: h('18:00'), terminada_em: h('19:12') }, r, h('19:12')))).toBe(30 + 40 + 2)
  })

  it('pausa não conta, e o limite vale para o tempo fora da pausa', () => {
    const r = [...series('18:00', 5), ...series('19:00', 5)] // pausa 18:20–19:00
    const s = { iniciada_em: h('18:00'), terminada_em: h('19:20'), pausas: [{ de: h('18:20'), ate: h('19:00') }] }
    expect(min(duracaoAtiva(s, r, h('19:20')))).toBe(15 + 5 + 3 + 12 + 5)
  })

  it('em andamento e pausado: o relógio para', () => {
    const r = series('18:00', 3)
    const s = { iniciada_em: h('18:00'), terminada_em: null, pausas: [{ de: h('18:10'), ate: null }] }
    expect(estaPausada(s)).toBe(true)
    expect(min(duracaoAtiva(s, r, h('18:30')))).toBe(10)
    expect(min(duracaoAtiva(s, r, h('20:00')))).toBe(10)
  })

  it('em andamento: o trecho final espera até 20 min pela próxima série', () => {
    const r = series('18:00', 3) // 18:09
    const s = { iniciada_em: h('18:00'), terminada_em: null }
    expect(min(duracaoAtiva(s, r, h('18:20')))).toBe(20)
    expect(min(duracaoAtiva(s, r, h('21:00')))).toBe(29)
  })

  it('sem nenhuma série: no máximo 15 min, terminado ou em andamento', () => {
    expect(min(duracaoAtiva({ iniciada_em: h('08:00'), terminada_em: h('19:00') }, [], h('19:00')))).toBe(15)
    expect(min(duracaoAtiva({ iniciada_em: h('08:00'), terminada_em: null }, [], h('19:00')))).toBe(15)
  })

  it('séries anotadas todas de uma vez não dizem a duração', () => {
    const deUmaVez = Array.from({ length: 14 }, (_, i) => ({ created_at: new Date(Date.parse(h('22:01')) + i * 2000).toISOString(), minutos: null }))
    expect(duracaoConfiavel(deUmaVez)).toBe(false)
    expect(duracaoConfiavel(series('18:00', 14))).toBe(true)
    expect(duracaoConfiavel([])).toBe(false)
  })

  it('sessão antiga, sem o campo de pausas', () => {
    expect(min(duracaoAtiva({ iniciada_em: h('18:00'), terminada_em: h('18:10') }, series('18:00', 2), h('18:10')))).toBe(10)
  })
})
