import { useMemo, useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  curvaDePeso,
  forcaPorExercicio,
  frequencia,
  inicioDoPeriodo,
  resumoDoPeriodo,
  seriesPorMusculo,
  variacaoDasMedidas,
  type ForcaExercicio,
  type Frequencia,
  type SeriesPorMusculo,
} from '../../engine/evolucao'
import type { Compartilhado } from '../../db/schema'
import { Button } from '../../ui/Button'
import { EscolhaUma } from '../../ui/Escolha'
import { AvisoEstimativa, Tela } from '../../ui/Tela'
import { hojeSP, num } from '../../ui/datas'
import { useCatalogo } from '../exercicios/useCatalogo'
import { CIRCUNFERENCIAS } from '../medidas/rotulos'
import { rotuloGrupo } from '../programa/rotulos'
import { textoSerie } from '../sessao/rotulos'
import { Grafico } from './Grafico'
import { DeQuem } from './DeQuem'
import { dadosEvolucao } from './registros'
import { diaMes, PERIODOS, SITUACAO, usePeriodo } from './rotulos'
import { usePessoa } from './usePessoa'

interface Props {
  userId: string
  onVoltar: () => void
  onIr: (caminho: string) => void
}

const CAMPOS = [...CIRCUNFERENCIAS.map((c) => c.campo), 'bf_estimado' as const]

/** "O que progrediu nos últimos 3 meses?", numa tela só. */
export function EvolucaoScreen({ userId, onVoltar, onIr }: Props) {
  const p = usePessoa(userId, { lista: true })
  if (!p) return null
  return (
    <Tela titulo="Evolução" onVoltar={onVoltar}>
      <DeQuem pessoas={p.pessoas} pessoa={p.pessoa} onEscolher={p.escolher} />
      <Conteudo key={p.pessoa?.id ?? ''} userId={userId} pessoa={p.pessoa} onIr={onIr} />
    </Tela>
  )
}

