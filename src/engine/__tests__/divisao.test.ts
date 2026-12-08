/**
 * Dias por músculos que trabalham juntos, variações de série e memória do exercício — revisão
 * pedida depois da primeira semana de uso: peito, costas, ombros e braços caíam no mesmo dia.
 */
import { describe, expect, it } from 'vitest'
import catalogoJson from '../../../data/exercises.pt.json'
import { montarMesociclo, type EntradaPrograma, type PropostaMesociclo } from '../builder'
import { contaSegundos, faixaDe, type Exercicio } from '../catalogo'
import { exercicioParecido, ultimosTreinos } from '../historico'
import { sugestoesDoMotor, type EntradaPlato, type HistoricoSlot } from '../plateau'
import { proximaCarga, sugestaoSerie, type SerieBase, type TreinoDoExercicio } from '../progression'
import { ajustarSugestao, INFO_TECNICA, TECNICAS, tecnicaDaSerie, tecnicasPossiveis, type PerfilTecnica } from '../tecnicas'
import { grupoDe, type Grupo } from '../volume'

const catalogo = catalogoJson as Exercicio[]
const porSlug = new Map(catalogo.map((e) => [e.slug, e]))
const ex = (slug: string) => porSlug.get(slug)!
const COMPLETA = [...new Set(catalogo.map((e) => e.equipamento))]

const entrada = (p: Partial<EntradaPrograma> = {}): EntradaPrograma => ({
  nivel: 'intermediario', objetivo: 'emagrecimento', dias_semana: 5, minutos_sessao: 60, musculos_prioritarios: [],
  foco: 'equilibrado', conhecimento: 'alguns', constraints: [], equipamentos: COMPLETA, catalogo, ...p,
})
const musculacao = (d: PropostaMesociclo['dias'][number]) => d.slots.filter((s) => s.tipo !== 'aerobico')
/** Séries diretas de cada músculo em cada dia. */
const porDia = (p: PropostaMesociclo) =>
  p.dias.map((d) => {
    const m = new Map<Grupo, number>()
    for (const s of musculacao(d)) {
      const g = grupoDe(ex(s.exercise_id).musculo_primario)
      if (g) m.set(g, (m.get(g) ?? 0) + s.series_alvo)
    }
    return m
  })

