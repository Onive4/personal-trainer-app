import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  descansoSegundos,
  ehSemanaLeve,
  seriesNaSemana,
  seriesValidas,
  slotsVigentes,
  sugestaoSerie,
  tipoCargaPadrao,
  type Esforco,
  type TipoCarga,
} from '../../engine/progression'
import { contaSegundos, faixaDe } from '../../engine/catalogo'
import { alternativas } from '../../engine/substitution'
import { ajustarSugestao, INFO_TECNICA, perfilTecnica, tecnicaDaSerie, type Tecnica } from '../../engine/tecnicas'
import { duracaoAtiva, estaPausada } from '../../engine/tempo'
import { db, type Session, type SetLog, type Slot } from '../../db/schema'
import { num } from '../../ui/datas'
import { useCatalogo } from '../exercicios/useCatalogo'
import { anamneseAtual } from '../perfil/registros'
import { academiaAtiva } from '../academias/registros'
import { BarraDescanso, useDescanso, useTelaAcesa } from './Descanso'
import { memoriaDoExercicio } from '../progresso/registros'
import { UltimaVez } from './UltimaVez'
import { Variacao } from './Variacao'
import {
  abandonarSessao,
  avaliarExercicio,
  continuarSessao,
  desfazerSerie,
  pausarSessao,
  registrarSerie,
  terminarSessao,
  trocarHoje,
} from './registros'
import { textoDuracao, textoSerie } from './rotulos'

interface Props {
  sessao: Session
  onVoltar: () => void
  onIr: (caminho: string, substituir?: boolean) => void
  onAbrirExercicio: (slug: string) => void
}

interface Valores {
  carga: number | null
  placas: number | null
  reps: number
  minutos: number | null
}

const ESFORCOS: { valor: Esforco; rotulo: string }[] = [
  { valor: 'leve', rotulo: 'Leve' },
  { valor: 'na_medida', rotulo: 'Na medida' },
  { valor: 'pesado', rotulo: 'Pesado' },
]

const MEDIDAS: { valor: TipoCarga; rotulo: string }[] = [
  { valor: 'kg', rotulo: 'Quilos' },
  { valor: 'placas', rotulo: 'Placas' },
  { valor: 'peso_corporal', rotulo: 'Sem peso' },
]