function Conteudo({ userId, pessoa, onIr }: { userId: string; pessoa: Compartilhado | null; onIr: (caminho: string) => void }) {
  const catalogo = useCatalogo()
  const porSlug = useMemo(() => new Map((catalogo ?? []).map((e) => [e.slug, e])), [catalogo])
  const dados = useLiveQuery(async () => (porSlug.size ? dadosEvolucao(userId, porSlug, pessoa) : undefined), [userId, porSlug, pessoa])
  const [periodo, setPeriodo] = usePeriodo()

  const e = useMemo(() => {
    if (!dados) return null
    const hoje = hojeSP()
    const desde = inicioDoPeriodo(periodo, hoje)
    const forca = forcaPorExercicio(dados.treinos, desde)
    const freq = frequencia(dados.treinos, dados.planos, desde, hoje)
    return {
      forca,
      freq,
      resumo: resumoDoPeriodo(dados.treinos, forca, desde),
      musculos: seriesPorMusculo(dados.treinos, freq.semanas, porSlug, dados.planejado),
      peso: curvaDePeso(dados.medidas, desde),
      medidas: variacaoDasMedidas(dados.medidas, CAMPOS, desde),
    }
  }, [dados, periodo, porSlug])

  if (!e) return null
  const nome = (slug: string) => porSlug.get(slug)?.nome_pt ?? slug
  const { resumo, peso } = e
  const verTreinos = !pessoa || !!pessoa.treinos
  const verMedidas = !pessoa || !!pessoa.medidas

  return (
    <>
      <EscolhaUma opcoes={PERIODOS} valor={periodo} onChange={setPeriodo} colunas={3} />

      {verTreinos && <section className="flex flex-col gap-3 rounded-2xl bg-neutral-900 p-4">
        <div className="grid grid-cols-3 gap-2">
          <Numero rotulo={resumo.treinos === 1 ? 'treino' : 'treinos'} valor={String(resumo.treinos)} />
          <Numero rotulo={resumo.recordes === 1 ? 'recorde' : 'recordes'} valor={String(resumo.recordes)} />
          <Numero rotulo="exercícios subiram" valor={resumo.comparados ? `${resumo.subiram.length} de ${resumo.comparados}` : '—'} />
        </div>
        {resumo.comparados === 0 ? (
          <p className="text-sm text-neutral-300">
            {resumo.treinos === 0
              ? 'Nenhum treino neste período.'
              : 'Faltam treinos para comparar. A evolução aparece quando um exercício for repetido em outro dia.'}
          </p>
        ) : (
          <div className="flex flex-col gap-1 text-sm">
            <Nomes titulo="Subiu" cor={SITUACAO.subiu.cor} itens={resumo.subiram.map(nome)} />
            <Nomes titulo="Parou" cor={SITUACAO.parou.cor} itens={resumo.pararam.map(nome)} />
            <Nomes titulo="Caiu" cor={SITUACAO.caiu.cor} itens={resumo.cairam.map(nome)} />
            {resumo.subiram.length + resumo.pararam.length + resumo.cairam.length === 0 && (
              <p className="text-neutral-300">Ainda é cedo para dizer. Com 4 treinos do mesmo exercício a comparação fica confiável.</p>
            )}
          </div>
        )}
      </section>}

      {e.forca.length > 0 && <Forca lista={e.forca} nome={nome} onAbrir={(s) => onIr(`/evolucao/${encodeURIComponent(s)}`)} />}
      {e.musculos && <Musculos m={e.musculos} />}
      {e.freq.semanas.length > 0 && <FrequenciaSemanal f={e.freq} />}

      {verMedidas && <Secao titulo="Peso">
        {peso.length < 2 ? (
          <p className="text-sm text-neutral-400">{pessoa ? 'Ainda não há duas pesagens neste período.' : 'Registre o peso em outro dia para ver a linha.'}</p>
        ) : (
          <>
            <p className="-mt-2 text-sm text-neutral-300">
              {num(peso[0]!.peso_kg)} kg → <strong className="text-white">{num(peso.at(-1)!.peso_kg)} kg</strong>
            </p>
            <Grafico
              comEixo
              descricao={`Peso de ${num(peso[0]!.peso_kg)} kg para ${num(peso.at(-1)!.peso_kg)} kg`}
              pontos={peso.map((p) => ({ data: p.data, valor: p.peso_kg, media: p.media, texto: `${num(p.peso_kg)} kg` }))}
            />
            {peso.some((p) => p.media !== null) ? (
              <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-neutral-400">
                <span className="flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-neutral-400" /> cada pesagem
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-0.5 w-4 bg-orange-600" /> média de 7 dias
                </span>
              </p>
            ) : (
              <p className="text-xs text-neutral-400">
                Com 3 pesagens na mesma semana aparece também a média, que tira o sobe e desce de um dia para o outro.
              </p>
            )}
          </>
        )}
      </Secao>}

      {verMedidas && <Secao titulo="Medidas">
        {e.medidas.length === 0 ? (
          <p className="text-sm text-neutral-400">
            {pessoa
              ? 'Ainda não há duas medidas para comparar neste período.'
              : 'Meça cintura, braço ou coxa uma vez por mês. Com duas medidas no período, a diferença aparece aqui.'}
          </p>
        ) : (
          <ul className="flex flex-col gap-2 text-sm">
            {e.medidas.map((m) => {
              const dif = Math.round((m.agora - m.antes) * 10) / 10
              return (
                <li key={m.campo} className="flex items-baseline justify-between gap-2">
                  <span>{CIRCUNFERENCIAS.find((c) => c.campo === m.campo)?.rotulo ?? 'Gordura estimada'}</span>
                  <span className="text-right text-neutral-300">
                    {num(m.antes)} → {num(m.agora)}
                    {m.campo === 'bf_estimado' ? '%' : ' cm'}{' '}
                    <strong className="text-white">
                      ({dif > 0 ? '+' : dif < 0 ? '−' : ''}
                      {num(Math.abs(dif))})
                    </strong>
                  </span>
                </li>
              )
            })}
          </ul>
        )}
        {!pessoa && (
          <Button variante="secundario" onClick={() => onIr('/medidas')}>
            Registrar peso e medidas
          </Button>
        )}
      </Secao>}

      {verTreinos && (
        <Button variante="secundario" onClick={() => onIr('/historico')}>
          Ver treinos anteriores
        </Button>
      )}
      {!pessoa && (
        <Button variante="secundario" onClick={() => onIr('/compartilhar')}>
          Compartilhar minha evolução
        </Button>
      )}

      <AvisoEstimativa>
        "Subiu", "parou" e "caiu" vêm de uma estimativa feita com o peso e as repetições. Peso e medidas variam de um dia para
        o outro. Use para acompanhar a tendência, não como diagnóstico.
      </AvisoEstimativa>
    </>
  )
}