describe('divisão da semana', () => {
  it('peito e costas nunca no mesmo dia, nem bíceps e tríceps, com 3 dias ou mais', () => {
    for (const foco of ['equilibrado', 'superior', 'inferior'] as const)
      for (const dias_semana of [3, 4, 5, 6]) {
        // Foco em pernas com 3 dias: sobra um único dia para a parte de cima.
        if (foco === 'inferior' && dias_semana === 3) continue
        for (const prioritarios of [[], ['peito', 'biceps', 'quadriceps'], ['gluteos', 'quadriceps', 'dorsais']])
          for (const d of porDia(montarMesociclo(entrada({ foco, dias_semana, musculos_prioritarios: prioritarios })))) {
            const r = `${foco} ${dias_semana} ${prioritarios.join()}`
            expect(d.has('peito') && d.has('costas'), r).toBe(false)
            expect(d.has('biceps') && d.has('triceps'), r).toBe(false)
            expect(d.has('peito') && (d.has('quadriceps') || d.has('gluteos')), r).toBe(false)
          }
      }
  })

  it('dois dias seguidos não pedem os mesmos músculos principais', () => {
    for (const foco of ['equilibrado', 'superior'] as const)
      for (const dias_semana of [3, 4, 5, 6]) {
        const dias = porDia(montarMesociclo(entrada({ foco, dias_semana })))
        for (let i = 1; i < dias.length; i++)
          for (const g of ['peito', 'costas', 'quadriceps', 'gluteos', 'biceps', 'triceps'] as const)
            expect(dias[i]!.has(g) && dias[i - 1]!.has(g), `${foco} ${dias_semana} dia ${i + 1} ${g}`).toBe(false)
      }
  })

  it('foco em cima, 5 dias: peito e costas duas vezes, um dia de pernas e o quadríceps escolhido em outro', () => {
    const p = montarMesociclo(entrada({ foco: 'superior', conhecimento: 'bem', musculos_prioritarios: ['peito', 'biceps', 'quadriceps'] }))
    expect(p.dias.map((d) => d.nome)).toEqual([
      'Peito e tríceps', 'Costas e bíceps A', 'Pernas completas', 'Ombros, peito e tríceps', 'Costas e bíceps B + quadríceps',
    ])
    const dias = porDia(p)
    for (const g of ['peito', 'costas', 'biceps', 'triceps', 'quadriceps'] as const) expect(dias.filter((d) => d.has(g)), g).toHaveLength(2)
    const v = new Map(p.volume.map((x) => [x.grupo, x]))
    for (const g of ['peito', 'costas', 'ombros', 'biceps', 'triceps', 'quadriceps'] as const) expect(v.get(g)!.planejado, g).toBeGreaterThanOrEqual(12)
  })

  it('corpo por igual, 5 dias', () => {
    const p = montarMesociclo(entrada({ objetivo: 'saude', musculos_prioritarios: ['gluteos', 'quadriceps', 'dorsais'] }))
    expect(p.dias.map((d) => d.nome)).toEqual(['Quadríceps e glúteos', 'Costas e bíceps', 'Peito e tríceps', 'Posterior de coxa e glúteos', 'Costas e ombros'])
  })

  it('músculo escolhido sem exercício próprio entra num dia da mesma metade do corpo', () => {
    const p = montarMesociclo(entrada({ dias_semana: 3, musculos_prioritarios: ['gluteos'] }))
    for (const d of porDia(p)) if (d.has('gluteos')) expect(d.has('quadriceps')).toBe(true)
  })

  it('plano refeito aproveita o que a pessoa já fez', () => {
    const feitos = ['Leverage_Chest_Press', 'V-Bar_Pulldown', 'Seated_Leg_Curl', 'EZ-Bar_Curl', 'Hack_Squat']
    const usados = (p: PropostaMesociclo) => feitos.filter((f) => p.dias.some((d) => d.slots.some((s) => s.exercise_id === f))).length
    expect(usados(montarMesociclo(entrada({ feitos })))).toBe(feitos.length)
    expect(usados(montarMesociclo(entrada()))).toBeLessThan(feitos.length)
  })

  it('prancha em segundos, inclusive nos planos antigos', () => {
    expect(contaSegundos('Plank')).toBe(true)
    expect(faixaDe('Plank', 10, 15)).toEqual([20, 40])
    expect(faixaDe('Crunches', 20, 40)).toEqual([10, 15])
    const prancha = montarMesociclo(entrada()).dias.flatMap((d) => d.slots).find((s) => s.exercise_id === 'Plank')!
    expect([prancha.rep_min, prancha.rep_max]).toEqual([20, 40])
  })
})

const INTER: PerfilTecnica = { nivel: 'intermediario', cautela: false }

