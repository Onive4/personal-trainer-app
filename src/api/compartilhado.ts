import type { PessoaRecebida } from '../db/schema'
import { guardarCompartilhado } from '../features/evolucao/compartilhado'
import { supabase } from './supabase'

/** Entre uma busca e outra, ao abrir telas ou voltar para o app. */
const INTERVALO_MS = 60_000
let ultima = { userId: '', em: 0 }
let emAndamento: Promise<void> | null = null

/** Busca o que a outra pessoa liberou. Sem rede ou com erro, a cópia fica como está. */
export function baixarCompartilhado(userId: string): Promise<void> {
  if (!navigator.onLine || (ultima.userId === userId && Date.now() - ultima.em < INTERVALO_MS)) return Promise.resolve()
  emAndamento ??= (async () => {
    try {
      const { data, error } = await supabase.rpc('progresso_compartilhado')
      if (error || !Array.isArray(data)) return
      await guardarCompartilhado(userId, data as PessoaRecebida[])
      ultima = { userId, em: Date.now() }
    } catch {
      // Tenta de novo na próxima abertura.
    } finally {
      emAndamento = null
    }
  })()
  return emAndamento
}
