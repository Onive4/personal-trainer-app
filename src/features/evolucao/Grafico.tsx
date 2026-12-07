import { lazy, Suspense, type ComponentProps, type ComponentType } from 'react'
import type Linha from './GraficoLinha'

type Props = ComponentProps<typeof Linha>

// A biblioteca de gráficos fica num arquivo separado: só pesa para quem abre a
// evolução. Se o arquivo não vier (app antigo aberto depois de uma atualização),
// a tela continua de pé.
const GraficoLinha = lazy(
  (): Promise<{ default: ComponentType<Props> }> =>
    import('./GraficoLinha').catch(() => ({
      default: () => <p className="text-sm text-neutral-400">Não deu para abrir o gráfico. Feche e abra o app.</p>,
    })),
)

export function Grafico(props: Props) {
  return (
    <Suspense fallback={<div className="h-44" />}>
      <GraficoLinha {...props} />
    </Suspense>
  )
}