describe('variações de série', () => {
  it('no máximo 2 por treino, uma por músculo, só em exercício menor em que cabem', () => {
    for (const foco of ['equilibrado', 'superior', 'inferior'] as const)
      for (const dias_semana of [2, 3, 4, 5, 6]) {
        const p = montarMesociclo(entrada({ foco, dias_semana }))
        for (const d of p.dias) {
          const com = d.slots.filter((s) => s.tecnica)
          expect(com.length).toBeLessThanOrEqual(2)
          expect(new Set(com.map((s) => ex(s.exercise_id).musculo_primario)).size).toBe(com.length)
          for (const s of com) {
            expect(s.tipo).toBe('acessorio')
            expect(tecnicasPossiveis(ex(s.exercise_id), INTER)).toContain(s.tecnica)
          }
        }
      }
  })

  it('variam de verdade ao longo da semana', () => {
    const p = montarMesociclo(entrada())
    expect(new Set(p.dias.flatMap((d) => d.slots).map((s) => s.tecnica).filter(Boolean)).size).toBeGreaterThanOrEqual(4)
  })

  it('quem está começando, tem restrição ou sinal de alerta só recebe as leves', () => {
    for (const extra of [{ nivel: 'iniciante' as const }, { cautela: true }, { constraints: ['sem_impacto' as const] }, { conhecimento: 'nenhum' as const }]) {
      const usadas = montarMesociclo(entrada(extra)).dias.flatMap((d) => d.slots).map((s) => s.tecnica).filter(Boolean)
      expect(usadas.length).toBeGreaterThan(0)
      for (const t of usadas) expect(['descida_lenta', 'pausa']).toContain(t)
    }
  })

  it('não entram em exercício grande, de um lado só, com barra nem no abdômen', () => {
    for (const s of ['Barbell_Squat', 'Leg_Press', 'Single-Leg_Leg_Extension', 'Barbell_Curl', 'Ab_Crunch_Machine', 'Plank'])
      expect(tecnicasPossiveis(ex(s), INTER), s).toEqual([])
    expect(tecnicasPossiveis(ex('Leg_Extensions'), INTER)).toEqual([...TECNICAS])
    expect(tecnicasPossiveis(ex('Dumbbell_Flyes'), INTER)).toEqual(['descida_lenta'])
    expect(tecnicasPossiveis(ex('Calf_Press_On_The_Leg_Press_Machine'), INTER)).not.toContain('reduzir_continuar')
  })

  it('só na última série, da semana 2 em diante e fora da semana leve', () => {
    const t = (p: Partial<Parameters<typeof tecnicaDaSerie>[0]>) =>
      tecnicaDaSerie({ tecnica: 'segurar_final', exercicio: ex('Leg_Extensions'), perfil: INTER, semana: 2, semanas: 6, serieNum: 3, planejadas: 3, ...p })
    expect(t({})).toBe('segurar_final')
    expect(t({ serieNum: 2 })).toBeNull()
    expect(t({ serieNum: 4 })).toBeNull()
    expect(t({ semana: 1 })).toBeNull()
    expect(t({ semana: 6 })).toBeNull()
    expect(t({ planejadas: 1, serieNum: 1 })).toBeNull()
    // Exercício trocado ou questionário refeito com cuidado: volta à série normal.
    expect(t({ exercicio: ex('Leg_Press') })).toBeNull()
    expect(t({ perfil: { nivel: 'intermediario', cautela: true } })).toBeNull()
  })

  it('já preenche o que muda: 8 repetições ao segurar, peso menor na descida lenta', () => {
    const v = { carga: 20, placas: null, reps: 12 }
    expect(ajustarSugestao('segurar_final', v)).toEqual({ carga: 20, placas: null, reps: 8 })
    expect(ajustarSugestao('descida_lenta', v)).toEqual({ carga: 17, placas: null, reps: 12 })
    expect(ajustarSugestao('pausa', { carga: null, placas: 4, reps: 10 }).placas).toBe(3)
    expect(ajustarSugestao('pausa', { carga: null, placas: 1, reps: 10 }).placas).toBe(1)
    expect(ajustarSugestao('reduzir_continuar', v)).toEqual(v)
  })

  it('toda variação explica como fazer, para que serve e como anotar, sem termo técnico', () => {
    for (const t of TECNICAS) {
      const i = INFO_TECNICA[t]
      expect(i.passos.length).toBeGreaterThanOrEqual(3)
      expect(i.passos.join(' ')).toContain('não prenda o ar')
      expect([i.nome, i.resumo, i.porque, i.anotar, ...i.passos].join(' ')).not.toMatch(/drop|rest-pause|isom|excêntric|RIR|falha/i)
    }
  })
})

let n = 0
const serie = (p: Partial<SerieBase>): SerieBase => ({
  id: `l${++n}`, session_id: 's1', exercise_id: 'Leg_Extensions', serie_num: 1, tipo_carga: 'kg', carga: 20, placas: null, reps: 12, rir: null,
  minutos: null, gym_id: 'g', maquina_label: null, substitui_id: null, anulada: false, created_at: '2026-12-01T10:00:00.000Z', ...p,
})
const treino = (i: number, series: Partial<SerieBase>[], extra: Partial<TreinoDoExercicio> = {}): TreinoDoExercicio => ({
  session_id: `s${i}`, iniciada_em: `2026-12-0${i}T10:00:00.000Z`, semana: i, leve: false, esforco: 'na_medida',
  series: series.map((s, k) => serie({ session_id: `s${i}`, serie_num: k + 1, created_at: `2026-12-0${i}T10:0${k}:00.000Z`, ...s })), ...extra,
})

