import { useEffect, useSyncExternalStore } from 'react'
import { sincronizarPerfil } from '../../api/profiles'
import { enviarFila, sincronizarTudo } from '../../api/sincronizacao'
import { db } from '../../db/schema'
import { useRota } from '../../ui/rota'
import { AnamneseScreen } from '../anamnese/AnamneseScreen'
import { ResumoScreen } from '../anamnese/ResumoScreen'
import { MedidasScreen } from '../medidas/MedidasScreen'
import { NutricaoScreen } from '../nutricao/NutricaoScreen'
import { HomeScreen } from './HomeScreen'
import { AcademiasScreen } from '../academias/AcademiasScreen'
import { ExerciciosScreen } from '../exercicios/ExerciciosScreen'
import { ExercicioScreen } from '../exercicios/ExercicioScreen'
import { ProgramaScreen } from '../programa/ProgramaScreen'
import { PropostaScreen } from '../programa/PropostaScreen'
import { TreinoScreen } from '../sessao/TreinoScreen'
import { ResumoSessaoScreen } from '../sessao/ResumoSessaoScreen'
import { SugestoesScreen } from '../progresso/SugestoesScreen'
import { FimDaFaseScreen } from '../progresso/FimDaFaseScreen'

function assinarConexao(f: () => void) {
  window.addEventListener('online', f)
  window.addEventListener('offline', f)
  return () => {
    window.removeEventListener('online', f)
    window.removeEventListener('offline', f)
  }
}

export function useOnline() {
  return useSyncExternalStore(assinarConexao, () => navigator.onLine)
}

interface Props {
  userId: string
  email: string | null
  nomeDaSessao: string | null
  onSair: () => Promise<void>
}

/** Telas de quem está logado. Sincroniza ao abrir e sempre que o sinal volta. */
export function AreaLogada({ userId, email, nomeDaSessao, onSair }: Props) {
  const online = useOnline()
  const { caminho, ir, voltar } = useRota()

  useEffect(() => {
    if (!online) return
    void sincronizarPerfil(userId)
    void sincronizarTudo(userId)
  }, [userId, online])

  // Ao voltar para o app (tela desbloqueada, troca de aplicativo), envia o que ficou pendente.
  // E, enquanto houver algo na fila, tenta de novo a cada 30 s.
  useEffect(() => {
    const aoVoltar = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) void sincronizarTudo(userId)
    }
    document.addEventListener('visibilitychange', aoVoltar)
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void db.sync_outbox.count().then((n) => (n > 0 ? enviarFila() : undefined))
      }
    }, 30_000)
    return () => {
      document.removeEventListener('visibilitychange', aoVoltar)
      clearInterval(timer)
    }
  }, [userId])

  if (caminho.startsWith('/exercicios/')) {
    return (
      <ExercicioScreen
        key={caminho}
        userId={userId}
        slug={decodeURIComponent(caminho.slice('/exercicios/'.length))}
        onVoltar={voltar}
        onAbrir={(s) => ir(`/exercicios/${encodeURIComponent(s)}`)}
        onAcademias={() => ir('/academias')}
      />
    )
  }

  const abrirExercicio = (s: string) => ir(`/exercicios/${encodeURIComponent(s)}`)

  if (caminho.startsWith('/treino/fim/')) {
    return <ResumoSessaoScreen sessionId={caminho.slice('/treino/fim/'.length)} onInicio={() => ir('/', true)} />
  }

  switch (caminho) {
    case '/progresso/sugestoes':
      return <SugestoesScreen userId={userId} onVoltar={voltar} />
    case '/progresso/fase':
      return <FimDaFaseScreen userId={userId} onVoltar={voltar} onIr={ir} />
    case '/treino':
      return <TreinoScreen userId={userId} onVoltar={voltar} onIr={ir} onAbrirExercicio={abrirExercicio} />
    case '/programa':
      return <ProgramaScreen userId={userId} onVoltar={voltar} onIr={ir} onAbrirExercicio={abrirExercicio} />
    case '/programa/proposta':
      return (
        <PropostaScreen
          userId={userId}
          onVoltar={voltar}
          onAprovado={() => ir('/programa', true)}
          onAbrirExercicio={abrirExercicio}
        />
      )
    case '/academias':
      return <AcademiasScreen userId={userId} onVoltar={voltar} />
    case '/exercicios':
      return (
        <ExerciciosScreen userId={userId} onVoltar={voltar} onAbrir={(s) => ir(`/exercicios/${encodeURIComponent(s)}`)} />
      )
    case '/anamnese':
      return <AnamneseScreen userId={userId} onVoltar={voltar} onConcluir={() => ir('/avaliacao', true)} />
    case '/avaliacao':
      return (
        <ResumoScreen
          userId={userId}
          onVoltar={() => ir('/', true)}
          onRefazer={() => ir('/anamnese')}
          onNutricao={() => ir('/nutricao')}
        />
      )
    case '/medidas':
      return <MedidasScreen userId={userId} onVoltar={voltar} />
    case '/nutricao':
      return <NutricaoScreen userId={userId} onVoltar={voltar} onAnamnese={() => ir('/avaliacao')} />
    default:
      return (
        <HomeScreen
          userId={userId}
          email={email}
          nomeDaSessao={nomeDaSessao}
          online={online}
          onIr={ir}
          onSair={onSair}
        />
      )
  }
}
