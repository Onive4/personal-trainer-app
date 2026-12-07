import { supabase } from './supabase'
import { enviarFila } from './sincronizacao'
import { db, type Profile } from '../db/schema'

/**
 * Busca o perfil no Supabase e espelha no Dexie. A tela lê sempre do Dexie;
 * isto só atualiza o espelho quando há rede. Falha de rede é silenciosa.
 * Mudança feita aqui e ainda não enviada (ou feita durante a busca) vale mais
 * que a resposta: a escolha de compartilhar não pode voltar atrás na tela.
 */
export async function sincronizarPerfil(userId: string): Promise<void> {
  await enviarFila()
  const antes = JSON.stringify(await db.profiles.get(userId))
  const { data, error } = await supabase
    .from('profiles')
    .select('id, nome, sexo, data_nascimento, altura_cm, compartilhar_progresso, compartilhar_medidas, created_at')
    .eq('id', userId)
    .maybeSingle()

  if (error || !data) return
  await db.transaction('rw', db.profiles, db.sync_outbox, async () => {
    if (antes && (await db.sync_outbox.where('tabela').equals('profiles').count())) return
    if (JSON.stringify(await db.profiles.get(userId)) !== antes) return
    await db.profiles.put(data as Profile)
  })
}
