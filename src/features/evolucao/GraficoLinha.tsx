import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { num } from '../../ui/datas'
import { diaMes } from './rotulos'

export interface PontoGrafico {
  data: string
  valor: number
  /** Segunda linha opcional, mais importante que os pontos (média do peso). */
  media?: number | null
  /** O que aparece ao tocar no ponto. */
  texto: string
}

interface Props {
  pontos: PontoGrafico[]
  descricao: string
  /** Mostra o eixo de valores. A força não mostra: o número junta peso e repetições e não diz nada sozinho. */
  comEixo?: boolean
}

const COR = '#ea580c'
const SUAVE = '#a3a3a3'
const FUNDO = '#171717'

const tempo = (data: string) => Date.parse(`${data}T00:00:00Z`)
const dia = (t: number) => diaMes(new Date(t).toISOString().slice(0, 10))

/** Linha no tempo. Toque ou arraste para ver cada ponto. */
export default function GraficoLinha({ pontos, descricao, comEixo = false }: Props) {
  const temMedia = pontos.some((p) => p.media != null)
  const dados = pontos.map((p) => ({ ...p, t: tempo(p.data) }))
  const valores = pontos.flatMap((p) => (p.media != null ? [p.valor, p.media] : [p.valor]))
  const [min, max] = [Math.min(...valores), Math.max(...valores)]
  // Folga mínima: variação pequena não pode parecer um salto.
  const folga = Math.max((max - min) * 0.15, max * 0.02)
  const base = Math.floor(min - folga)
  // Metade inteira, para as três marcas do eixo ficarem à mesma distância.
  const metade = Math.ceil((max + folga - base) / 2)
  const dominio: [number, number] = comEixo ? [base, base + 2 * metade] : [min - folga, max + folga]
  const [t0, t1] = [dados[0]!.t, dados.at(-1)!.t]

  return (
    <div role="img" aria-label={descricao} className="h-44 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={dados} margin={{ top: 10, right: 18, bottom: 0, left: comEixo ? 0 : 18 }} accessibilityLayer={false}>
          <CartesianGrid stroke="#262626" vertical={false} />
          <XAxis
            dataKey="t"
            type="number"
            scale="time"
            domain={t0 === t1 ? [t0 - 1, t1 + 1] : [t0, t1]}
            ticks={t0 === t1 ? [t0] : [t0, t1]}
            tickFormatter={dia}
            tickMargin={4}
            tick={{ fill: SUAVE, fontSize: 12 }}
            tickLine={false}
            axisLine={{ stroke: '#404040' }}
          />
          <YAxis
            hide={!comEixo}
            domain={dominio}
            ticks={comEixo ? [base, base + metade, base + 2 * metade] : undefined}
            tickCount={3}
            width={34}
            tickFormatter={(v: number) => num(v)}
            tick={{ fill: SUAVE, fontSize: 12 }}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip
            cursor={{ stroke: '#525252' }}
            isAnimationActive={false}
            content={({ active, payload }) => {
              const p = payload?.[0]?.payload as PontoGrafico | undefined
              if (!active || !p) return null
              return (
                <div className="rounded-lg border border-neutral-700 bg-black px-3 py-2 text-sm">
                  <p className="text-neutral-400">{diaMes(p.data)}</p>
                  <p className="font-semibold">{p.texto}</p>
                  {p.media != null && <p className="text-neutral-300">média de 7 dias: {num(p.media)}</p>}
                </div>
              )
            }}
          />
          <Line
            dataKey="valor"
            stroke={temMedia ? 'transparent' : COR}
            strokeWidth={2}
            dot={{ r: 4, fill: temMedia ? SUAVE : COR, stroke: FUNDO, strokeWidth: temMedia ? 1 : 2 }}
            activeDot={{ r: 6, fill: temMedia ? SUAVE : COR, stroke: FUNDO, strokeWidth: 2 }}
            isAnimationActive={false}
          />
          {temMedia && <Line dataKey="media" stroke={COR} strokeWidth={2} dot={false} activeDot={false} connectNulls isAnimationActive={false} />}
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
