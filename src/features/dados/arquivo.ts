import type { Copia } from '../../db/copia'
import { hojeSP } from '../../ui/datas'
import { plataformaAtual } from '../onboarding/platform'

/**
 * Texto simples (.txt) de propósito: o menu de compartilhar do Android não
 * aceita .json, e qualquer aparelho sabe guardar um .txt.
 */
export function arquivoDaCopia(copia: Copia): File {
  const nome = copia.conta.nome.trim().split(/\s+/)[0]?.normalize('NFD').replace(/[^a-zA-Z0-9]/g, '').toLowerCase()
  const partes = ['treino-copia', nome, hojeSP(new Date(copia.gerada_em))].filter(Boolean)
  return new File([JSON.stringify(copia)], `${partes.join('-')}.txt`, { type: 'text/plain' })
}

/** No celular, o menu de compartilhar; no computador (ou se ele falhar), download. */
export async function entregarArquivo(arquivo: File): Promise<'entregue' | 'cancelado'> {
  if (plataformaAtual() !== 'outra' && navigator.canShare?.({ files: [arquivo] })) {
    try {
      await navigator.share({ files: [arquivo] })
      return 'entregue'
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelado'
    }
  }
  const url = URL.createObjectURL(arquivo)
  const a = document.createElement('a')
  a.href = url
  a.download = arquivo.name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
  return 'entregue'
}