describe('a variação não atrapalha a evolução', () => {
  const base = { rep_min: 8, rep_max: 12, series_alvo: 3, regiao: 'inferior' as const, equipamento: 'cadeira_extensora' }

  it('séries normais no topo sobem o peso, mesmo com a última mais leve', () => {
    const r = proximaCarga({ ...base, historico: [treino(1, [{}, {}, { carga: 17, reps: 8, tecnica: 'descida_lenta' }])] })!
    expect(r.acao).toBe('subir')
    expect(r.carga).toBe(24)
  })
  it('8 repetições e segurar não viram "abaixo do mínimo"', () => {
    const r = proximaCarga({ ...base, rep_min: 10, rep_max: 15, historico: [treino(1, [{}, {}, { reps: 8, tecnica: 'segurar_final' }])] })!
    expect(r.acao).toBe('mais_reps')
    expect(r.reps).toBe(13)
  })
  it('faltou série normal: não sobe', () => {
    expect(proximaCarga({ ...base, historico: [treino(1, [{}, { tecnica: 'pausa' }])] })!.acao).toBe('mais_reps')
  })
  it('série extra depois da variação volta ao peso normal', () => {
    const feitasHoje = [serie({}), serie({ carga: 17, tecnica: 'pausa' })]
    expect(sugestaoSerie({ feitasHoje, ultimaVez: [], serieNum: 3, repMin: 8, minutosAlvo: null, semanaLeve: false }).carga).toBe(20)
  })
  it('prancha avança de 5 em 5 segundos e não fala em repetições', () => {
    const p = { ...base, rep_min: 20, rep_max: 40, series_alvo: 2, segundos: true }
    const t = (reps: number) => treino(1, [{ tipo_carga: 'peso_corporal', carga: null, reps }, { tipo_carga: 'peso_corporal', carga: null, reps }])
    const r = proximaCarga({ ...p, historico: [t(25)] })!
    expect(r.titulo).toBe('Hoje: tente 30 segundos')
    for (const reps of [10, 25, 40]) {
      const x = proximaCarga({ ...p, historico: [t(reps)] })!
      expect(x.titulo + x.motivo).not.toMatch(/repeti|peso/)
    }
  })
})

describe('platô: a variação vem antes de mudar o exercício', () => {
  const parado = (s: Partial<HistoricoSlot> = {}): HistoricoSlot => ({
    slot_id: 'a', exercise_id: 'Leg_Extensions', nome: 'Cadeira extensora', rep_min: 10, rep_max: 15, series_alvo: 3,
    treinos: [1, 2, 3, 4].map((i) => treino(i, [{}, {}, {}])), ...s,
  })
  const motor = (p: Partial<EntradaPlato>) =>
    sugestoesDoMotor({ slots: [parado()], sessoes: [], intervencoes: [], alternativa: () => ({ slug: 'x', nome: 'X' }), cabemMaisSeries: () => true, pausado: false, ...p })[0]!

  it('sugere a variação, com o passo a passo no treino', () => {
    const s = motor({ variacao: () => 'segurar_final' })
    expect(s).toMatchObject({ gatilho: 'A', degrau: 0, tipo: 'variar_serie', dados: { tecnica: 'segurar_final' } })
    expect(s.motivo).toContain('8 repetições e 10 segundos parado')
  })
  it('sem variação que caiba, segue a escada de sempre', () => {
    expect(motor({ variacao: () => null })).toMatchObject({ degrau: 1, tipo: 'faixa_reps' })
    expect(motor({})).toMatchObject({ degrau: 1, tipo: 'faixa_reps' })
  })
  it('variou e continuou parado: muda as repetições, não pula degrau', () => {
    const iv = { slot_id: 'velho', novo_slot_id: 'a', gatilho: 'A', tipo: 'variar_serie', status: 'aceita', created_at: '2026-11-30T00:00:00.000Z' } as const
    expect(motor({ intervencoes: [iv], variacao: () => 'pausa' })).toMatchObject({ degrau: 1, tipo: 'faixa_reps' })
  })
  it('prancha não troca a faixa de repetições', () => {
    expect(motor({ slots: [parado({ segundos: true })] })).toMatchObject({ degrau: 2, tipo: 'trocar_exercicio' })
  })
})

describe('memória do exercício', () => {
  it('do mais novo ao mais velho, com a diferença para o treino anterior; a semana leve não entra na conta', () => {
    const h = ultimosTreinos([
      treino(1, [{ carga: 18, reps: 10 }]),
      treino(2, [{ carga: 20, reps: 8 }, { carga: 18, reps: 12 }]),
      treino(3, [{ carga: 14, reps: 8 }], { leve: true }),
      treino(4, [{ carga: 20, reps: 10 }]),
      treino(5, [{ carga: 20, reps: 10 }, { carga: 24, reps: 10, tecnica: 'pausa' }]),
    ])
    expect(h.map((t) => t.session_id)).toEqual(['s5', 's4', 's3', 's2', 's1'])
    expect(h.map((t) => t.mudanca)).toEqual([{ tipo: 'igual', valor: 0 }, { tipo: 'repeticoes', valor: 2 }, null, { tipo: 'peso', valor: 2 }, null])
  })
  it('guarda 5 e não compara quilos com placas', () => {
    const h = ultimosTreinos([1, 2, 3, 4, 5, 6].map((i) => treino(i, [i === 6 ? { tipo_carga: 'placas', carga: null, placas: 5 } : {}])))
    expect(h).toHaveLength(5)
    expect(h[0]!.mudanca).toBeNull()
  })
  it('primeira vez: lembra do exercício parecido mais recente', () => {
    const feitas = [
      serie({ exercise_id: 'Wide-Grip_Lat_Pulldown', tipo_carga: 'placas', carga: null, placas: 6, created_at: '2026-12-01T10:00:00.000Z' }),
      serie({ exercise_id: 'V-Bar_Pulldown', session_id: 's2', tipo_carga: 'placas', carga: null, placas: 10, created_at: '2026-12-02T10:00:00.000Z' }),
      serie({ exercise_id: 'Barbell_Curl', session_id: 's3', created_at: '2026-12-03T10:00:00.000Z' }),
    ]
    const r = exercicioParecido(ex('Close-Grip_Front_Lat_Pulldown'), feitas, porSlug)!
    expect(r.exercicio.slug).toBe('V-Bar_Pulldown')
    expect(r.serie.placas).toBe(10)
    expect(exercicioParecido(ex('Leg_Press'), feitas, porSlug)).toBeNull()
  })
})