function Secao({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 rounded-2xl bg-neutral-900 p-4">
      <h2 className="text-lg font-semibold">{titulo}</h2>
      {children}
    </section>
  )
}

function Numero({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div>
      <p className="text-2xl font-bold">{valor}</p>
      <p className="text-sm leading-tight text-neutral-400">{rotulo}</p>
    </div>
  )
}

function Nomes({ titulo, cor, itens }: { titulo: string; cor: string; itens: string[] }) {
  if (!itens.length) return null
  const resto = itens.length - 3
  return (
    <p className="text-neutral-200">
      <span className={`font-semibold ${cor}`}>{titulo}:</span> {itens.slice(0, 3).join(', ')}
      {resto > 0 && ` e mais ${resto}`}
    </p>
  )
}

const EXERCICIOS_VISIVEIS = 6

function Forca({ lista, nome, onAbrir }: { lista: ForcaExercicio[]; nome: (s: string) => string; onAbrir: (s: string) => void }) {
  const [todos, setTodos] = useState(false)
  return (
    <Secao titulo="Força por exercício">
      <p className="-mt-2 text-sm text-neutral-400">A melhor série no começo e no fim do período. Toque para ver o gráfico.</p>
      <ul className="-mx-2 flex flex-col">
        {(todos ? lista : lista.slice(0, EXERCICIOS_VISIVEIS)).map((f) => (
          <li key={f.exercise_id}>
            <button
              type="button"
              onClick={() => onAbrir(f.exercise_id)}
              className="flex min-h-14 w-full items-center justify-between gap-3 rounded-xl px-2 py-2 text-left active:bg-neutral-800"
            >
              <span className="min-w-0">
                <span className="block font-medium">{nome(f.exercise_id)}</span>
                <span className="block text-sm text-neutral-400">
                  {!f.antes || !f.agora
                    ? 'feito só em semana leve'
                    : f.situacao === 'sem_dados'
                      ? textoSerie(f.agora)
                      : `${textoSerie(f.antes)} → ${textoSerie(f.agora)}`}
                </span>
              </span>
              <span className={`shrink-0 text-sm font-semibold ${SITUACAO[f.situacao].cor}`}>
                {f.pontos.length ? SITUACAO[f.situacao].rotulo : '—'} ›
              </span>
            </button>
          </li>
        ))}
      </ul>
      {lista.length > EXERCICIOS_VISIVEIS && (
        <button type="button" onClick={() => setTodos(!todos)} className="min-h-12 text-sm text-orange-400">
          {todos ? 'Mostrar menos' : `Ver os ${lista.length} exercícios`}
        </button>
      )}
    </Secao>
  )
}

