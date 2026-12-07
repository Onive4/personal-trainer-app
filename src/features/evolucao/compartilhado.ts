/**
 * Evolução da outra pessoa (M7). Fica numa tabela só dela, separada dos dados
 * de quem usa o aparelho: nada daqui entra no motor, na fila de envio ou nas
 * contas de quem está olhando.
 */
import { db, enfileirarSync, type Compartilhado, type PessoaRecebida, type SetLog } from '../../db/schema'
import { MAX_TENTATIVAS } from '../../db/sync'
import { enviarFila } from '../../api/sincronizacao'

/**
 * Troca a cópia inteira pelo que o servidor liberou agora. Quem desligou o
 * compartilhamento não vem na resposta, e a cópia some do aparelho.
 */
export async function guardarCompartilhado(userId: string, pessoas: readonly PessoaRecebida[], agora = new Date().toISOString()): Promise<void> {
  await db.transaction('rw', db.compartilhados, async () => {
    await db.compartilhados.where('para').equals(userId).delete()
    await db.compartilhados.bulkPut(
      pessoas.filter((p) => p.id !== userId && (p.treinos || p.medidas)).map((p) => ({ ...p, para: userId, atualizado_em: agora })),
    )
  })
}

export const compartilhadosCom = (userId: string): Promise<Compartilhado[]> => db.compartilhados.where('para').equals(userId).sortBy('nome')

/** A série recebida no formato do app; o que não é compartilhado fica vazio. */
export const serieRecebida = (dono: string, s: NonNullable<PessoaRecebida['treinos']>['series'][number]): SetLog => ({
  ...s,
  profile_id: dono,
  slot_id: null,
  rir: null,
  e1rm: null,
  observacao: null,
})

export type Chaves = { compartilhar_progresso?: boolean; compartilhar_medidas?: boolean }

/** Liga ou desliga uma chave da própria pessoa. Grava aqui e envia já; sem sinal, espera na fila. */
export async function mudarCompartilhamento(userId: string, chaves: Chaves): Promise<void> {
  await db.transaction('rw', db.profiles, db.sync_outbox, async () => {
    await db.profiles.update(userId, chaves)
    await enfileirarSync('profiles', 'update', { id: userId, ...chaves })
  })
  // O primeiro envio pode já estar em andamento, sem este item; o segundo leva.
  void enviarFila().then(enviarFila).catch(() => {})
}

/** A escolha ainda não chegou ao servidor: o outro celular continua como antes. */
export async function escolhaPendente(): Promise<'nao' | 'esperando' | 'erro'> {
  const itens = (await db.sync_outbox.where('tabela').equals('profiles').toArray()).filter(
    (i) => 'compartilhar_progresso' in i.payload || 'compartilhar_medidas' in i.payload,
  )
  if (!itens.length) return 'nao'
  return itens.some((i) => i.tentativas >= MAX_TENTATIVAS) ? 'erro' : 'esperando'
}
