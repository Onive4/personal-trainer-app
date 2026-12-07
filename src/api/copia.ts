import { TABELAS, type IdsServidor } from '../db/copia'
import { supabase } from './supabase'

/** O que a pessoa tem no servidor, para saber o que falta lá. null = sem rede ou com erro. */
export async function idsNoServidor(userId: string): Promise<IdsServidor> {
  if (!navigator.onLine) return null
  try {
    const pares = await Promise.all(
      TABELAS.map(async (t) => {
        const ids = new Set<string>()
        for (let de = 0; ; de += 1000) {
          const { data, error } = await supabase.from(t).select('id').eq('profile_id', userId).order('id').range(de, de + 999)
          if (error || !data) throw new Error(t)
          for (const l of data as { id: string }[]) ids.add(l.id)
          if (data.length < 1000) return [t, ids] as const
        }
      }),
    )
    return Object.fromEntries(pares) as NonNullable<IdsServidor>
  } catch {
    return null
  }
}