function Musculos({ m }: { m: SeriesPorMusculo }) {
  const temPlano = m.grupos.some((g) => g.planejado)
  const maximo = Math.max(1, ...m.grupos.map((g) => Math.max(g.series, g.planejado ?? 0)))
  return (
    <Secao titulo="Séries por músculo">
      <p className="-mt-2 text-sm text-neutral-400">
        {m.base === 'media' ? 'Média por semana' : `Semana de ${diaMes(m.semana!)}`}
        {temPlano && ', comparada com o que o treino atual pede'}.
      </p>
      <ul className="flex flex-col gap-3">
        {m.grupos.map((g) => (
          <li key={g.grupo} className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between text-sm">
              <span>{rotuloGrupo(g.grupo)}</span>
              <span className="text-neutral-400">
                <strong className="text-white">{num(g.series)}</strong>
                {g.planejado ? ` de ${num(g.planejado)}` : ''}
              </span>
            </div>
            <div className="relative h-2" aria-hidden>
              {!!g.planejado && (
                <div className="absolute inset-y-0 left-0 rounded-r bg-neutral-700" style={{ width: `${(g.planejado / maximo) * 100}%` }} />
              )}
              <div className="absolute inset-y-0 left-0 rounded-r bg-orange-600" style={{ width: `${(g.series / maximo) * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
      <p className="text-xs text-neutral-400">Quando o músculo só ajuda no exercício, a série conta como meia.</p>
    </Secao>
  )
}

const SEMANAS_VISIVEIS = 14

/** Cada quadrado é um treino: cheio = feito, apagado = previsto e não feito. */
function FrequenciaSemanal({ f }: { f: Frequencia }) {
  const visiveis = f.semanas.slice(-SEMANAS_VISIVEIS)
  const [tocada, setTocada] = useState<string | null>(null)
  const s = visiveis.find((x) => x.inicio === tocada) ?? visiveis.at(-1)!
  const atual = f.semanas.at(-1)!.inicio
  return (
    <Secao titulo="Frequência">
      <p className="-mt-2 text-sm text-neutral-300">
        {f.pct === null ? (
          'A porcentagem aparece depois da primeira semana inteira de treino.'
        ) : (
          <>
            <strong className="text-white">{f.pct}%</strong> dos treinos previstos foram feitos.
          </>
        )}
      </p>
      <div className="flex items-end gap-0.5">
        {visiveis.map((x, i) => {
          const quadrados = Math.max(x.feitos, x.previstos ?? 0)
          return (
            <button
              key={x.inicio}
              type="button"
              onClick={() => setTocada(x.inicio)}
              aria-label={`Semana de ${diaMes(x.inicio)}: ${x.feitos} de ${x.previstos ?? 0} treinos`}
              aria-pressed={x.inicio === s.inicio}
              className={`flex min-h-24 max-w-12 min-w-0 flex-1 flex-col items-center justify-end gap-0.5 rounded-lg pt-1 ${x.inicio === s.inicio ? 'bg-neutral-800' : ''}`}
            >
              {Array.from({ length: quadrados }, (_, k) => (
                <span key={k} className={`h-3 w-3/4 max-w-5 rounded-sm ${quadrados - k <= x.feitos ? 'bg-orange-600' : 'bg-neutral-700'}`} />
              ))}
              <span className="h-4 text-[10px] whitespace-nowrap text-neutral-400">
                {visiveis.length <= 7 || (visiveis.length - 1 - i) % 3 === 0 ? diaMes(x.inicio) : ''}
              </span>
            </button>
          )
        })}
      </div>
      <p className="text-sm text-neutral-300">
        Semana de {diaMes(s.inicio)}: {s.feitos}
        {s.previstos ? ` de ${s.previstos}` : ''} {(s.previstos ?? s.feitos) === 1 ? 'treino' : 'treinos'}
        {s.inicio === atual ? ' até agora' : s.parcial ? ' (a semana do começo)' : ''}.
      </p>
      {f.semanas.length > SEMANAS_VISIVEIS && <p className="text-xs text-neutral-400">O desenho mostra as últimas {SEMANAS_VISIVEIS} semanas.</p>}
    </Secao>
  )
}
