import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../../db/schema'
import { Button } from '../../ui/Button'
import { num } from '../../ui/datas'
import { anamneseAtual, metaAtual, ultimaMedida } from '../perfil/registros'
import { ROTULO_NIVEL, ROTULO_OBJETIVO } from '../anamnese/rotulos'
import { academiaAtiva } from '../academias/registros'
import { programaAtual } from '../programa/registros'
import { planejamento, sessaoEmAndamento } from '../sessao/registros'
import { sugestoesAtuais } from '../progresso/registros'
import { useCatalogo } from '../exercicios/useCatalogo'
import { dispensarLembrete, lembrarCopia } from '../dados/lembrete'
import { voltarParaMim } from '../evolucao/usePessoa'

interface Props {
  userId: string
  email: string | null
  nomeDaSessao: string | null
  online: boolean
  onIr: (caminho: string) => void
  onSair: () => Promise<void>
}

export function HomeScreen({ userId, email, nomeDaSessao, online, onIr, onSair }: Props) {
  const catalogo = useCatalogo()
  useEffect(voltarParaMim, [])
  const [dispensado, setDispensado] = useState(false)
  const lembrete = useLiveQuery(async () => {
    const feitas = await db.sessions.where('[profile_id+status]').equals([userId, 'concluida']).toArray()
    return lembrarCopia(userId, feitas.map((s) => s.data_realizada).sort()[0] ?? null)
  }, [userId])
  const sugestoes = useLiveQuery(async () => {
    if (!catalogo) return []
    await Promise.all([db.interventions.count(), db.set_logs.count(), db.sessions.count()])
    return (await sugestoesAtuais(userId, catalogo))?.lista ?? []
  }, [userId, catalogo])
  // A tela lê do Dexie; a rede só atualiza o espelho em segundo plano.
  const dados = useLiveQuery(async () => {
    const [perfil, anamnese, meta, medida, rascunho, pendentes, gym, programa, proposta, emAndamento, plano] = await Promise.all([
      db.profiles.get(userId),
      anamneseAtual(userId),
      metaAtual(userId),
      ultimaMedida(userId),
      db.rascunhos_anamnese.get(userId),
      db.sync_outbox.count(),
      academiaAtiva(userId),
      programaAtual(userId),
      db.propostas.get(userId),
      sessaoEmAndamento(userId),
      planejamento(userId),
    ])
    return { perfil, anamnese, meta, medida, rascunho, pendentes, gym, programa, proposta, emAndamento, plano }
  }, [userId])

  // Perfil local primeiro; na primeira abertura, o nome que veio no login.
  const nome = dados?.perfil?.nome || nomeDaSessao || email || 'você'
  const anamnese = dados?.anamnese

  return (
    <main className="tela mx-auto flex min-h-dvh max-w-md flex-col gap-5">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Olá, {nome}</h1>
        <span
          className={`rounded-full px-3 py-1 text-sm ${
            online ? 'bg-emerald-900 text-emerald-200' : 'bg-amber-900 text-amber-200'
          }`}
        >
          {online ? 'Online' : 'Offline'}
        </span>
      </header>

      {dados && !anamnese && (
        <section className="flex flex-col gap-3 rounded-2xl bg-neutral-900 p-4">
          <h2 className="text-lg font-semibold">Comece pelo questionário</h2>
          <p className="text-neutral-300">
            São 7 etapas rápidas sobre saúde, rotina e objetivo. Com elas o app monta seu treino, seus cuidados e
            metas.
          </p>
          <Button onClick={() => onIr('/anamnese')}>{dados.rascunho ? 'Continuar questionário' : 'Responder questionário'}</Button>
          <Button variante="texto" onClick={() => onIr('/dados')}>
            Tenho uma cópia dos meus dados
          </Button>
        </section>
      )}

      {anamnese?.clearance_status === 'orientar_avaliacao' && (
        <section className="flex flex-col gap-3 rounded-2xl border border-amber-700 p-4">
          <h2 className="text-lg font-semibold">Avaliação médica recomendada</h2>
          <p className="text-neutral-300">O treino fica bloqueado até você registrar a liberação.</p>
          <Button onClick={() => onIr('/avaliacao')}>Ver detalhes</Button>
        </section>
      )}

      {anamnese && dados?.plano?.faseConcluida && !dados.emAndamento && (
        <section className="flex flex-col gap-3 rounded-2xl bg-sky-500 p-4 text-black">
          <div>
            <p className="text-sm font-medium">Fase concluída!</p>
            <p className="text-xl font-bold">Veja como foi e monte a próxima</p>
          </div>
          <button
            type="button"
            onClick={() => onIr('/progresso/fase')}
            className="min-h-14 rounded-xl bg-black text-lg font-bold text-white active:bg-neutral-800"
          >
            Ver resultado
          </button>
          <button type="button" onClick={() => onIr('/treino')} className="min-h-12 text-sm font-medium underline underline-offset-2">
            Treinar mais uma vez antes
          </button>
        </section>
      )}

      {!!sugestoes?.length && !dados?.emAndamento && !dados?.plano?.faseConcluida && (
        <button
          type="button"
          onClick={() => onIr('/progresso/sugestoes')}
          className="flex flex-col gap-1 rounded-2xl border border-orange-500 bg-neutral-900 p-4 text-left active:bg-neutral-800"
        >
          <span className="text-sm text-orange-300">O app tem {sugestoes.length === 1 ? 'uma sugestão' : `${sugestoes.length} sugestões`}</span>
          <span className="text-lg font-semibold">{sugestoes[0]!.titulo}</span>
          <span className="text-sm text-neutral-400">Nada muda sem você aceitar.</span>
        </button>
      )}

      {anamnese && anamnese.clearance_status !== 'orientar_avaliacao' && dados?.plano && (!dados.plano.faseConcluida || dados.emAndamento) && (
        <section className="flex flex-col gap-3 rounded-2xl bg-orange-500 p-4 text-black">
          <div>
            <p className="text-sm font-medium">{dados.emAndamento ? 'Treino em andamento' : 'Treino de hoje'}</p>
            <p className="text-xl font-bold">
              Treino {dados.emAndamento?.dia ?? dados.plano.dia}
              {dados.plano.nomesDias[(dados.emAndamento?.dia ?? dados.plano.dia) - 1]
                ? ` · ${dados.plano.nomesDias[(dados.emAndamento?.dia ?? dados.plano.dia) - 1]}`
                : ''}
            </p>
            <p className="text-sm">
              Semana {dados.emAndamento?.semana ?? dados.plano.semana} de {dados.plano.atual.mesociclo.semanas}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onIr('/treino')}
            className="min-h-14 rounded-xl bg-black text-lg font-bold text-white active:bg-neutral-800"
          >
            {dados.emAndamento ? 'Continuar treino' : 'Começar'}
          </button>
        </section>
      )}

      {anamnese && anamnese.clearance_status !== 'orientar_avaliacao' && (
        <button
          type="button"
          onClick={() => onIr('/programa')}
          className="flex flex-col gap-1 rounded-2xl border border-orange-500/60 bg-neutral-900 p-4 text-left active:bg-neutral-800"
        >
          <span className="text-sm text-orange-300">Seu treino</span>
          <span className="text-lg font-semibold">
            {dados?.programa
              ? dados.programa.programa.nome
              : dados?.proposta
                ? 'Treino sugerido esperando você'
                : dados?.gym
                  ? 'Montar meu treino'
                  : 'Cadastre a academia para montar'}
          </span>
          {dados?.programa && (
            <span className="text-sm text-neutral-400">
              {dados.programa.programa.dias_semana} treinos por semana · fase de {dados.programa.mesociclo.semanas} semanas
            </span>
          )}
        </button>
      )}

      {anamnese && (
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => onIr('/evolucao')}
            className="flex min-h-24 flex-col justify-between rounded-2xl bg-neutral-900 p-4 text-left active:bg-neutral-800"
          >
            <span className="text-sm text-neutral-400">Evolução</span>
            <span className="text-lg leading-tight font-semibold">O que progrediu</span>
          </button>
          <button
            type="button"
            onClick={() => onIr('/historico')}
            className="flex min-h-24 flex-col justify-between rounded-2xl bg-neutral-900 p-4 text-left active:bg-neutral-800"
          >
            <span className="text-sm text-neutral-400">Histórico</span>
            <span className="text-lg leading-tight font-semibold">Treinos anteriores</span>
          </button>
        </div>
      )}

      {anamnese && anamnese.clearance_status !== 'orientar_avaliacao' && (
        <button
          type="button"
          onClick={() => onIr('/avaliacao')}
          className="flex flex-col gap-1 rounded-2xl bg-neutral-900 p-4 text-left active:bg-neutral-800"
        >
          <span className="text-sm text-neutral-400">Sua avaliação</span>
          <span className="text-lg font-semibold">
            {ROTULO_NIVEL[anamnese.nivel]} · {ROTULO_OBJETIVO[anamnese.objetivo]}
          </span>
          <span className="text-sm text-neutral-400">
            {anamnese.constraints.length === 0
              ? 'Sem cuidados especiais'
              : `${anamnese.constraints.length} ${anamnese.constraints.length === 1 ? 'cuidado' : 'cuidados'} no treino`}
          </span>
        </button>
      )}

      {anamnese && (
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => onIr('/medidas')}
            className="flex min-h-24 flex-col justify-between rounded-2xl bg-neutral-900 p-4 text-left active:bg-neutral-800"
          >
            <span className="text-sm text-neutral-400">Medidas</span>
            <span className="text-xl font-semibold">{dados?.medida ? `${num(dados.medida.peso_kg)} kg` : '—'}</span>
          </button>
          <button
            type="button"
            onClick={() => onIr('/nutricao')}
            className="flex min-h-24 flex-col justify-between rounded-2xl bg-neutral-900 p-4 text-left active:bg-neutral-800"
          >
            <span className="text-sm text-neutral-400">Nutrição</span>
            <span className="text-xl font-semibold">{dados?.meta ? `${dados.meta.kcal_alvo} kcal` : '—'}</span>
          </button>
        </div>
      )}

      {dados && (
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => onIr('/academias')}
            className="flex min-h-24 flex-col justify-between rounded-2xl bg-neutral-900 p-4 text-left active:bg-neutral-800"
          >
            <span className="text-sm text-neutral-400">Academia</span>
            <span className="truncate text-lg font-semibold">{dados.gym?.nome ?? 'Cadastrar'}</span>
          </button>
          <button
            type="button"
            onClick={() => onIr('/exercicios')}
            className="flex min-h-24 flex-col justify-between rounded-2xl bg-neutral-900 p-4 text-left active:bg-neutral-800"
          >
            <span className="text-sm text-neutral-400">Exercícios</span>
            <span className="text-lg font-semibold">Catálogo</span>
          </button>
        </div>
      )}

      {lembrete && !dispensado && !dados?.emAndamento && (
        <section className="flex flex-col gap-2 rounded-2xl border border-neutral-800 p-4">
          <p className="text-neutral-300">Faz mais de um mês que você não salva uma cópia dos seus dados neste aparelho.</p>
          <div className="grid grid-cols-2 gap-2">
            <Button variante="secundario" onClick={() => onIr('/dados')}>
              Salvar cópia
            </Button>
            <Button
              variante="texto"
              onClick={() => {
                dispensarLembrete(userId)
                setDispensado(true)
              }}
            >
              Agora não
            </Button>
          </div>
        </section>
      )}

      {!!dados?.pendentes && (
        <p className="text-sm text-neutral-500">
          {dados.pendentes} {dados.pendentes === 1 ? 'registro aguardando' : 'registros aguardando'} envio
          {online ? '…' : ' (sem sinal).'}
        </p>
      )}

      <div className="mt-auto flex flex-col gap-3">
        <Button variante="secundario" onClick={() => onIr('/dados')}>
          Meus dados
        </Button>
        <Button variante="secundario" onClick={() => void onSair()}>
          Sair
        </Button>
      </div>
    </main>
  )
}
