import { useLiveQuery } from 'dexie-react-hooks'
import { InicioTreinoScreen } from './InicioTreinoScreen'
import { SessaoScreen } from './SessaoScreen'
import { sessaoEmAndamento } from './registros'

interface Props {
  userId: string
  onVoltar: () => void
  onIr: (caminho: string, substituir?: boolean) => void
  onAbrirExercicio: (slug: string) => void
}

/** /treino: continua o treino em andamento ou começa um novo. */
export function TreinoScreen({ userId, onVoltar, onIr, onAbrirExercicio }: Props) {
  const sessao = useLiveQuery(async () => (await sessaoEmAndamento(userId)) ?? null, [userId])
  if (sessao === undefined) return null
  if (sessao) return <SessaoScreen sessao={sessao} onVoltar={onVoltar} onIr={onIr} onAbrirExercicio={onAbrirExercicio} />
  return <InicioTreinoScreen userId={userId} onVoltar={onVoltar} onIr={onIr} />
}
