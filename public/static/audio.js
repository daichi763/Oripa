// ===== Web Audio API 効果音エンジン(UI操作音のみ/演出音は動画側の音声を使用) =====
const SFX = (() => {
  let ctx = null
  let muted = localStorage.getItem('sfx_muted') === '1'

  function ac() {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)()
    if (ctx.state === 'suspended') ctx.resume()
    return ctx
  }
  function master(vol = 1) {
    const g = ac().createGain()
    g.gain.value = muted ? 0 : vol
    g.connect(ac().destination)
    return g
  }
  function tone({ freq = 440, type = 'sine', dur = 0.2, vol = 0.3, when = 0, slideTo = null, decay = true }) {
    if (muted) return
    try {
      const t0 = ac().currentTime + when
      const o = ac().createOscillator()
      const g = ac().createGain()
      o.type = type; o.frequency.setValueAtTime(freq, t0)
      if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), t0 + dur)
      g.gain.setValueAtTime(vol, t0)
      if (decay) g.gain.exponentialRampToValueAtTime(0.001, t0 + dur)
      o.connect(g); g.connect(master())
      o.start(t0); o.stop(t0 + dur + 0.05)
    } catch (e) { }
  }

  const api = {
    get muted() { return muted },
    toggleMute() {
      muted = !muted
      localStorage.setItem('sfx_muted', muted ? '1' : '0')
      return muted
    },
    unlock() { try { ac() } catch (e) { } },
    // --- UI ---
    tap() { tone({ freq: 880, type: 'square', dur: 0.06, vol: 0.12 }) },
    select() { tone({ freq: 1320, type: 'square', dur: 0.07, vol: 0.14 }) },
    deselect() { tone({ freq: 660, type: 'square', dur: 0.07, vol: 0.1 }) },
    error() { tone({ freq: 220, type: 'sawtooth', dur: 0.25, vol: 0.2 }); tone({ freq: 185, type: 'sawtooth', dur: 0.3, vol: 0.2, when: 0.12 }) },
    ok() { tone({ freq: 660, dur: 0.1, vol: 0.2 }); tone({ freq: 990, dur: 0.15, vol: 0.2, when: 0.09 }) }
  }
  return api
})()
window.SFX = SFX
