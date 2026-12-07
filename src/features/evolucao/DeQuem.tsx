import type { Compartilhado } from '../../db/schema'
import { EscolhaUma } from '../../ui/Escolha'
import { Tela } from '../../ui/Tela'
import { diaHora } from '../../ui/datas'
import { primeiroNome } from './usePessoa'

interface Props {
  pessoas: Compartilhado[]
  pessoa: Compartilhado | null
  onEscolher: (id: string | null) => void
}

/** "Eu" ou a outra pessoa. Só aparece quando alguém liberou alguma coisa. */
export function DeQuem({ pessoas, pessoa, onEscolher }: Props) {
  if (!pessoas.length) return null
  return (
    <div className="flex flex-col gap-2">
      <EscolhaUma
        opcoes={[{ valor: '', rotulo: 'Eu' }, ...pessoas.map((p) => ({ valor: p.id, rotulo: primeiroNome(p) }))]}
        valor={pessoa?.id ?? ''}
        onChange={(v) => onEscolher(v || null)}
      />
      {pessoa && <p className="text-sm text-neutral-400">Só para ver. Atualizado em {diaHora(pessoa.atualizado_em)}.</p>}
    </div>
  )
}

export function NaoCompartilhaMais({ onVoltar }: { onVoltar: () => void }) {
  return (
    <Tela titulo="Evolução" onVoltar={onVoltar}>
      <p className="text-neutral-300">Esta evolução não está mais compartilhada com você.</p>
    </Tela>
  )
}
