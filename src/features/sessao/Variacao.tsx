import { useState } from 'react'
import { INFO_TECNICA, type Tecnica } from '../../engine/tecnicas'

interface Props {
  tecnica: Tecnica
  /** Quando aparece na lista do treino, diz em que série vale. */
  rotulo?: string
  /** "Fazer normal": a pessoa decide na hora. */
  onNormal?: () => void
}

/** Uma variação de série: o nome, o que é em uma linha e, ao abrir, o passo a passo. */
export function Variacao({ tecnica, rotulo, onNormal }: Props) {
  const [aberta, setAberta] = useState(false)
  const t = INFO_TECNICA[tecnica]
  return (
    <div className="rounded-xl border border-violet-800 bg-violet-950/40 p-3">
      <p className="text-sm text-neutral-200">
        {rotulo && <span className="text-neutral-400">{rotulo}: </span>}
        <strong className="text-violet-200">{t.nome}</strong> · {t.resumo}
      </p>
      {aberta && (
        <div className="mt-2 flex flex-col gap-2 text-sm text-neutral-200">
          <ol className="flex list-decimal flex-col gap-1 pl-5">
            {t.passos.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ol>
          <p>
            <strong>Para que serve:</strong> {t.porque}
          </p>
          <p>
            <strong>No registro:</strong> {t.anotar}
          </p>
          <p className="text-neutral-400">Sentiu dor ou tontura? Pare e faça a série normal.</p>
        </div>
      )}
      <div className="mt-1 flex gap-5">
        <button type="button" onClick={() => setAberta(!aberta)} aria-expanded={aberta} className="min-h-12 text-sm font-semibold text-violet-300">
          {aberta ? 'Fechar' : 'Como fazer'}
        </button>
        {onNormal && (
          <button type="button" onClick={onNormal} className="min-h-12 text-sm text-neutral-300">
            Fazer normal
          </button>
        )}
      </div>
    </div>
  )
}
