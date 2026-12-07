import { useLiveQuery } from 'dexie-react-hooks'
import { forcaDoExercicio, inicioDoPeriodo } from '../../engine/evolucao'
import { Button } from '../../ui/Button'
import { EscolhaUma } from '../../ui/Escolha'
import { AvisoEstimativa, Tela } from '../../ui/Tela'
import { formatarData, hojeSP } from '../../ui/datas'
import { useCatalogo } from '../exercicios/useCatalogo'
import { textoSerie } from '../sessao/rotulos'
import { Grafico } from './Grafico'
import type { Compartilhado } from '../../db/schema'
import { NaoCompartilhaMais } from './DeQuem'
import { treinosPassados } from './registros'
import { primeiroNome, usePessoa } from './usePessoa'
import { PERIODOS, SITUACAO, usePeriodo } from './rotulos'

interface Props {
  userId: string
  slug: string
  onVoltar: () => void
  onComoFazer: () => void
}

/** A linha de um exercício e, embaixo, a melhor série de cada treino. */
export function EvolucaoExercicioScreen(props: Props) {
  const p = usePessoa(props.userId, { soTreinos: true })
  if (!p) return null
  if (p.sumiu) return <NaoCompartilhaMais onVoltar={props.onVoltar} />
  return <Exercicio {...props} pessoa={p.pessoa} />
}

function Exercicio({ userId, slug, onVoltar, onComoFazer, pessoa }: Props & { pessoa: Compartilhado | null }) {
  const catalogo = useCatalogo()
  const treinos = useLiveQuery(() => treinosPassados(userId, pessoa), [userId, pessoa])
  const [periodo, setPeriodo] = usePeriodo()
  if (!catalogo || !treinos) return null

  const f = forcaDoExercicio(slug, treinos, inicioDoPeriodo(periodo, hojeSP()))
  const comPeso = f.agora?.tipo_carga === 'kg' || f.agora?.tipo_carga === 'placas'

  return (
    <Tela titulo={catalogo.find((e) => e.slug === slug)?.nome_pt ?? 'Exercício'} onVoltar={onVoltar}>
      {pessoa && <p className="-mt-3 text-neutral-400">Treinos de {primeiroNome(pessoa)}</p>}
      <EscolhaUma opcoes={PERIODOS} valor={periodo} onChange={setPeriodo} colunas={3} />

      <section className="flex flex-col gap-3 rounded-2xl bg-neutral-900 p-4">
        {f.situacao === 'sem_dados' || !f.antes || !f.agora ? (
          <p className="text-neutral-300">
            {f.pontos.length === 0 ? 'Nenhum treino para comparar neste período.' : 'Só um treino neste período. No próximo, a linha aparece aqui.'}
          </p>
        ) : (
          <>
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-lg font-semibold">
                {textoSerie(f.antes)} → {textoSerie(f.agora)}
              </p>
              <span className={`shrink-0 font-semibold ${SITUACAO[f.situacao].cor}`}>{SITUACAO[f.situacao].rotulo}</span>
            </div>
            <Grafico
              descricao={`Força de ${textoSerie(f.antes)} para ${textoSerie(f.agora)}`}
              pontos={f.pontos.map((p) => ({ data: p.data, valor: p.forca, texto: `${textoSerie(p.serie)}${p.recorde ? ' ★' : ''}` }))}
            />
            <p className="text-xs text-neutral-400">
              {comPeso
                ? 'A linha junta peso e repetições: sobe com mais peso ou com mais repetições no mesmo peso.'
                : 'A linha sobe com mais repetições.'}{' '}
              As semanas leves ficam de fora.
            </p>
          </>
        )}
      </section>

      {f.pontos.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">Melhor série de cada treino</h2>
          <ul className="flex flex-col divide-y divide-neutral-800">
            {[...f.pontos].reverse().map((p) => (
              <li key={p.serie.id} className="flex min-h-12 items-center justify-between gap-2">
                <span className="text-neutral-400">{formatarData(p.data)}</span>
                <span className="font-semibold">
                  {textoSerie(p.serie)}
                  {p.recorde && <span className="text-amber-300"> ★ recorde</span>}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Button variante="secundario" onClick={onComoFazer}>
        Como fazer este exercício
      </Button>
      <AvisoEstimativa>É uma estimativa para comparar treinos da mesma pessoa, não um teste de carga máxima.</AvisoEstimativa>
    </Tela>
  )
}
