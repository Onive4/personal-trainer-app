import { useEffect, useState, type ChangeEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { idsNoServidor } from '../../api/copia'
import { enviarFila, sincronizarTudo } from '../../api/sincronizacao'
import { analisarCopia, CopiaInvalida, lerCopia, montarCopia, restaurar, type Copia, type Restauracao, type TabelaCopia } from '../../db/copia'
import { db } from '../../db/schema'
import { Button } from '../../ui/Button'
import { Tela } from '../../ui/Tela'
import { diaHora, formatarData } from '../../ui/datas'
import { arquivoDaCopia, entregarArquivo } from './arquivo'
import { marcarCopia, ultimaCopia } from './lembrete'

const ROTULOS: [TabelaCopia, string, string][] = [
  ['sessions', 'treino', 'treinos'],
  ['set_logs', 'série', 'séries'],
  ['mesocycles', 'plano de treino', 'planos de treino'],
  ['measurements', 'registro de peso e medidas', 'registros de peso e medidas'],
  ['anamneses', 'questionário', 'questionários'],
  ['nutrition_targets', 'meta de nutrição', 'metas de nutrição'],
  ['gyms', 'academia', 'academias'],
]

const contar = (t: Record<TabelaCopia, unknown[]>) =>
  ROTULOS.flatMap(([tabela, um, varios]) => (t[tabela].length ? [`${t[tabela].length} ${t[tabela].length === 1 ? um : varios}`] : []))

const ERROS = {
  invalido: 'Este arquivo não é uma cópia do app ou está estragado. Nada foi mudado.',
  versao_nova: 'Esta cópia foi feita numa versão mais nova do app. Feche e abra o app com internet para atualizar e tente de novo.',
  outra_conta: 'Esta cópia é de outra conta, e a sua já tem dados. Para não misturar, ela só pode entrar numa conta vazia. Nada foi mudado.',
  sem_internet: 'Esta cópia é de outra conta. Para conferir se a sua está vazia, é preciso internet. Nada foi mudado.',
  falha: 'Não deu para restaurar agora. Nada foi mudado. Tente de novo.',
}

const ESPERA_MAXIMA_MS = 8000

export function MeusDadosScreen({ userId, onVoltar }: { userId: string; onVoltar: () => void }) {
  return (
    <Tela titulo="Meus dados" onVoltar={onVoltar}>
      <p className="text-neutral-300">
        Seus registros ficam neste aparelho e na sua conta. Uma cópia guardada em outro lugar protege você se algo acontecer com os dois.
      </p>
      <Salvar userId={userId} />
      <RestaurarCopia userId={userId} />
    </Tela>
  )
}

function Salvar({ userId }: { userId: string }) {
  // Montada antes do toque: o menu de compartilhar só abre logo depois dele.
  const pronta = useLiveQuery(() => montarCopia(userId), [userId])
  const [conferindo, setConferindo] = useState(navigator.onLine)
  const [ultima, setUltima] = useState(() => ultimaCopia(userId))

  // Aparelho novo pode não ter baixado tudo ainda. Sem sinal, vale o que está aqui.
  useEffect(() => {
    if (!navigator.onLine) return
    let vivo = true
    const fim = () => vivo && setConferindo(false)
    const limite = setTimeout(fim, ESPERA_MAXIMA_MS)
    void sincronizarTudo(userId).then(fim)
    return () => {
      vivo = false
      clearTimeout(limite)
    }
  }, [userId])

  const itens = pronta ? contar(pronta.copia.tabelas) : []
  const salvar = async () => {
    if (!pronta) return
    if ((await entregarArquivo(arquivoDaCopia(pronta.copia))) === 'cancelado') return
    marcarCopia(userId)
    setUltima(ultimaCopia(userId))
  }

  return (
    <section className="flex flex-col gap-3 rounded-2xl bg-neutral-900 p-4">
      <h2 className="text-lg font-semibold">Salvar uma cópia</h2>
      <p className="text-sm text-neutral-400">{ultima ? `Última cópia neste aparelho: ${diaHora(ultima)}.` : 'Nenhuma cópia feita neste aparelho.'}</p>
      {pronta && (
        <p className="text-sm text-neutral-300">{itens.length ? `Entram: ${itens.join(', ')}.` : 'Ainda não há registros para copiar.'}</p>
      )}
      {!!pronta?.ignorados && (
        <p className="text-sm text-amber-200">
          {pronta.ignorados === 1 ? '1 registro com problema ficou' : `${pronta.ignorados} registros com problema ficaram`} de fora.
        </p>
      )}
      <Button disabled={!pronta || conferindo || !itens.length} onClick={() => void salvar()}>
        {conferindo ? 'Conferindo seus dados…' : 'Salvar cópia'}
      </Button>
      <p className="text-sm text-neutral-400">
        O arquivo inclui seu questionário de saúde e não tem senha. Guarde num lugar só seu, como Arquivos ou Drive, e não mande em grupos.
      </p>
    </section>
  )
}

type Estado =
  | { fase: 'inicio' }
  | { fase: 'lendo' }
  | { fase: 'erro'; texto: string }
  | { fase: 'confirmar'; copia: Copia; r: Restauracao }
  | { fase: 'gravando' }
  | { fase: 'pronto'; itens: string[] }

function RestaurarCopia({ userId }: { userId: string }) {
  const [estado, setEstado] = useState<Estado>({ fase: 'inicio' })
  const pendentes = useLiveQuery(() => db.sync_outbox.count(), [])

  const escolher = async (e: ChangeEvent<HTMLInputElement>) => {
    const arquivo = e.target.files?.[0]
    // Permite escolher o mesmo arquivo de novo.
    e.target.value = ''
    if (!arquivo) return
    setEstado({ fase: 'lendo' })
    try {
      const copia = lerCopia(await arquivo.text())
      // Primeiro traz o que já está na conta, para só contar o que falta de verdade.
      if (navigator.onLine) await sincronizarTudo(userId)
      const a = await analisarCopia(userId, copia, await idsNoServidor(userId))
      setEstado(a.ok ? { fase: 'confirmar', copia, r: a.restauracao } : { fase: 'erro', texto: ERROS[a.motivo] })
    } catch (erro) {
      setEstado({ fase: 'erro', texto: ERROS[erro instanceof CopiaInvalida ? erro.motivo : 'falha'] })
    }
  }

  const confirmar = async (r: Restauracao) => {
    setEstado({ fase: 'gravando' })
    try {
      await restaurar(userId, r)
      setEstado({ fase: 'pronto', itens: contar(r.enviar) })
      void enviarFila().then(enviarFila).catch(() => {})
    } catch {
      setEstado({ fase: 'erro', texto: ERROS.falha })
    }
  }

  const ocupado = estado.fase === 'lendo' || estado.fase === 'gravando'
  return (
    <section className="flex flex-col gap-3 rounded-2xl bg-neutral-900 p-4">
      <h2 className="text-lg font-semibold">Restaurar uma cópia</h2>
      {estado.fase === 'confirmar' ? (
        <>
          <p className="text-neutral-300">
            Cópia {estado.copia.conta.nome && `de ${estado.copia.conta.nome}, `}feita em {formatarData(estado.copia.gerada_em)}.
          </p>
          {estado.r.total === 0 ? (
            <>
              <p className="text-emerald-400">Nada faltando: tudo desta cópia já está na sua conta.</p>
              <Button variante="texto" onClick={() => setEstado({ fase: 'inicio' })}>
                Fechar
              </Button>
            </>
          ) : (
            <>
              <p className="text-neutral-300">
                Faltam na sua conta: <strong className="text-white">{contar(estado.r.enviar).join(', ') || `${estado.r.total} registros`}</strong>.
              </p>
              <p className="text-sm text-neutral-400">Só entra o que falta. Nada do que você já tem é apagado ou trocado.</p>
              <Button onClick={() => void confirmar(estado.r)}>Restaurar</Button>
              <Button variante="texto" onClick={() => setEstado({ fase: 'inicio' })}>
                Cancelar
              </Button>
            </>
          )}
        </>
      ) : (
        <>
          {estado.fase === 'inicio' && <p className="text-sm text-neutral-400">Escolha o arquivo que você salvou. Antes de mudar algo, o app mostra o que falta.</p>}
          {estado.fase === 'erro' && (
            <p role="alert" className="text-amber-200">
              {estado.texto}
            </p>
          )}
          {estado.fase === 'pronto' && (
            <p role="status" className="text-emerald-400">
              Pronto. {estado.itens.length ? `Voltaram: ${estado.itens.join(', ')}.` : 'Seus registros voltaram.'}
              {!!pendentes && ' Falta enviar para a sua conta: isso acontece sozinho, com internet.'}
            </p>
          )}
          <label
            className={`flex min-h-12 items-center justify-center rounded-xl bg-neutral-800 px-4 text-lg font-semibold focus-within:outline-2 focus-within:outline-orange-500 active:bg-neutral-700 ${ocupado ? 'opacity-50' : ''}`}
          >
            {estado.fase === 'lendo' ? 'Conferindo o arquivo…' : estado.fase === 'gravando' ? 'Restaurando…' : 'Escolher arquivo'}
            <input type="file" className="sr-only" disabled={ocupado} onChange={(e) => void escolher(e)} />
          </label>
        </>
      )}
    </section>
  )
}
