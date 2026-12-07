import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/schema'
import { Tela } from '../../ui/Tela'
import { escolhaPendente, mudarCompartilhamento } from './compartilhado'

/** Duas chaves, desligadas por padrão. Cada pessoa decide só sobre os próprios dados. */
export function CompartilharScreen({ userId, onVoltar }: { userId: string; onVoltar: () => void }) {
  const dados = useLiveQuery(async () => ({ perfil: await db.profiles.get(userId), pendente: await escolhaPendente() }), [userId])
  if (!dados) return null
  const { perfil, pendente } = dados
  return (
    <Tela titulo="Compartilhar" onVoltar={onVoltar}>
      <p className="text-neutral-300">
        Escolha o que a outra pessoa que usa este app pode ver de você. Ela só olha, não muda nada. Você pode desligar quando quiser.
      </p>
      {!perfil ? (
        <p className="text-neutral-300">Abra o app com internet uma vez para poder escolher.</p>
      ) : (
        <>
          <Chave
            titulo="Mostrar meus treinos"
            detalhe="Exercícios, pesos, repetições, recordes, frequência e treinos anteriores."
            ligada={perfil.compartilhar_progresso}
            onMudar={(v) => void mudarCompartilhamento(userId, { compartilhar_progresso: v })}
          />
          <Chave
            titulo="Mostrar meu peso e medidas"
            detalhe="Pesagens e medidas do corpo, como cintura e braço."
            ligada={!!perfil.compartilhar_medidas}
            onMudar={(v) => void mudarCompartilhamento(userId, { compartilhar_medidas: v })}
          />
          {pendente !== 'nao' && (
            <p role="status" className="rounded-xl border border-amber-700 p-3 text-sm text-amber-200">
              {pendente === 'esperando'
                ? 'Sua escolha está guardada e passa a valer quando for enviada. Sem internet, isso espera o sinal voltar.'
                : 'Não deu para enviar sua escolha, e ela ainda não está valendo. Com internet, toque na opção de novo.'}
            </p>
          )}
        </>
      )}
      <section className="flex flex-col gap-2 rounded-2xl bg-neutral-900 p-4 text-sm text-neutral-300">
        <h2 className="text-base font-semibold text-white">O que nunca é mostrado</h2>
        <p>Questionário de saúde, cuidados e liberação médica.</p>
        <p>Como você estava no dia, como achou cada exercício e observações.</p>
        <p>Nutrição, gordura estimada, altura e data de nascimento.</p>
      </section>
      <p className="text-sm text-neutral-400">
        Ao desligar, o acesso é cortado assim que a escolha é enviada. O que já estava no outro celular some na próxima vez que ele abrir o app com internet.
      </p>
    </Tela>
  )
}

function Chave({ titulo, detalhe, ligada, onMudar }: { titulo: string; detalhe: string; ligada: boolean; onMudar: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={ligada}
      onClick={() => onMudar(!ligada)}
      className="flex min-h-20 items-center justify-between gap-4 rounded-2xl bg-neutral-900 p-4 text-left active:bg-neutral-800"
    >
      <span className="flex flex-col gap-1">
        <span className="text-lg leading-tight font-semibold">{titulo}</span>
        <span className="text-sm text-neutral-400">{detalhe}</span>
        <span className={`text-sm font-semibold ${ligada ? 'text-emerald-400' : 'text-neutral-400'}`}>{ligada ? 'Ligado' : 'Desligado'}</span>
      </span>
      <span aria-hidden className={`flex h-8 w-14 shrink-0 items-center rounded-full p-1 ${ligada ? 'justify-end bg-emerald-600' : 'justify-start bg-neutral-700'}`}>
        <span className="size-6 rounded-full bg-white" />
      </span>
    </button>
  )
}
