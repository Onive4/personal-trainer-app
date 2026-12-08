import { useState } from 'react'
import { INFO_TECNICA } from '../../engine/tecnicas'
import { diaCurto } from '../../ui/datas'
import type { MemoriaDoExercicio } from '../progresso/registros'
import { textoMudanca, textoSerie, textoSeries } from './rotulos'

/** O que a pessoa fez da última vez e, ao abrir, os últimos treinos deste exercício. */
export function UltimaVez({ historico, parecido }: Pick<MemoriaDoExercicio, 'historico' | 'parecido'>) {
  const [aberto, setAberto] = useState(false)
  const ultima = historico[0]
  if (!ultima) {
    if (!parecido) return null
    return (
      <p className="rounded-xl bg-neutral-800/60 p-3 text-sm text-neutral-300">
        Num exercício parecido ({parecido.nome}) você usou <strong className="text-white">{textoSerie(parecido.serie)}</strong>. O peso aqui pode
        ser diferente: use só como referência.
      </p>
    )
  }
  return (
    <div className="rounded-xl bg-neutral-800/60 px-3">
      <button type="button" onClick={() => setAberto(!aberto)} aria-expanded={aberto} className="flex min-h-12 w-full items-center justify-between gap-2 py-2 text-left">
        <span className="min-w-0">
          <span className="block text-xs text-neutral-400">
            Última vez · {diaCurto(ultima.iniciada_em)}
            {ultima.leve && ' · semana leve'}
          </span>
          <span className="block font-semibold tabular-nums">{textoSeries(ultima.series)}</span>
        </span>
        <span className="shrink-0 text-sm text-orange-400">Histórico {aberto ? '▴' : '▾'}</span>
      </button>
      {aberto && (
        <ul className="flex flex-col divide-y divide-neutral-700 border-t border-neutral-700 pb-2">
          {historico.map((t) => {
            const mudou = textoMudanca(t)
            return (
              <li key={t.session_id} className="py-2">
                <p className="flex justify-between gap-2 text-sm">
                  <span className="text-neutral-400">
                    {diaCurto(t.iniciada_em)}
                    {t.leve && ' · semana leve'}
                  </span>
                  {mudou && <span className={`shrink-0 ${t.mudanca!.valor > 0 ? 'font-semibold text-emerald-300' : 'text-neutral-400'}`}>{mudou}</span>}
                </p>
                <p className="tabular-nums">
                  {textoSeries(t.series.filter((s) => !s.tecnica))}
                  {t.series.filter((s) => s.tecnica).map((s) => (
                    <span key={s.id} className="block text-sm text-violet-300">
                      {textoSerie(s)} · {INFO_TECNICA[s.tecnica!].nome.toLowerCase()}
                    </span>
                  ))}
                </p>
              </li>
            )
          })}
          {historico.length === 1 && <li className="py-2 text-sm text-neutral-400">No próximo treino, a comparação aparece aqui.</li>}
        </ul>
      )}
    </div>
  )
}
