import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Cronômetro de descanso. Guarda a hora de término (não a contagem): fechar o
 * app, bloquear a tela ou trocar de aplicativo não atrapalha a conta.
 */
export function useDescanso(sessionId: string) {
  const chave = `descanso:${sessionId}`
  const [ate, setAte] = useState<number | null>(() => {
    const v = Number(localStorage.getItem(chave))
    return v > Date.now() ? v : null
  })
  const definir = useCallback(
    (v: number | null) => {
      setAte(v)
      if (v) localStorage.setItem(chave, String(v))
      else localStorage.removeItem(chave)
    },
    [chave],
  )
  return {
    ate,
    iniciar: (segundos: number) => definir(Date.now() + segundos * 1000),
    somar: (segundos: number) => definir(Math.max(Date.now(), ate ?? Date.now()) + segundos * 1000),
    pular: () => definir(null),
  }
}

function avisarFim() {
  navigator.vibrate?.([300, 150, 300])
  try {
    const ctx = new AudioContext()
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.frequency.value = 880
    g.gain.setValueAtTime(0.2, ctx.currentTime)
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6)
    o.connect(g).connect(ctx.destination)
    o.start()
    o.stop(ctx.currentTime + 0.6)
    o.onended = () => void ctx.close()
  } catch {
    // Sem áudio: fica a vibração e o aviso na tela.
  }
}

interface Props {
  ate: number | null
  onSomar: () => void
  onPular: () => void
}

/** Barra fixa no rodapé. Não bloqueia nada: dá para registrar a próxima série a qualquer hora. */
export function BarraDescanso({ ate, onSomar, onPular }: Props) {
  const [agora, setAgora] = useState(Date.now())
  const avisado = useRef<number | null>(null)
  useEffect(() => {
    if (!ate) return
    const t = setInterval(() => setAgora(Date.now()), 250)
    return () => clearInterval(t)
  }, [ate])

  const restante = ate ? Math.ceil((ate - agora) / 1000) : null
  useEffect(() => {
    if (ate && restante !== null && restante <= 0 && avisado.current !== ate) {
      avisado.current = ate
      if (document.visibilityState === 'visible') avisarFim()
    }
  }, [ate, restante])

  if (!ate || restante === null) return null
  const acabou = restante <= 0
  const seg = Math.max(0, restante)
  return (
    <div
      role="timer"
      className={`flex items-center gap-2 rounded-2xl p-2 pl-4 ${acabou ? 'bg-emerald-900 text-emerald-100' : 'bg-neutral-800'}`}
    >
      <div className="flex-1">
        <p className="text-xs text-neutral-300">{acabou ? 'Descanso terminou' : 'Descanso'}</p>
        <p className="text-2xl font-bold tabular-nums">
          {acabou ? 'Próxima série!' : `${Math.floor(seg / 60)}:${String(seg % 60).padStart(2, '0')}`}
        </p>
      </div>
      {!acabou && (
        <button type="button" onClick={onSomar} className="min-h-12 rounded-xl bg-neutral-700 px-3 font-semibold active:bg-neutral-600">
          +30 s
        </button>
      )}
      <button type="button" onClick={onPular} className="min-h-12 rounded-xl bg-neutral-700 px-3 font-semibold active:bg-neutral-600">
        {acabou ? 'Ok' : 'Pular'}
      </button>
    </div>
  )
}

/** Mantém a tela acesa durante o treino (onde o navegador permitir). */
export function useTelaAcesa() {
  useEffect(() => {
    let trava: WakeLockSentinel | null = null
    const pedir = async () => {
      try {
        if (document.visibilityState === 'visible' && 'wakeLock' in navigator) trava = await navigator.wakeLock.request('screen')
      } catch {
        // Bateria fraca ou navegador sem suporte: segue sem.
      }
    }
    void pedir()
    document.addEventListener('visibilitychange', pedir)
    return () => {
      document.removeEventListener('visibilitychange', pedir)
      void trava?.release().catch(() => {})
    }
  }, [])
}