/** A tela da academia: um exercício por vez, com a lista de séries para ir marcando. */
export function SessaoScreen({ sessao, onVoltar, onIr, onAbrirExercicio }: Props) {
  useTelaAcesa()
  const catalogo = useCatalogo()
  const porSlug = useMemo(() => new Map((catalogo ?? []).map((e) => [e.slug, e])), [catalogo])
  const descanso = useDescanso(sessao.id)

  const dados = useLiveQuery(async () => {
    const [meso, slotsMeso, logs, anamnese, gym] = await Promise.all([
      db.mesocycles.get(sessao.mesocycle_id),
      db.slots.where('mesocycle_id').equals(sessao.mesocycle_id).toArray(),
      db.set_logs.where('session_id').equals(sessao.id).toArray(),
      anamneseAtual(sessao.profile_id),
      academiaAtiva(sessao.profile_id),
    ])
    const slots = slotsVigentes(slotsMeso)
      .filter((s) => s.dia === sessao.dia)
      .sort((a, b) => a.ordem - b.ordem)
    const memorias = new Map(
      await Promise.all(
        slots.map(async (s) => [s.id, await memoriaDoExercicio(sessao.profile_id, s, porSlug.get(sessao.trocas[s.id] ?? s.exercise_id), sessao.id, porSlug)] as const),
      ),
    )
    return { meso, slots, logs, memorias, anamnese, gym }
  }, [sessao, porSlug])

  // O exercício aberto sobrevive a recarregar a página: quem pulou um não volta para ele sem querer.
  const chaveEscolhido = `treino:${sessao.id}:exercicio`
  const [escolhidoId, setEscolhidoId] = useState<string | null>(() => sessionStorage.getItem(chaveEscolhido))
  const [pulados, setPulados] = useState<ReadonlySet<string>>(new Set())
  const [confirmarCancelar, setConfirmarCancelar] = useState(false)
  const [tipos, setTipos] = useState<Record<string, TipoCarga>>({})
  /** Exercícios em que a pessoa preferiu a série normal hoje. Sobrevive a recarregar a página. */
  const chaveNormais = `treino:${sessao.id}:normais`
  const [normais, setNormais] = useState<ReadonlySet<string>>(() => new Set((sessionStorage.getItem(chaveNormais) ?? '').split(',').filter(Boolean)))
  const [extras, setExtras] = useState<Record<string, number>>({})
  const [edicao, setEdicao] = useState<{ chave: string; v: Valores } | null>(null)
  const [editando, setEditando] = useState<SetLog | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [trocando, setTrocando] = useState(false)
  const [lista, setLista] = useState(false)
  const [ajuda, setAjuda] = useState(false)
  const [medida, setMedida] = useState(false)
  const [confirmarFim, setConfirmarFim] = useState(false)
  const [gravando, setGravando] = useState(false)

  if (!dados || !catalogo) return null
  const { meso, slots, logs, memorias } = dados
  const semanas = meso?.semanas ?? 6
  const leve = ehSemanaLeve(sessao.semana, semanas)
  const nomeDia = (meso?.diagnostico.dias as string[] | undefined)?.[sessao.dia - 1]
  const validas = seriesValidas(logs)
  const esforcos = sessao.esforcos ?? {}

  const planejadas = (s: Slot) => (s.tipo === 'aerobico' ? 1 : seriesNaSemana(s.series_alvo, sessao.semana, semanas, sessao.volume_pct ?? 100))
  const feitasDe = (s: Slot) => validas.filter((l) => l.slot_id === s.id).sort((a, b) => a.serie_num - b.serie_num)
  const completo = (s: Slot) => feitasDe(s).length >= planejadas(s)
  const faltam = slots.reduce((t, s) => t + Math.max(0, planejadas(s) - feitasDe(s).length), 0)
  const primeiroAberto = Math.max(0, slots.findIndex((s) => !completo(s)))
  const escolhidoIdx = escolhidoId ? slots.findIndex((s) => s.id === escolhidoId) : -1
  const idx = escolhidoIdx >= 0 ? escolhidoIdx : Math.min(primeiroAberto, slots.length - 1)
  const slot = slots[idx]
  const pausada = estaPausada(sessao)

  /** O próximo exercício que falta, seguindo em frente; no fim da lista, volta aos que ficaram para trás. */
  const proximoPendente = (de: number) => {
    for (let k = 1; k < slots.length; k++) {
      const j = (de + k) % slots.length
      if (!completo(slots[j]!)) return j
    }
    return -1
  }

  const setEscolhido = (i: number) => {
    const id = slots[i]?.id
    if (!id) return
    setEscolhidoId(id)
    sessionStorage.setItem(chaveEscolhido, id)
  }

  const terminar = async () => {
    if (faltam > 0 && !confirmarFim) {
      setConfirmarFim(true)
      return
    }
    descanso.pular()
    sessionStorage.removeItem(chaveEscolhido)
    const status = await terminarSessao(sessao)
    onIr(status === 'concluida' ? `/treino/fim/${sessao.id}` : '/', true)
  }

  const cancelar = async () => {
    if (!confirmarCancelar) {
      setConfirmarCancelar(true)
      return
    }
    descanso.pular()
    sessionStorage.removeItem(chaveEscolhido)
    await abandonarSessao(sessao)
    onVoltar()
  }

  const pausar = async () => {
    descanso.pular()
    await pausarSessao(sessao)
  }

  const irPara = (i: number) => {
    setEscolhido(i)
    setEditando(null)
    setTrocando(false)
    setLista(false)
    setAjuda(false)
    setMedida(false)
    window.scrollTo(0, 0)
  }

  const pular = () => {
    const j = proximoPendente(idx)
    if (j < 0) return
    setPulados(new Set(pulados).add(slots[idx]!.id))
    irPara(j)
  }

  if (!slot) {
    return (
      <main className="tela mx-auto flex min-h-dvh max-w-md flex-col gap-4">
        <p>Este dia não tem exercícios.</p>
        <BotaoGrande onClick={() => void terminar()}>Terminar treino</BotaoGrande>
      </main>
    )
  }

  const aerobico = slot.tipo === 'aerobico'
  const exId = sessao.trocas[slot.id] ?? slot.exercise_id
  const ex = porSlug.get(exId)
  const feitas = feitasDe(slot)
  // Apagou uma série do meio? A próxima a fazer é a que ficou vaga.
  const numsFeitos = new Set(feitas.map((l) => l.serie_num))
  let proximaNum = 1
  while (numsFeitos.has(proximaNum)) proximaNum++
  const total = Math.max(planejadas(slot) + (extras[slot.id] ?? 0), ...feitas.map((l) => l.serie_num))
  const memoria = memorias.get(slot.id)
  const ultima = memoria?.historico[0]?.series ?? []
  const [repMin, repMax] = faixaDe(exId, slot.rep_min, slot.rep_max)
  const segundos = contaSegundos(exId)
  const unidadeReps = segundos ? 'segundos' : 'repetições'
  const tipo: TipoCarga = aerobico
    ? 'tempo'
    : (tipos[slot.id] ??
      feitas.at(-1)?.tipo_carga ??
      ultima.at(-1)?.tipo_carga ??
      tipoCargaPadrao(ex?.equipamento ?? '', ex?.padrao_movimento ?? ''))
  const ultimaMesmoTipo = ultima.filter((l) => l.tipo_carga === tipo)
  const progressao = memoria?.progressao
  const progressaoHoje = progressao && progressao.tipo_carga === tipo && !leve ? progressao : null
  const comPeso = tipo === 'kg' || tipo === 'placas'
  const primeiraVez = ultima.length === 0 && feitas.length === 0

  // Valores do editor aberto: a série que está sendo corrigida, ou a próxima.
  const serieNum = editando ? editando.serie_num : proximaNum
  /** Variação que o plano pede nesta série. Sem questionário no aparelho, série normal. */
  const perfil = dados.anamnese ? perfilTecnica(dados.anamnese) : null
  const variacaoDa = (n: number): Tecnica | null =>
    perfil && !aerobico && comPeso
      ? tecnicaDaSerie({ tecnica: slot.tecnica, exercicio: ex, perfil, semana: sessao.semana, semanas, serieNum: n, planejadas: planejadas(slot) })
      : null
  const querNormal = normais.has(slot.id)
  const alternarNormal = () => {
    const n = new Set(normais)
    if (!n.delete(slot.id)) n.add(slot.id)
    setNormais(n)
    sessionStorage.setItem(chaveNormais, [...n].join(','))
    setEdicao(null)
  }
  // Corrigir uma série não muda o jeito como ela foi feita.
  const tecnica = editando ? (editando.tecnica ?? null) : querNormal ? null : variacaoDa(serieNum)
  const chave = `${slot.id}:${serieNum}:${tipo}:${editando?.id ?? ''}`
  const normal: Valores = sugestaoSerie({
    feitasHoje: feitas.filter((l) => l.tipo_carga === tipo),
    ultimaVez: ultimaMesmoTipo,
    serieNum,
    repMin,
    minutosAlvo: slot.minutos,
    semanaLeve: leve,
    progressao: progressaoHoje,
  })
  const sugerido: Valores = editando
    ? { carga: editando.carga, placas: editando.placas, reps: editando.reps ?? repMin, minutos: editando.minutos }
    : tecnica
      ? ajustarSugestao(tecnica, normal)
      : normal
  const v = edicao?.chave === chave ? edicao.v : sugerido
  const mudar = (campos: Partial<Valores>) => setEdicao({ chave, v: { ...v, ...campos } })
  const faltaPeso = (tipo === 'kg' && !(v.carga && v.carga > 0)) || (tipo === 'placas' && !(v.placas && v.placas > 0))
  const textoValores = (x: Valores) => textoSerie({ exercise_id: exId, tipo_carga: tipo, ...x })

  const mostrarAviso = (t: string) => {
    setAviso(t)
    setTimeout(() => setAviso((a) => (a === t ? null : a)), 4000)
  }

  const salvar = async () => {
    if (gravando || (faltaPeso && !aerobico)) return
    setGravando(true)
    // Fica neste exercício até a pessoa pedir o próximo (para ver o "Como foi?").
    setEscolhido(idx)
    try {
      // Registrar uma série é sinal de que o treino voltou.
      if (pausada) await continuarSessao(sessao)
      const log = await registrarSerie(
        sessao,
        { slot, exercise_id: exId, serie_num: serieNum, tipo_carga: tipo, carga: v.carga, placas: v.placas, reps: v.reps, rir: null, minutos: v.minutos, tecnica },
        editando ?? undefined,
      )
      setEdicao(null)
      if (log.tipoRecorde === 'peso') mostrarAviso('★ Novo recorde! O maior peso que você já usou neste exercício.')
      else if (log.tipoRecorde === 'repeticoes') mostrarAviso('★ Novo recorde! Mais repetições do que nunca com esse peso.')
      if (editando) {
        setEditando(null)
        return
      }
      const acabouTudo = faltam <= 1 && proximaNum >= planejadas(slot)
      const proximoEhAerobico = proximaNum >= total && slots[idx + 1]?.tipo === 'aerobico'
      if (!aerobico && !acabouTudo && !proximoEhAerobico) descanso.iniciar(descansoSegundos(slot.tipo))
      else descanso.pular()
    } finally {
      setGravando(false)
    }
  }

  // "Fiz todas iguais": as séries que faltam, com o peso e as repetições da última feita.
  // A série com variação fica de fora: ela se faz e se anota à parte.
  const base = feitas.filter((l) => !l.tecnica).at(-1)
  const restantes = Array.from({ length: Math.max(0, planejadas(slot) - proximaNum + 1) }, (_, i) => proximaNum + i).filter(
    (n) => !numsFeitos.has(n) && (querNormal || !variacaoDa(n)),
  )
  const podeRepetir = !aerobico && !editando && !!base && restantes.length > 0

  const repetirIguais = async () => {
    if (gravando || !base) return
    setGravando(true)
    setEscolhido(idx)
    try {
      if (pausada) await continuarSessao(sessao)
      let recorde: string | null = null
      for (const n of restantes) {
        const log = await registrarSerie(sessao, {
          slot,
          exercise_id: exId,
          serie_num: n,
          tipo_carga: base.tipo_carga,
          carga: base.carga,
          placas: base.placas,
          reps: base.reps,
          rir: null,
          minutos: null,
        })
        if (log.tipoRecorde) recorde = log.tipoRecorde
      }
      setEdicao(null)
      if (faltam > restantes.length) descanso.iniciar(descansoSegundos(slot.tipo))
      else descanso.pular()
      if (recorde) mostrarAviso('★ Novo recorde neste exercício!')
    } finally {
      setGravando(false)
    }
  }

  const apagar = async () => {
    if (!editando) return
    await desfazerSerie(editando)
    setEditando(null)
    setEdicao(null)
  }

  const ctx = dados.gym
    ? { equipamentos: dados.gym.equipamentos, constraints: dados.anamnese?.constraints ?? [], nivel: dados.anamnese?.nivel ?? ('iniciante' as const) }
    : null
  const original = porSlug.get(slot.exercise_id)
  const opcoesTroca = trocando && original && ctx ? alternativas(original, catalogo, ctx, 4).map((a) => a.exercicio) : []

  /** Campos de peso e repetições (ou minutos), com o botão principal embaixo. */
  const editor = (botoes: ReactNode) => (
    <div className="flex flex-col gap-3 rounded-xl bg-neutral-800/60 p-3">
      {aerobico ? (
        <Passo rotulo="Minutos" valor={v.minutos} passo={1} onChange={(n) => mudar({ minutos: Math.max(1, Math.round(n ?? 1)) })} />
      ) : (
        <>
          {comPeso ? (
            <Passo
              rotulo={tipo !== 'kg' ? 'Placas' : /halter/.test(ex?.equipamento ?? '') ? 'Peso de um halter (kg)' : 'Peso (kg)'}
              valor={tipo === 'kg' ? v.carga : v.placas}
              passo={1}
              decimal={tipo === 'kg'}
              onChange={(n) => mudar(tipo === 'kg' ? { carga: n } : { placas: n })}
            />
          ) : (
            <p className="text-center text-sm text-neutral-300">Sem peso: só o peso do corpo</p>
          )}
          <Passo rotulo={segundos ? 'Segundos' : 'Repetições'} valor={v.reps} passo={segundos ? 5 : 1} onChange={(n) => mudar({ reps: Math.max(0, Math.round(n ?? 0)) })} />
        </>
      )}
      {botoes}
    </div>
  )

  const linhas = Array.from({ length: total }, (_, i) => i + 1)
  const extraVazia = total > planejadas(slot) && feitas.length < total

  return (
    <main className="tela mx-auto flex min-h-dvh max-w-md flex-col gap-3">
      <header className="flex items-center gap-2">
        <button
          type="button"
          onClick={onVoltar}
          aria-label="Voltar ao início"
          className="-ml-2 flex min-h-12 min-w-12 items-center justify-center rounded-xl text-2xl text-orange-400 active:bg-neutral-900"
        >
          ‹
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">
            Treino {sessao.dia}
            {nomeDia ? ` · ${nomeDia}` : ''}
          </p>
          <p className="text-xs text-neutral-400">
            Semana {sessao.semana} de {semanas}
            {leve ? ' · semana leve: menos séries e peso menor' : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void terminar()}
          className={`min-h-12 shrink-0 rounded-xl px-3 text-sm font-semibold ${confirmarFim ? 'bg-amber-700 text-white' : 'border border-neutral-700'}`}
        >
          {!confirmarFim ? 'Terminar' : validas.length === 0 ? 'Nenhuma série feita. Sair sem contar?' : `Faltam ${faltam} séries. Terminar mesmo?`}
        </button>
      </header>

      {pausada ? (
        <div className="flex items-center gap-2 rounded-xl border border-amber-700 bg-amber-950/60 p-2 pl-3">
          <p className="flex-1 text-sm text-amber-100">
            <strong>Treino pausado.</strong> O tempo não está contando.
          </p>
          <button
            type="button"
            onClick={() => void continuarSessao(sessao)}
            className="min-h-12 shrink-0 rounded-xl bg-orange-500 px-4 font-bold text-black active:bg-orange-400"
          >
            Continuar
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <RelogioTreino sessao={sessao} logs={logs} />
          <button type="button" onClick={() => void pausar()} className="min-h-12 shrink-0 rounded-xl border border-neutral-700 px-4 text-sm">
            ❚❚ Pausar
          </button>
        </div>
      )}

      {aviso && (
        <p
          role="status"
          className="pointer-events-none fixed inset-x-4 top-[calc(env(safe-area-inset-top)+0.75rem)] z-10 mx-auto max-w-sm rounded-xl bg-amber-400 p-3 text-center font-bold text-black shadow-lg"
        >
          {aviso}
        </p>
      )}

      <nav className="flex items-center gap-2">
        <button
          type="button"
          aria-label="Exercício anterior"
          disabled={idx === 0}
          onClick={() => irPara(idx - 1)}
          className="min-h-12 min-w-12 rounded-xl bg-neutral-900 text-xl disabled:opacity-30"
        >
          ‹
        </button>
        <button type="button" onClick={() => setLista(!lista)} className="min-h-12 flex-1 rounded-xl bg-neutral-900 text-sm">
          Exercício {idx + 1} de {slots.length} · escolher {lista ? '▴' : '▾'}
        </button>
        <button
          type="button"
          aria-label="Próximo exercício"
          disabled={idx === slots.length - 1}
          onClick={() => irPara(idx + 1)}
          className="min-h-12 min-w-12 rounded-xl bg-neutral-900 text-xl disabled:opacity-30"
        >
          ›
        </button>
      </nav>

      {lista && (
        <ul className="flex flex-col gap-1">
          <li className="px-1 text-xs text-neutral-400">Faça na ordem que quiser: toque no exercício para abrir.</li>
          {slots.map((s, i) => {
            const e = porSlug.get(sessao.trocas[s.id] ?? s.exercise_id)
            const feitasS = feitasDe(s).length
            return (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => irPara(i)}
                  className={`flex min-h-12 w-full items-center justify-between gap-2 rounded-xl px-3 text-left ${i === idx ? 'bg-neutral-800' : 'bg-neutral-950'}`}
                >
                  <span className="truncate">
                    {i + 1}. {e?.nome_pt ?? s.exercise_id}
                  </span>
                  <span
                    className={`shrink-0 text-sm ${completo(s) ? 'text-emerald-400' : pulados.has(s.id) && feitasS === 0 ? 'text-amber-300' : 'text-neutral-400'}`}
                  >
                    {completo(s)
                      ? 'feito ✓'
                      : pulados.has(s.id) && feitasS === 0
                        ? 'para depois'
                        : s.tipo === 'aerobico'
                          ? `${s.minutos} min`
                          : `${feitasS} de ${planejadas(s)}`}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      <section className={`flex flex-col gap-3 rounded-2xl p-3 ${aerobico ? 'bg-sky-950/40' : 'bg-neutral-900'}`}>
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => onAbrirExercicio(exId)} className="shrink-0" aria-label="Ver como fazer">
            {ex && <img src={ex.imagens[0]} alt="" className="size-16 rounded-lg bg-neutral-800 object-cover" />}
          </button>
          <div className="min-w-0 flex-1">
            <p className="text-lg font-semibold leading-tight">{ex?.nome_pt ?? exId}</p>
            <p className={`text-sm ${aerobico ? 'text-sky-300' : 'text-orange-300'}`}>
              {aerobico
                ? `${slot.minutos} minutos`
                : `${planejadas(slot)} ${planejadas(slot) === 1 ? 'série' : 'séries'} de ${repMin} a ${repMax} ${unidadeReps}${ex?.unilateral ? ' de cada lado' : ''}`}
            </p>
            <button type="button" onClick={() => onAbrirExercicio(exId)} className="text-sm text-neutral-400 underline underline-offset-2">
              Como fazer
            </button>
          </div>
        </div>

        {aerobico ? (
          <p className="text-sm text-neutral-300">{slot.motivo}</p>
        ) : (
          <>
            {memoria && <UltimaVez key={exId} historico={memoria.historico} parecido={memoria.parecido} />}
            {leve && ultimaMesmoTipo.length > 0 && <p className="text-sm text-neutral-300">Semana leve: hoje, use cerca de 70% do peso.</p>}
            {progressaoHoje && (
              <div className="rounded-xl border border-emerald-800 bg-emerald-950/40 p-3">
                <p className="font-semibold text-emerald-300">{progressaoHoje.titulo}</p>
                <p className="text-sm text-neutral-300">{progressaoHoje.motivo}</p>
              </div>
            )}
            <div>
              {primeiraVez ? (
                <p className="text-sm font-semibold text-neutral-200">
                  Primeira vez neste exercício: {comPeso ? 'comece leve.' : 'vá com calma e capriche na postura.'}
                </p>
              ) : (
                <div className="-my-2 flex justify-between gap-3">
                  <button type="button" onClick={() => setAjuda(!ajuda)} aria-expanded={ajuda} className="min-h-12 text-left text-sm text-orange-400">
                    {ajuda ? 'Fechar dica' : comPeso ? 'Como escolher o peso?' : 'Dica'}
                  </button>
                  <button type="button" onClick={() => setMedida(!medida)} aria-expanded={medida} className="min-h-12 text-right text-sm text-neutral-400">
                    {tipo === 'kg' ? 'Em quilos' : tipo === 'placas' ? 'Em placas' : 'Sem peso'} · <span className="text-orange-400">{medida ? 'fechar' : 'mudar'}</span>
                  </button>
                </div>
              )}
              {(ajuda || primeiraVez) && ex?.unilateral && (
                <p className="mb-1 text-sm text-neutral-300">
                  <strong className="text-white">Um lado por vez:</strong> os dois lados juntos contam como uma série.
                </p>
              )}
              {(ajuda || primeiraVez) && (
                <p className="text-sm text-neutral-300">
                  {comPeso
                    ? `Escolha um peso em que as últimas repetições fiquem difíceis, sem perder a postura. Passou de ${repMax} com folga? Aumente. Não chegou a ${repMin}? Diminua.`
                    : segundos
                      ? `Segure a posição de ${repMin} a ${repMax} segundos, respirando normalmente. Perdeu a postura? Pare e anote o tempo que fez.`
                      : `Faça de ${repMin} a ${repMax} repetições com boa postura. Ficou fácil demais? Faça mais devagar ou acrescente uma série.`}
                </p>
              )}
            </div>
            {/* Quem já fez o exercício já escolheu a medida: fica recolhida para o botão caber na tela. */}
            {(medida || primeiraVez) && (
              <>
                <p className="-mb-2 text-xs text-neutral-400">Como o peso aparece no aparelho:</p>
                <div className="flex gap-1" role="group" aria-label="Como o peso aparece no aparelho">
                  {MEDIDAS.map((m) => (
                    <button
                      key={m.valor}
                      type="button"
                      onClick={() => setTipos({ ...tipos, [slot.id]: m.valor })}
                      className={`min-h-12 flex-1 rounded-lg text-sm ${
                        (tipo === m.valor || (m.valor === 'peso_corporal' && tipo === 'elastico')) ? 'bg-neutral-100 font-semibold text-black' : 'bg-neutral-800 text-neutral-300'
                      }`}
                    >
                      {m.rotulo}
                    </button>
                  ))}
                </div>
                {tipo === 'placas' && (
                  <p className="-mt-1 text-xs text-neutral-400">
                    Máquina com pino: anote o número da placa onde o pino está (se a placa mostrar quilos, escolha Quilos).
                  </p>
                )}
              </>
            )}
          </>
        )}

        <ol className="flex flex-col gap-2">
          {linhas.map((n) => {
            const feita = feitas.find((l) => l.serie_num === n)
            const nome = aerobico ? 'Aeróbico' : `${n}ª série${n > planejadas(slot) ? ' (extra)' : ''}`
            if (feita && editando?.id === feita.id) {
              return (
                <li key={n} className="flex flex-col gap-2">
                  <p className="text-sm font-semibold">Corrigindo a {nome.toLowerCase()}</p>
                  {editor(
                    <div className="flex flex-col gap-2">
                      <BotaoGrande onClick={() => void salvar()} disabled={gravando || (faltaPeso && !aerobico)}>
                        Salvar correção
                      </BotaoGrande>
                      <div className="grid grid-cols-2 gap-2">
                        <button type="button" onClick={() => setEditando(null)} className="min-h-12 rounded-xl border border-neutral-600">
                          Cancelar
                        </button>
                        <button type="button" onClick={() => void apagar()} className="min-h-12 rounded-xl border border-red-800 text-red-300">
                          Apagar série
                        </button>
                      </div>
                    </div>,
                  )}
                </li>
              )
            }
            if (feita) {
              return (
                <li key={n}>
                  <button
                    type="button"
                    onClick={() => {
                      setEditando(feita)
                      setEdicao(null)
                    }}
                    className="flex min-h-12 w-full items-center gap-3 rounded-xl bg-emerald-950 px-3 text-left"
                  >
                    <span className="text-lg text-emerald-400">✓</span>
                    <span className="flex-1">
                      <span className="text-sm text-neutral-400">{nome}</span>{' '}
                      <span className="font-semibold">{textoSerie(feita)}</span>
                      {feita.tecnica && <span className="block text-xs text-violet-300">{INFO_TECNICA[feita.tecnica].nome}</span>}
                      {feita.recorde && <span className="text-amber-300"> ★</span>}
                    </span>
                    <span className="text-sm text-neutral-400">Editar</span>
                  </button>
                </li>
              )
            }
            if (n === proximaNum && !editando) {
              return (
                <SerieAtual key={`${slot.id}:${n}`} rolar={n > 1}>
                  <p className="text-sm font-semibold">
                    {nome} <span className="font-normal text-neutral-400">· faça e confirme o que fez</span>
                  </p>
                  {tecnica && <Variacao key={`${slot.id}:${tecnica}`} tecnica={tecnica} onNormal={alternarNormal} />}
                  {querNormal && variacaoDa(n) && (
                    <button type="button" onClick={alternarNormal} className="min-h-12 text-left text-sm text-violet-300">
                      Fazer com a variação: {INFO_TECNICA[variacaoDa(n)!].nome.toLowerCase()}
                    </button>
                  )}
                  {editor(
                    <>
                      <BotaoGrande onClick={() => void salvar()} disabled={gravando || (faltaPeso && !aerobico)}>
                        ✓ Feito
                      </BotaoGrande>
                      {faltaPeso && <p className="text-center text-xs text-neutral-400">Coloque o peso que vai usar.</p>}
                      {podeRepetir && base && (
                        <button
                          type="button"
                          onClick={() => void repetirIguais()}
                          disabled={gravando}
                          className="min-h-12 rounded-xl border border-emerald-800 px-3 text-sm text-emerald-200 disabled:opacity-40"
                        >
                          {restantes.length === 1 ? (restantes[0] === planejadas(slot) ? 'Fiz a última igual' : 'Fiz a próxima igual') : restantes.at(-1) === planejadas(slot) ? `Fiz as outras ${restantes.length} iguais` : `Fiz as próximas ${restantes.length} iguais`} ·{' '}
                          <span className="font-semibold">{textoSerie(base)}</span>
                        </button>
                      )}
                    </>,
                  )}
                </SerieAtual>
              )
            }
            return (
              <li key={n} className="flex min-h-12 items-center gap-3 rounded-xl border border-dashed border-neutral-700 px-3 text-neutral-400">
                <span className="text-lg">○</span>
                <span className="flex-1 text-sm">
                  {nome}{' '}
                  {variacaoDa(n) && !querNormal ? (
                    <span className="text-violet-300">· {INFO_TECNICA[variacaoDa(n)!].nome.toLowerCase()}</span>
                  ) : (
                    !faltaPeso && <span className="text-neutral-300">· {textoValores(v)}</span>
                  )}
                </span>
              </li>
            )
          })}
        </ol>

        {!aerobico && (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setExtras({ ...extras, [slot.id]: (extras[slot.id] ?? 0) + 1 })}
              className="min-h-12 flex-1 rounded-xl border border-neutral-700 text-sm"
            >
              + Mais uma série
            </button>
            {extraVazia && (
              <button
                type="button"
                onClick={() => setExtras({ ...extras, [slot.id]: Math.max(0, (extras[slot.id] ?? 0) - 1) })}
                className="min-h-12 rounded-xl border border-neutral-700 px-3 text-sm"
              >
                Tirar a extra
              </button>
            )}
          </div>
        )}

        {completo(slot) && !aerobico && (
          <div className="flex flex-col gap-2 rounded-xl border border-neutral-700 p-3">
            <p className="font-semibold">Como foi esse exercício?</p>
            <div className="grid grid-cols-3 gap-2">
              {ESFORCOS.map((e) => (
                <button
                  key={e.valor}
                  type="button"
                  onClick={() => void avaliarExercicio(sessao, slot.id, esforcos[slot.id] === e.valor ? null : e.valor)}
                  className={`min-h-12 rounded-xl text-sm font-semibold ${
                    esforcos[slot.id] === e.valor ? 'bg-orange-500 text-black' : 'bg-neutral-800'
                  }`}
                >
                  {e.rotulo}
                </button>
              ))}
            </div>
            <p className="text-xs text-neutral-400">Opcional. Ajuda o app a saber quando é hora de aumentar o peso.</p>
          </div>
        )}

        {completo(slot) &&
          (faltam === 0 ? (
            <BotaoGrande onClick={() => void terminar()}>Terminar treino</BotaoGrande>
          ) : (
            <BotaoGrande onClick={() => irPara(proximoPendente(idx))}>Próximo exercício ›</BotaoGrande>
          ))}
      </section>

      {!completo(slot) && proximoPendente(idx) >= 0 && (
        <button type="button" onClick={pular} className="min-h-12 rounded-xl border border-neutral-700 px-3 text-sm">
          Pular por agora · fazer depois ›
        </button>
      )}

      {!aerobico && (
        <section className="flex flex-col gap-2">
          {sessao.trocas[slot.id] ? (
            <button type="button" onClick={() => void trocarHoje(sessao, slot.id, null)} className="min-h-12 text-left text-sm text-orange-400">
              Trocado só hoje · voltar para {original?.nome_pt ?? slot.exercise_id}
            </button>
          ) : (
            <button type="button" onClick={() => setTrocando(!trocando)} className="min-h-12 text-left text-sm text-orange-400">
              {trocando ? 'Fechar' : 'Aparelho ocupado? Trocar só hoje'}
            </button>
          )}
          {trocando &&
            (opcoesTroca.length === 0 ? (
              <p className="text-sm text-neutral-400">Nenhuma alternativa na sua academia para este exercício.</p>
            ) : (
              opcoesTroca.map((e) => (
                <button
                  key={e.slug}
                  type="button"
                  onClick={() => {
                    void trocarHoje(sessao, slot.id, e.slug)
                    setTrocando(false)
                  }}
                  className="flex min-h-12 items-center gap-3 rounded-xl border border-neutral-800 p-2 text-left"
                >
                  <img src={e.imagens[0]} alt="" loading="lazy" className="size-10 rounded-lg bg-neutral-800 object-cover" />
                  <span>{e.nome_pt}</span>
                </button>
              ))
            ))}
        </section>
      )}

      {validas.length === 0 && (
        <button
          type="button"
          onClick={() => void cancelar()}
          className={`min-h-12 rounded-xl px-3 text-left text-sm ${confirmarCancelar ? 'bg-red-950 text-red-200' : 'text-neutral-400 underline underline-offset-2'}`}
        >
          {confirmarCancelar ? 'Cancelar mesmo? Toque de novo. O treino não conta como feito.' : 'Abriu sem querer? Cancelar este treino'}
        </button>
      )}

      <div className="sticky bottom-0 mt-auto pb-2">
        <BarraDescanso ate={descanso.ate} onSomar={() => descanso.somar(30)} onPular={descanso.pular} />
      </div>
    </main>
  )
}

/** Tempo de treino, contando só o tempo ativo (sem pausas nem paradas longas). */
function RelogioTreino({ sessao, logs }: { sessao: Session; logs: readonly SetLog[] }) {
  const [agora, setAgora] = useState(() => new Date().toISOString())
  useEffect(() => {
    const t = setInterval(() => setAgora(new Date().toISOString()), 10_000)
    return () => clearInterval(t)
  }, [])
  return (
    <p className="flex-1 text-sm text-neutral-300">
      Tempo de treino: <strong className="text-white tabular-nums">{textoDuracao(duracaoAtiva(sessao, logs, agora))}</strong>
    </p>
  )
}

/**
 * A série a fazer agora. Da segunda em diante, sobe a tela só o necessário para os campos e o
 * "Feito" ficarem acima do cronômetro: ninguém rola a tela entre uma série e outra.
 */
function SerieAtual({ rolar, children }: { rolar: boolean; children: ReactNode }) {
  const ref = useRef<HTMLLIElement>(null)
  useEffect(() => {
    if (rolar) ref.current?.scrollIntoView({ block: 'nearest' })
  }, [rolar])
  return (
    <li ref={ref} className="flex scroll-mb-24 flex-col gap-2">
      {children}
    </li>
  )
}

function BotaoGrande({ children, onClick, disabled }: { children: ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="min-h-14 w-full rounded-xl bg-orange-500 text-lg font-bold text-black active:bg-orange-400 disabled:opacity-40"
    >
      {children}
    </button>
  )
}

interface PassoProps {
  rotulo: string
  valor: number | null
  passo: number
  decimal?: boolean
  onChange: (n: number | null) => void
}

/** Campo com − e + grandes; tocar no número permite digitar. */
function Passo({ rotulo, valor, passo, decimal, onChange }: PassoProps) {
  const [texto, setTexto] = useState<string | null>(null)
  const mostrar = texto ?? (valor === null ? '' : num(valor, 2))
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        aria-label={`Menos ${rotulo.toLowerCase()}`}
        onClick={() => onChange(Math.max(0, (valor ?? 0) - passo))}
        className="min-h-14 min-w-14 rounded-xl bg-neutral-700 text-2xl font-bold active:bg-neutral-600"
      >
        −
      </button>
      <label className="flex min-w-0 flex-1 flex-col items-center">
        <span className="text-xs text-neutral-400">{rotulo}</span>
        <input
          inputMode={decimal ? 'decimal' : 'numeric'}
          value={mostrar}
          placeholder="—"
          aria-label={rotulo}
          onFocus={(e) => e.target.select()}
          onChange={(e) => setTexto(e.target.value)}
          onBlur={() => {
            if (texto !== null) {
              const n = Number(texto.replace(',', '.'))
              onChange(texto.trim() === '' || Number.isNaN(n) ? null : Math.max(0, n))
            }
            setTexto(null)
          }}
          className="w-full bg-transparent text-center text-3xl font-bold tabular-nums outline-none"
        />
      </label>
      <button
        type="button"
        aria-label={`Mais ${rotulo.toLowerCase()}`}
        onClick={() => onChange((valor ?? 0) + passo)}
        className="min-h-14 min-w-14 rounded-xl bg-neutral-700 text-2xl font-bold active:bg-neutral-600"
      >
        +
      </button>
    </div>
  )
}
