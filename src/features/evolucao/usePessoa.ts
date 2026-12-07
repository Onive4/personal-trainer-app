import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { baixarCompartilhado } from '../../api/compartilhado'
import type { Compartilhado } from '../../db/schema'
import { compartilhadosCom } from './compartilhado'

const CHAVE = 'evolucao:pessoa'

/** Ao passar pelo início, a evolução volta a ser a da própria pessoa. */
export const voltarParaMim = () => sessionStorage.removeItem(CHAVE)

export const primeiroNome = (p: Compartilhado) => p.nome.trim().split(/\s+/)[0] || 'Outra pessoa'

/**
 * De quem é a evolução na tela. A escolha vale também nas telas de dentro.
 * undefined = ainda lendo; pessoa null = a própria; sumiu = a pessoa escolhida
 * deixou de compartilhar. Nas telas com o seletor (lista), quem sumiu volta
 * para "Eu"; nas de dentro, a tela avisa em vez de mostrar dados de outro.
 */
export function usePessoa(userId: string, { lista = false, soTreinos = false } = {}) {
  const pessoas = useLiveQuery(async () => (await compartilhadosCom(userId)).filter((p) => p.treinos || !soTreinos), [userId, soTreinos])
  const [id, setId] = useState(() => sessionStorage.getItem(CHAVE))
  useEffect(() => void baixarCompartilhado(userId), [userId])
  const pessoa = pessoas?.find((p) => p.id === id) ?? null
  const sumiu = !!pessoas && id !== null && !pessoa
  useEffect(() => {
    if (!lista || !sumiu) return
    voltarParaMim()
    setId(null)
  }, [lista, sumiu])
  if (!pessoas) return undefined
  return {
    pessoas,
    pessoa,
    sumiu,
    escolher: (novo: string | null) => {
      if (novo) sessionStorage.setItem(CHAVE, novo)
      else voltarParaMim()
      setId(novo)
    },
  }
}