describe('de uma fase para a outra', () => {
  const itens = (p: PropostaMesociclo) => p.dias.flatMap(musculacao)
  const PESSOAS = [
    { foco: 'superior' as const, conhecimento: 'bem' as const, musculos_prioritarios: ['peito', 'biceps', 'quadriceps'] },
    { foco: 'equilibrado' as const, conhecimento: 'alguns' as const },
    { foco: 'inferior' as const, conhecimento: 'alguns' as const, musculos_prioritarios: ['gluteos'] },
  ]
  /** Fase seguinte em que tudo subiu, menos os `travados`. */
  const seguinte = (antes: PropostaMesociclo, p: Partial<EntradaPrograma>, travados: string[] = []) => {
    const s = itens(antes)
    return montarMesociclo(
      entrada({
        ...p,
        anteriores: s.map((x) => x.exercise_id),
        travados,
        evoluindo: s.map((x) => x.exercise_id).filter((x) => !travados.includes(x)),
        tecnicasAnteriores: s.flatMap((x) => (x.tecnica ? [{ exercise_id: x.exercise_id, tecnica: x.tecnica }] : [])),
      }),
    )
  }

  it('os principais que evoluem continuam, o que travou sai e os menores variam', () => {
    for (const pessoa of PESSOAS) {
      const um = montarMesociclo(entrada(pessoa))
      const principais = itens(um).filter((s) => s.tipo === 'composto').map((s) => s.exercise_id)
      const travado = principais[0]!
      const dois = itens(seguinte(um, pessoa, [travado])).map((s) => s.exercise_id)
      expect(dois, pessoa.foco).not.toContain(travado)
      const mantidos = principais.filter((x) => x !== travado && dois.includes(x))
      expect(mantidos.length / (principais.length - 1), pessoa.foco).toBeGreaterThanOrEqual(0.8)
      const menores = itens(um).filter((s) => s.tipo === 'acessorio').map((s) => s.exercise_id)
      expect(menores.filter((x) => !dois.includes(x)).length, pessoa.foco).toBeGreaterThanOrEqual(3)
    }
  })

  it('a divisão continua valendo e a variação não se repete no mesmo exercício quando há outra', () => {
    for (const pessoa of PESSOAS) {
      let fase = montarMesociclo(entrada(pessoa))
      for (let n = 2; n <= 5; n++) {
        const nova = seguinte(fase, pessoa)
        expect(nova.dias.map((d) => d.nome)).toEqual(fase.dias.map((d) => d.nome))
        const antes = new Map(itens(fase).filter((s) => s.tecnica).map((s) => [s.exercise_id, s.tecnica]))
        const com = itens(nova).filter((s) => s.tecnica)
        expect(com.length).toBeGreaterThan(3)
        for (const s of com) if (tecnicasPossiveis(ex(s.exercise_id), INTER).length > 1) expect(s.tecnica, `${pessoa.foco} fase ${n} ${s.exercise_id}`).not.toBe(antes.get(s.exercise_id))
        fase = nova
      }
    }
  })

  it('mudou o foco ou os dias: a divisão acompanha', () => {
    const antes = montarMesociclo(entrada({ foco: 'superior' }))
    expect(seguinte(antes, { foco: 'inferior', dias_semana: 4 }).dias.map((d) => d.nome)).toEqual([
      'Pernas: quadríceps e glúteos', 'Costas e bíceps', 'Glúteos e posterior de coxa', 'Peito, ombros e tríceps',
    ])
  })
})
